import csv
import io
import math
import uuid
from datetime import UTC, date, datetime

import jwt
from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user, require_roles
from app.core.exceptions import AppException, AuthorizationError, NotFoundError
from app.core.security import decode_access_token
from app.db.session import get_db, get_session_factory
from app.models.phase12_notifications_alerts import (
    AlertEventCategory,
    AlertInstance,
    AlertRule,
    AlertSeverity,
    AlertStatus,
    NotificationDelivery,
    NotificationTemplate,
)
from app.models.task_management import (
    AppNotification,
    NotificationCategory,
    NotificationPriority,
)
from app.models.user import User, UserRole
from app.schemas.common import MessageResponse
from app.schemas.phase12_notifications_alerts import (
    AlertActionRequest,
    AlertAssignRequest,
    AlertCommentCreate,
    AlertDismissRequest,
    AlertInstanceRead,
    AlertPaginatedResponse,
    AlertRuleCreate,
    AlertRuleRead,
    AlertRuleUpdate,
    NotificationDashboardAnalytics,
    NotificationDeliveryRead,
    NotificationPaginatedResponse,
    NotificationPreferenceRead,
    NotificationPreferenceUpdate,
    NotificationRead12,
    NotificationTemplateRead,
    NotificationTemplateUpdate,
    TestEmailRequest,
    TestEmailResponse,
    UnreadCountResponse,
)
from app.services.phase12_service import (
    acknowledge_alert,
    add_alert_comment,
    assert_alert_access,
    assign_alert,
    create_alert_rule,
    delete_alert_rule,
    dismiss_alert,
    ensure_default_alert_rules,
    ensure_default_notification_templates,
    get_notification_dashboard_analytics,
    get_or_create_preference,
    resolve_alert,
    resolve_analytics_dates,
    retry_email_delivery,
    scan_operational_alerts,
    send_test_email,
    to_alert_instance_read,
    to_notification_read12,
    to_preference_read,
    to_rule_read,
    update_alert_rule,
    update_preference,
)
from app.services.phase12_ws import ws_notification_manager
from app.services.productivity_engine import resolve_access_scope
from app.services.task_service import check_and_emit_deadline_notifications

notifications_router = APIRouter(prefix="/notifications", tags=["Notifications (Phase 12)"])
alerts_router = APIRouter(prefix="/alerts", tags=["Alerts (Phase 12)"])
alert_rules_router = APIRouter(prefix="/alert-rules", tags=["Alert Rules (Phase 12)"])
ws_notifications_router = APIRouter(tags=["Notifications WebSocket"])


def _authenticate_ws_user(token: str | None) -> User | None:
    if not token:
        return None
    try:
        payload = decode_access_token(token)
        subject = payload.get("sub")
        if not subject or payload.get("type") != "access":
            return None
        user_id = uuid.UUID(subject)
    except (jwt.PyJWTError, ValueError):
        return None
    session_factory = get_session_factory()
    with session_factory() as db:
        user = db.scalar(select(User).where(User.id == user_id))
        if user is None or not user.is_active:
            return None
        return user


@ws_notifications_router.websocket("/ws/notifications")
async def notifications_websocket(websocket: WebSocket) -> None:
    token = websocket.query_params.get("token")
    if not token:
        auth_header = websocket.headers.get("authorization", "")
        if auth_header.lower().startswith("bearer "):
            token = auth_header[7:].strip()

    user = _authenticate_ws_user(token)
    if user is None:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    await ws_notification_manager.connect(websocket, user.id, user.role)
    session_factory = get_session_factory()
    with session_factory() as db:
        unread = int(
            db.scalar(
                select(func.count())
                .select_from(AppNotification)
                .where(
                    AppNotification.recipient_user_id == user.id,
                    AppNotification.is_deleted.is_(False),
                    AppNotification.is_read.is_(False),
                )
            )
            or 0
        )

    await websocket.send_json(
        {
            "event": "connected",
            "timestamp": datetime.now(UTC).isoformat(),
            "data": {
                "user_id": str(user.id),
                "role": user.role.value,
                "unread_count": unread,
            },
        }
    )

    try:
        while True:
            msg = await websocket.receive_json()
            if isinstance(msg, dict) and msg.get("type") == "ping":
                await websocket.send_json(
                    {"event": "pong", "timestamp": datetime.now(UTC).isoformat()}
                )
    except WebSocketDisconnect:
        await ws_notification_manager.disconnect(websocket)
    except Exception:
        await ws_notification_manager.disconnect(websocket)


# ==================== NOTIFICATIONS ====================


def _build_notification_query(
    db: Session,
    current_user: User,
    *,
    scope_mode: str = "personal",
    date_range: str = "30d",
    start_date: date | None = None,
    end_date: date | None = None,
    category: NotificationCategory | None = None,
    priority: NotificationPriority | None = None,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    is_read: bool | None = None,
    search: str | None = None,
):
    scope = resolve_access_scope(db, current_user)
    stmt = select(AppNotification).where(AppNotification.is_deleted.is_(False))

    if scope_mode == "scoped" and current_user.role in (UserRole.ADMIN, UserRole.MANAGER):
        if not scope.is_org_wide:
            if scope.allowed_department_ids:
                stmt = stmt.where(
                    or_(
                        AppNotification.recipient_user_id == current_user.id,
                        AppNotification.department_id.in_(scope.allowed_department_ids),
                    )
                )
            else:
                stmt = stmt.where(AppNotification.recipient_user_id == current_user.id)
    else:
        stmt = stmt.where(AppNotification.recipient_user_id == current_user.id)

    if date_range in ("today", "7d", "30d", "custom") and (
        date_range != "30d" or start_date is not None
    ):
        win_start, win_end = resolve_analytics_dates(date_range, start_date, end_date)
        stmt = stmt.where(
            AppNotification.created_at >= win_start,
            AppNotification.created_at <= win_end,
        )
    if category is not None:
        stmt = stmt.where(AppNotification.category == category)
    if priority is not None:
        stmt = stmt.where(AppNotification.priority == priority)
    if department_id is not None:
        stmt = stmt.where(AppNotification.department_id == department_id)
    if employee_id is not None:
        stmt = stmt.where(AppNotification.employee_id == employee_id)
    if is_read is not None:
        stmt = stmt.where(AppNotification.is_read.is_(is_read))
    if search and search.strip():
        pat = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                AppNotification.title.ilike(pat),
                AppNotification.message.ilike(pat),
            )
        )
    return stmt


@notifications_router.get(
    "",
    response_model=NotificationPaginatedResponse,
    summary="List Notifications (Role-Scoped & Filterable)",
)
def api_list_notifications(
    scope_mode: str = Query(default="personal", pattern="^(personal|scoped)$"),
    date_range: str = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    category: NotificationCategory | None = Query(default=None),
    priority: NotificationPriority | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    is_read: bool | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int | None = Query(default=None, ge=1, le=100),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=30, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationPaginatedResponse:
    eff_size = limit or page_size
    stmt = _build_notification_query(
        db,
        current_user,
        scope_mode=scope_mode,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        category=category,
        priority=priority,
        department_id=department_id,
        employee_id=employee_id,
        is_read=is_read,
        search=search,
    )
    total = int(db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
    rows = list(
        db.scalars(
            stmt.order_by(AppNotification.created_at.desc())
            .offset((page - 1) * eff_size)
            .limit(eff_size)
        ).all()
    )
    unread_personal = int(
        db.scalar(
            select(func.count())
            .select_from(AppNotification)
            .where(
                AppNotification.recipient_user_id == current_user.id,
                AppNotification.is_deleted.is_(False),
                AppNotification.is_read.is_(False),
            )
        )
        or 0
    )
    return NotificationPaginatedResponse(
        items=[to_notification_read12(db, r) for r in rows],
        unread_count=unread_personal,
        total=total,
        page=page,
        page_size=eff_size,
        total_pages=max(1, math.ceil(total / eff_size)),
    )


@notifications_router.get(
    "/unread-count",
    response_model=UnreadCountResponse,
    summary="Unread Notification Counter",
)
def api_unread_count(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UnreadCountResponse:
    unread = int(
        db.scalar(
            select(func.count())
            .select_from(AppNotification)
            .where(
                AppNotification.recipient_user_id == current_user.id,
                AppNotification.is_deleted.is_(False),
                AppNotification.is_read.is_(False),
            )
        )
        or 0
    )
    critical = int(
        db.scalar(
            select(func.count())
            .select_from(AppNotification)
            .where(
                AppNotification.recipient_user_id == current_user.id,
                AppNotification.is_deleted.is_(False),
                AppNotification.is_read.is_(False),
                AppNotification.priority == NotificationPriority.CRITICAL,
            )
        )
        or 0
    )
    return UnreadCountResponse(unread_count=unread, critical_unread_count=critical)


@notifications_router.get(
    "/analytics",
    response_model=NotificationDashboardAnalytics,
    summary="Centralized Notification & Alert Dashboard Analytics",
)
def api_notification_analytics(
    date_range: str = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationDashboardAnalytics:
    scope = resolve_access_scope(db, current_user)
    return get_notification_dashboard_analytics(
        db,
        scope,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
    )


@notifications_router.get(
    "/history",
    summary="Searchable Paginated Notification History (+ CSV Export)",
)
def api_notification_history(
    scope_mode: str = Query(default="scoped", pattern="^(personal|scoped)$"),
    date_range: str = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    category: NotificationCategory | None = Query(default=None),
    priority: NotificationPriority | None = Query(default=None),
    is_read: bool | None = Query(default=None),
    search: str | None = Query(default=None),
    export_csv: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    eff_scope = "personal" if current_user.role == UserRole.EMPLOYEE else scope_mode
    stmt = _build_notification_query(
        db,
        current_user,
        scope_mode=eff_scope,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        category=category,
        priority=priority,
        is_read=is_read,
        search=search,
    )
    if export_csv:
        rows = list(db.scalars(stmt.order_by(AppNotification.created_at.desc()).limit(1000)).all())
        items = [to_notification_read12(db, r) for r in rows]
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            [
                "Notification ID",
                "Title",
                "Description",
                "Category",
                "Priority",
                "Recipient",
                "Created At",
                "Read At",
                "Delivery Channel",
                "Delivery Status",
            ]
        )
        for item in items:
            writer.writerow(
                [
                    str(item.id),
                    item.title,
                    item.message,
                    item.category.value,
                    item.priority.value,
                    item.recipient_email or item.recipient_name or str(item.recipient_user_id),
                    item.created_at.isoformat(),
                    item.read_at.isoformat() if item.read_at else "",
                    item.delivery_channel,
                    item.delivery_status,
                ]
            )
        buf.seek(0)
        return StreamingResponse(
            iter([buf.getvalue()]),
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="workforce360-notification-history.csv"'},
        )

    total = int(db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
    rows = list(
        db.scalars(
            stmt.order_by(AppNotification.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return NotificationPaginatedResponse(
        items=[to_notification_read12(db, r) for r in rows],
        unread_count=0,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


@notifications_router.get(
    "/preferences",
    response_model=NotificationPreferenceRead,
    summary="Get Current User Notification Preferences",
)
def api_get_preferences(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationPreferenceRead:
    pref = get_or_create_preference(db, current_user.id)
    return to_preference_read(pref)


@notifications_router.put(
    "/preferences",
    response_model=NotificationPreferenceRead,
    summary="Update Current User Notification Preferences",
)
def api_update_preferences(
    payload: NotificationPreferenceUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationPreferenceRead:
    return update_preference(db, current_user, payload)


@notifications_router.get(
    "/templates",
    response_model=list[NotificationTemplateRead],
    summary="List Notification Email Templates",
)
def api_list_templates(
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[NotificationTemplateRead]:
    rows = ensure_default_notification_templates(db)
    return [NotificationTemplateRead.model_validate(r, from_attributes=True) for r in rows]


@notifications_router.put(
    "/templates/{template_id}",
    response_model=NotificationTemplateRead,
    summary="Update Notification Email Template",
)
def api_update_template(
    template_id: uuid.UUID,
    payload: NotificationTemplateUpdate,
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> NotificationTemplateRead:
    tpl = db.scalar(select(NotificationTemplate).where(NotificationTemplate.id == template_id))
    if tpl is None:
        raise NotFoundError("Notification template not found.")
    for fld in (
        "name",
        "subject_template",
        "html_body_template",
        "text_body_template",
        "default_priority",
        "is_active",
    ):
        val = getattr(payload, fld)
        if val is not None:
            setattr(tpl, fld, val)
    db.commit()
    db.refresh(tpl)
    return NotificationTemplateRead.model_validate(tpl, from_attributes=True)


@notifications_router.get(
    "/delivery-history",
    response_model=list[NotificationDeliveryRead],
    summary="Email & In-App Notification Delivery History",
)
def api_delivery_history(
    channel: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[NotificationDeliveryRead]:
    stmt = select(NotificationDelivery)
    if current_user.role == UserRole.EMPLOYEE:
        stmt = stmt.where(NotificationDelivery.recipient_user_id == current_user.id)
    elif current_user.role == UserRole.MANAGER:
        stmt = stmt.where(NotificationDelivery.recipient_user_id == current_user.id)
    if channel:
        stmt = stmt.where(NotificationDelivery.channel == channel)
    rows = list(
        db.scalars(stmt.order_by(NotificationDelivery.created_at.desc()).limit(limit)).all()
    )
    return [NotificationDeliveryRead.model_validate(r, from_attributes=True) for r in rows]


@notifications_router.post(
    "/delivery/{delivery_id}/retry",
    response_model=NotificationDeliveryRead,
    summary="Retry Failed Email Delivery",
)
def api_retry_delivery(
    delivery_id: uuid.UUID,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> NotificationDeliveryRead:
    return retry_email_delivery(db, delivery_id)


@notifications_router.post(
    "/test-email",
    response_model=TestEmailResponse,
    summary="Send Real SMTP Test Email",
)
def api_test_email(
    payload: TestEmailRequest,
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> TestEmailResponse:
    configured, delivery = send_test_email(
        db, payload.recipient_email.strip(), template_code=payload.template_code
    )
    return TestEmailResponse(smtp_configured=configured, delivery=delivery)


@notifications_router.post(
    "/check-deadlines",
    summary="Scan and Generate Upcoming/Overdue Task Notifications",
)
def api_check_deadlines(
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    created = check_and_emit_deadline_notifications(db)
    return {"created_count": created}


@notifications_router.put("/read-all", summary="Mark All Notifications Read")
@notifications_router.post("/read-all", summary="Mark All Notifications Read (POST Alias)")
def api_mark_all_notifications_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    rows = list(
        db.scalars(
            select(AppNotification).where(
                AppNotification.recipient_user_id == current_user.id,
                AppNotification.is_deleted.is_(False),
                AppNotification.is_read.is_(False),
            )
        ).all()
    )
    now = datetime.now(UTC)
    for r in rows:
        r.is_read = True
        r.read_at = now
    db.commit()
    ws_notification_manager.push_user_event_sync(
        current_user.id, "notifications_read_all", {"marked_read": len(rows)}
    )
    return {"marked_read": len(rows)}


@notifications_router.get(
    "/{notification_id}",
    response_model=NotificationRead12,
    summary="Get Notification Detail",
)
def api_get_notification(
    notification_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationRead12:
    notif = db.scalar(
        select(AppNotification).where(
            AppNotification.id == notification_id, AppNotification.is_deleted.is_(False)
        )
    )
    if notif is None:
        raise NotFoundError("Notification not found.")
    if notif.recipient_user_id != current_user.id and current_user.role != UserRole.ADMIN:
        raise AuthorizationError("Cannot view another user's notification.")
    return to_notification_read12(db, notif)


@notifications_router.put(
    "/{notification_id}/read",
    response_model=NotificationRead12,
    summary="Mark Notification Read",
)
@notifications_router.post(
    "/{notification_id}/read",
    response_model=NotificationRead12,
    summary="Mark Notification Read (POST Alias)",
)
def api_mark_notification_read(
    notification_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationRead12:
    notif = db.scalar(
        select(AppNotification).where(
            AppNotification.id == notification_id, AppNotification.is_deleted.is_(False)
        )
    )
    if notif is None:
        raise NotFoundError("Notification not found.")
    if notif.recipient_user_id != current_user.id:
        raise AuthorizationError("Cannot mark another user's notification read.")
    notif.is_read = True
    notif.read_at = datetime.now(UTC)
    db.commit()
    db.refresh(notif)
    ws_notification_manager.push_user_event_sync(
        current_user.id, "notification_read", {"id": str(notif.id)}
    )
    return to_notification_read12(db, notif)


@notifications_router.delete(
    "/{notification_id}",
    response_model=MessageResponse,
    summary="Delete Permitted Notification",
)
def api_delete_notification(
    notification_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    notif = db.scalar(
        select(AppNotification).where(
            AppNotification.id == notification_id, AppNotification.is_deleted.is_(False)
        )
    )
    if notif is None:
        raise NotFoundError("Notification not found.")
    if notif.recipient_user_id != current_user.id and current_user.role != UserRole.ADMIN:
        raise AuthorizationError("Cannot delete another user's notification.")
    if notif.is_mandatory and current_user.role != UserRole.ADMIN:
        raise AppException(
            "Mandatory security or policy notifications cannot be deleted.",
            status_code=403,
            code="MANDATORY_NOTIFICATION_LOCKED",
        )
    notif.is_deleted = True
    db.commit()
    return MessageResponse(message="Notification deleted.")


# ==================== ALERTS ====================


def _build_alerts_stmt(
    db: Session,
    current_user: User,
    *,
    personal_only: bool = False,
    date_range: str = "30d",
    start_date: date | None = None,
    end_date: date | None = None,
    category: AlertEventCategory | None = None,
    severity: AlertSeverity | None = None,
    alert_status: AlertStatus | None = None,
    resolved: bool | None = None,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    search: str | None = None,
):
    scope = resolve_access_scope(db, current_user)
    stmt = select(AlertInstance).options(
        selectinload(AlertInstance.employee),
        selectinload(AlertInstance.department),
        selectinload(AlertInstance.device),
        selectinload(AlertInstance.rule),
    )

    if personal_only or scope.user.role == UserRole.EMPLOYEE:
        if scope.self_employee_id is None:
            stmt = stmt.where(AlertInstance.id.is_(None))
        else:
            stmt = stmt.where(AlertInstance.employee_id == scope.self_employee_id)
    elif not scope.is_org_wide:
        if scope.allowed_employee_ids or scope.allowed_department_ids:
            conds = [AlertInstance.assigned_to_user_id == current_user.id]
            if scope.allowed_employee_ids:
                conds.append(AlertInstance.employee_id.in_(scope.allowed_employee_ids))
            if scope.allowed_department_ids:
                conds.append(AlertInstance.department_id.in_(scope.allowed_department_ids))
            stmt = stmt.where(or_(*conds))
        else:
            stmt = stmt.where(AlertInstance.assigned_to_user_id == current_user.id)

    if date_range in ("today", "7d", "30d", "custom") and (
        date_range != "30d" or start_date is not None
    ):
        win_start, win_end = resolve_analytics_dates(date_range, start_date, end_date)
        stmt = stmt.where(
            AlertInstance.triggered_at >= win_start,
            AlertInstance.triggered_at <= win_end,
        )
    if category is not None:
        stmt = stmt.where(AlertInstance.category == category)
    if severity is not None:
        stmt = stmt.where(AlertInstance.severity == severity)
    if alert_status is not None:
        stmt = stmt.where(AlertInstance.status == alert_status)
    if resolved is True:
        stmt = stmt.where(AlertInstance.status.in_([AlertStatus.RESOLVED, AlertStatus.DISMISSED]))
    elif resolved is False:
        stmt = stmt.where(
            AlertInstance.status.in_(
                [AlertStatus.NEW, AlertStatus.ACKNOWLEDGED, AlertStatus.IN_PROGRESS]
            )
        )
    if department_id is not None:
        stmt = stmt.where(AlertInstance.department_id == department_id)
    if employee_id is not None:
        stmt = stmt.where(AlertInstance.employee_id == employee_id)
    if search and search.strip():
        pat = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                AlertInstance.alert_code.ilike(pat),
                AlertInstance.title.ilike(pat),
                AlertInstance.description.ilike(pat),
            )
        )
    return stmt


@alerts_router.get(
    "",
    response_model=AlertPaginatedResponse,
    summary="List Scoped Operational Alerts",
)
def api_list_alerts(
    date_range: str = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    category: AlertEventCategory | None = Query(default=None),
    severity: AlertSeverity | None = Query(default=None),
    status_filter: AlertStatus | None = Query(default=None, alias="status"),
    resolved: bool | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AlertPaginatedResponse:
    ensure_default_alert_rules(db)
    stmt = _build_alerts_stmt(
        db,
        current_user,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        category=category,
        severity=severity,
        alert_status=status_filter,
        resolved=resolved,
        department_id=department_id,
        employee_id=employee_id,
        search=search,
    )
    total = int(db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
    rows = list(
        db.scalars(
            stmt.order_by(AlertInstance.triggered_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return AlertPaginatedResponse(
        items=[to_alert_instance_read(db, r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


@alerts_router.get(
    "/my",
    response_model=AlertPaginatedResponse,
    summary="Employee Personal Alert History",
)
def api_my_alerts(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AlertPaginatedResponse:
    stmt = _build_alerts_stmt(db, current_user, personal_only=True)
    total = int(db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
    rows = list(
        db.scalars(
            stmt.order_by(AlertInstance.triggered_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return AlertPaginatedResponse(
        items=[to_alert_instance_read(db, r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


@alerts_router.get(
    "/history",
    response_model=AlertPaginatedResponse,
    summary="Alert Resolution Audit History",
)
def api_alert_history(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AlertPaginatedResponse:
    stmt = _build_alerts_stmt(db, current_user, resolved=True)
    total = int(db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
    rows = list(
        db.scalars(
            stmt.order_by(AlertInstance.triggered_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return AlertPaginatedResponse(
        items=[to_alert_instance_read(db, r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


@alerts_router.post(
    "/scan",
    summary="Evaluate Operational Alert Rules Against Live Telemetry & Attendance",
)
def api_scan_alerts(
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    scope = resolve_access_scope(db, current_user)
    created = scan_operational_alerts(db, scope)
    return {"created_alerts": created}


@alerts_router.get(
    "/assignable-users",
    summary="List Active Administrators and Managers for Alert Assignment",
)
def api_assignable_alert_users(
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[dict[str, str]]:
    users = list(
        db.scalars(
            select(User)
            .where(
                User.is_active.is_(True),
                User.role.in_([UserRole.ADMIN, UserRole.MANAGER]),
            )
            .order_by(User.full_name.asc())
        ).all()
    )
    return [
        {
            "id": str(u.id),
            "full_name": u.full_name,
            "email": u.email,
            "role": u.role.value,
        }
        for u in users
    ]


@alerts_router.get(
    "/{alert_id}",
    response_model=AlertInstanceRead,
    summary="Get Alert Details & Resolution Timeline",
)
def api_get_alert(
    alert_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AlertInstanceRead:
    alert = db.scalar(select(AlertInstance).where(AlertInstance.id == alert_id))
    if alert is None:
        raise NotFoundError("Alert not found.")
    scope = resolve_access_scope(db, current_user)
    assert_alert_access(db, scope, alert)
    return to_alert_instance_read(db, alert)


@alerts_router.put("/{alert_id}/acknowledge", response_model=AlertInstanceRead)
def api_acknowledge_alert(
    alert_id: uuid.UUID,
    payload: AlertActionRequest | None = None,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AlertInstanceRead:
    scope = resolve_access_scope(db, current_user)
    return acknowledge_alert(db, scope, alert_id, payload.notes if payload else None)


@alerts_router.put("/{alert_id}/resolve", response_model=AlertInstanceRead)
def api_resolve_alert(
    alert_id: uuid.UUID,
    payload: AlertActionRequest | None = None,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AlertInstanceRead:
    scope = resolve_access_scope(db, current_user)
    return resolve_alert(db, scope, alert_id, payload.notes if payload else None)


@alerts_router.put("/{alert_id}/dismiss", response_model=AlertInstanceRead)
def api_dismiss_alert(
    alert_id: uuid.UUID,
    payload: AlertDismissRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AlertInstanceRead:
    scope = resolve_access_scope(db, current_user)
    return dismiss_alert(db, scope, alert_id, payload.reason)


@alerts_router.put("/{alert_id}/assign", response_model=AlertInstanceRead)
def api_assign_alert(
    alert_id: uuid.UUID,
    payload: AlertAssignRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AlertInstanceRead:
    scope = resolve_access_scope(db, current_user)
    return assign_alert(db, scope, alert_id, payload.assigned_to_user_id, payload.notes)


@alerts_router.post("/{alert_id}/comments", response_model=AlertInstanceRead)
def api_add_alert_comment(
    alert_id: uuid.UUID,
    payload: AlertCommentCreate,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AlertInstanceRead:
    scope = resolve_access_scope(db, current_user)
    return add_alert_comment(db, scope, alert_id, payload.comment)


# ==================== ALERT RULES ====================


@alert_rules_router.get(
    "",
    response_model=list[AlertRuleRead],
    summary="List Configurable Alert Rules",
)
def api_list_alert_rules(
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[AlertRuleRead]:
    rows = ensure_default_alert_rules(db)
    return [to_rule_read(r) for r in rows]


@alert_rules_router.post(
    "",
    response_model=AlertRuleRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create Custom Alert Rule",
)
def api_create_alert_rule(
    payload: AlertRuleCreate,
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AlertRuleRead:
    return create_alert_rule(db, payload)


@alert_rules_router.put(
    "/{rule_id}",
    response_model=AlertRuleRead,
    summary="Update Alert Rule",
)
def api_update_alert_rule(
    rule_id: uuid.UUID,
    payload: AlertRuleUpdate,
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AlertRuleRead:
    return update_alert_rule(db, rule_id, payload)


@alert_rules_router.delete(
    "/{rule_id}",
    response_model=MessageResponse,
    summary="Delete Unused Custom Alert Rule",
)
def api_delete_alert_rule(
    rule_id: uuid.UUID,
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> MessageResponse:
    delete_alert_rule(db, rule_id)
    return MessageResponse(message="Alert rule deleted.")
