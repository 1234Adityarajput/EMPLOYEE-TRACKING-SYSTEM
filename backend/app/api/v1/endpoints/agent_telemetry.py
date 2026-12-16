import os
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, Form, Header, Query, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.exceptions import (
    AppException,
    AuthenticationError,
    AuthorizationError,
    ConflictError,
    DatabaseUnavailableError,
    NotFoundError,
)
from app.db.session import get_db
from app.models.agent_tracking import (
    ApplicationCategory,
    ApplicationUsageLog,
    ScreenshotRecord,
)
from app.models.employee import Employee
from app.models.employee_device import (
    EmployeeDevice,
    EmployeeDeviceConnectionStatus,
    EmployeeDeviceRegistrationStatus,
)
from app.models.employee_work_config import TrackingPolicy
from app.models.monitoring import (
    ActivityEvent,
    ActivityEventType,
    DeviceHeartbeat,
    EmployeeLiveStatus,
    LiveWorkStatus,
)
from app.models.screenshot_management import ScreenshotAuditAction, ScreenshotUploadStatus
from app.models.task_management import Task, TaskStatus, TaskTimeEntry
from app.models.usage_monitoring import (
    ApplicationClassification,
    WebsiteClassification,
    WebsiteUsageLog,
)
from app.models.user import User
from app.models.work_session import SessionStatus, WorkSession
from app.schemas.agent_tracking import (
    AgentDeviceRead,
    AgentDeviceRegisterRequest,
    AgentSyncEventsRequest,
    AgentSyncEventsResponse,
    AgentTrackingPolicyResponse,
    ApplicationUsageBatchRequest,
    ApplicationUsageBatchResponse,
    ScreenshotUploadResponse,
    WebsiteUsageBatchRequest,
    WebsiteUsageBatchResponse,
)
from app.schemas.screenshot_management import (
    AgentScreenshotUploadStatusItem,
    AgentScreenshotUploadStatusResponse,
)
from app.schemas.task_management import (
    AgentTaskItem,
    AgentTaskTimeSyncRequest,
    AgentTaskTimeSyncResponse,
)
from app.schemas.monitoring import (
    ActivityEventRead,
    AgentActivityEventRequest,
    AgentActivityEventResponse,
    AgentHeartbeatRequest,
    AgentHeartbeatResponse,
)
from app.services.monitoring_service import (
    build_live_board_item,
    build_session_read,
    ensure_utc,
    get_idle_threshold_seconds,
    get_or_create_live_status,
    resolve_active_device,
    resolve_employee_for_user,
    ws_manager,
)
from app.services.screenshot_service import (
    extract_image_metadata,
    get_screenshot_storage_root,
    record_screenshot_audit,
    resolve_effective_screenshot_policy,
)
from app.services.usage_analytics_service import (
    get_or_create_application,
    get_or_create_website_domain,
    resolve_app_classification_for_employee,
    resolve_website_classification_for_employee,
    sanitize_domain,
)

router = APIRouter(prefix="/agent", tags=["Desktop Agent Telemetry"])

DEFAULT_EXCLUDED_APP_KEYWORDS: list[str] = [
    "1password",
    "bitwarden",
    "keepass",
    "lastpass",
    "dashlane",
    "incognito",
    "inprivate",
    "private browsing",
    "sign in",
    "log in",
    "password",
    "credential",
    "keychain",
    "online banking",
]

APP_CLASSIFICATION_MAP: dict[str, ApplicationCategory] = {
    "code.exe": ApplicationCategory.PRODUCTIVE,
    "cursor.exe": ApplicationCategory.PRODUCTIVE,
    "pycharm64.exe": ApplicationCategory.PRODUCTIVE,
    "idea64.exe": ApplicationCategory.PRODUCTIVE,
    "webstorm64.exe": ApplicationCategory.PRODUCTIVE,
    "devenv.exe": ApplicationCategory.PRODUCTIVE,
    "windowsterminal.exe": ApplicationCategory.PRODUCTIVE,
    "powershell.exe": ApplicationCategory.PRODUCTIVE,
    "pwsh.exe": ApplicationCategory.PRODUCTIVE,
    "cmd.exe": ApplicationCategory.PRODUCTIVE,
    "postman.exe": ApplicationCategory.PRODUCTIVE,
    "figma.exe": ApplicationCategory.PRODUCTIVE,
    "excel.exe": ApplicationCategory.PRODUCTIVE,
    "winword.exe": ApplicationCategory.PRODUCTIVE,
    "slack.exe": ApplicationCategory.PRODUCTIVE,
    "ms-teams.exe": ApplicationCategory.PRODUCTIVE,
    "teams.exe": ApplicationCategory.PRODUCTIVE,
    "zoom.exe": ApplicationCategory.PRODUCTIVE,
    "chrome.exe": ApplicationCategory.NEUTRAL,
    "msedge.exe": ApplicationCategory.NEUTRAL,
    "firefox.exe": ApplicationCategory.NEUTRAL,
    "explorer.exe": ApplicationCategory.NEUTRAL,
    "notepad.exe": ApplicationCategory.NEUTRAL,
    "outlook.exe": ApplicationCategory.NEUTRAL,
    "spotify.exe": ApplicationCategory.UNPRODUCTIVE,
    "steam.exe": ApplicationCategory.UNPRODUCTIVE,
    "discord.exe": ApplicationCategory.UNPRODUCTIVE,
    "vlc.exe": ApplicationCategory.UNPRODUCTIVE,
}

MAX_SCREENSHOT_BYTES = 10 * 1024 * 1024


def _get_screenshot_storage_root() -> Path:
    configured = os.getenv("WORKFORCE360_UPLOAD_DIR")
    if configured:
        return Path(configured) / "screenshots"
    return Path(__file__).resolve().parents[4] / "uploads" / "screenshots"


def _classify_executable(executable_name: str, app_name: str) -> ApplicationCategory:
    exe_lower = executable_name.strip().lower()
    if exe_lower in APP_CLASSIFICATION_MAP:
        return APP_CLASSIFICATION_MAP[exe_lower]
    app_lower = app_name.strip().lower()
    for known_exe, category in APP_CLASSIFICATION_MAP.items():
        stem = known_exe.removesuffix(".exe")
        if stem in app_lower:
            return category
    return ApplicationCategory.UNCLASSIFIED


def _policy_for_employee(
    employee: Employee, db: Session | None = None
) -> AgentTrackingPolicyResponse:
    settings = get_settings()
    work_cfg = employee.work_configuration
    policy = work_cfg.tracking_policy if work_cfg else TrackingPolicy.STANDARD
    idle_threshold = get_idle_threshold_seconds(employee)

    screenshots_enabled = policy != TrackingPolicy.DISABLED
    screenshot_interval = 300 if policy == TrackingPolicy.STRICT_WFH else 600
    allow_privacy_pause = policy != TrackingPolicy.STRICT_WFH
    screenshot_image_format = "jpeg"
    screenshot_image_quality = 75
    screenshot_policy_id: uuid.UUID | None = None
    if db is not None:
        eff_shot = resolve_effective_screenshot_policy(db, employee)
        screenshots_enabled = eff_shot.is_enabled
        screenshot_interval = eff_shot.capture_interval_seconds
        allow_privacy_pause = eff_shot.allow_privacy_pause
        screenshot_image_format = eff_shot.image_format
        screenshot_image_quality = eff_shot.image_quality
        screenshot_policy_id = eff_shot.policy_id
    track_websites = policy != TrackingPolicy.DISABLED

    merged_apps = {k: v.value for k, v in APP_CLASSIFICATION_MAP.items()}
    merged_websites: dict[str, str] = {}

    if db is not None:
        org_app_rules = db.scalars(
            select(ApplicationClassification).where(
                ApplicationClassification.department_id.is_(None),
                ApplicationClassification.is_active.is_(True),
            )
        ).all()
        for rule in org_app_rules:
            merged_apps[rule.executable_name.lower()] = rule.productivity.value

        if employee.department_id is not None:
            dept_app_rules = db.scalars(
                select(ApplicationClassification).where(
                    ApplicationClassification.department_id == employee.department_id,
                    ApplicationClassification.is_active.is_(True),
                )
            ).all()
            for rule in dept_app_rules:
                merged_apps[rule.executable_name.lower()] = rule.productivity.value

        org_web_rules = db.scalars(
            select(WebsiteClassification).where(
                WebsiteClassification.department_id.is_(None),
                WebsiteClassification.is_active.is_(True),
            )
        ).all()
        for rule in org_web_rules:
            merged_websites[rule.domain.lower()] = rule.productivity.value

        if employee.department_id is not None:
            dept_web_rules = db.scalars(
                select(WebsiteClassification).where(
                    WebsiteClassification.department_id == employee.department_id,
                    WebsiteClassification.is_active.is_(True),
                )
            ).all()
            for rule in dept_web_rules:
                merged_websites[rule.domain.lower()] = rule.productivity.value

    assigned_shift = work_cfg.work_schedule if work_cfg else "Mon-Fri 09:00-18:00"
    break_allowance = 60
    session_timeout_min = 600
    missed_logout_handling = "flag_and_cap_shift"
    if db is not None:
        from app.models.schedule import EmployeeShiftAssignment
        from app.services.phase13_service import ensure_org_settings, get_monitoring_policy_response

        org_set = ensure_org_settings(db)
        break_allowance = org_set.default_break_minutes
        try:
            pol_resp = get_monitoring_policy_response(db)
            act = pol_resp.active_version
            break_allowance = act.permitted_break_minutes
            session_timeout_min = act.session_timeout_minutes
            missed_logout_handling = act.missed_logout_handling
            if not act.domain_tracking_enabled:
                track_websites = False
            if not act.app_tracking_enabled:
                policy = TrackingPolicy.DISABLED
        except Exception:
            pass

        shift_assign = db.scalar(
            select(EmployeeShiftAssignment)
            .where(
                EmployeeShiftAssignment.employee_id == employee.id,
                EmployeeShiftAssignment.is_active.is_(True),
            )
            .options(selectinload(EmployeeShiftAssignment.shift))
            .order_by(EmployeeShiftAssignment.effective_from.desc())
        )
        if shift_assign is not None and shift_assign.shift is not None:
            assigned_shift = (
                f"{shift_assign.shift.name} "
                f"({shift_assign.shift.start_time.strftime('%H:%M')}-"
                f"{shift_assign.shift.end_time.strftime('%H:%M')})"
            )
        elif org_set.default_shift_name:
            assigned_shift = org_set.default_shift_name

    return AgentTrackingPolicyResponse(
        employee_id=employee.id,
        employee_code=employee.employee_code,
        full_name=f"{employee.first_name} {employee.last_name}".strip(),
        email=employee.email,
        department_name=employee.department.name if employee.department else "Unassigned",
        tracking_policy=policy,
        work_schedule=work_cfg.work_schedule if work_cfg else "Mon-Fri 09:00-18:00",
        assigned_shift=assigned_shift,
        daily_working_hours=float(work_cfg.daily_working_hours) if work_cfg else 8.0,
        break_allowance_minutes=break_allowance,
        session_timeout_minutes=session_timeout_min,
        missed_logout_handling=missed_logout_handling,
        timezone=work_cfg.timezone if work_cfg else "UTC",
        idle_threshold_seconds=idle_threshold,
        heartbeat_interval_seconds=settings.HEARTBEAT_INTERVAL_SECONDS,
        heartbeat_timeout_seconds=settings.HEARTBEAT_TIMEOUT_SECONDS,
        screenshots_enabled=screenshots_enabled,
        screenshot_interval_seconds=screenshot_interval,
        screenshot_image_format=screenshot_image_format,
        screenshot_image_quality=screenshot_image_quality,
        screenshot_policy_id=screenshot_policy_id,
        allow_privacy_pause=allow_privacy_pause,
        excluded_app_keywords=list(DEFAULT_EXCLUDED_APP_KEYWORDS),
        app_classifications=merged_apps,
        website_classifications=merged_websites,
        track_websites=track_websites,
    )


def _resolve_session_for_employee(
    db: Session,
    employee_id: uuid.UUID,
    session_id: uuid.UUID | None,
) -> WorkSession | None:
    if session_id is not None:
        session = db.scalar(
            select(WorkSession)
            .where(
                WorkSession.id == session_id,
                WorkSession.employee_id == employee_id,
            )
            .options(
                selectinload(WorkSession.employee),
                selectinload(WorkSession.employee_device),
            )
        )
        if session is None:
            raise NotFoundError("Work session not found for employee.")
        return session

    return db.scalar(
        select(WorkSession)
        .where(
            WorkSession.employee_id == employee_id,
            WorkSession.status.in_([SessionStatus.ACTIVE, SessionStatus.ON_BREAK]),
        )
        .options(
            selectinload(WorkSession.employee),
            selectinload(WorkSession.employee_device),
        )
        .order_by(WorkSession.started_at.desc())
    )


def _apply_activity_event_to_state(
    *,
    db: Session,
    employee: Employee,
    device: EmployeeDevice,
    session: WorkSession | None,
    event_type: ActivityEventType,
    occurred_at: datetime,
    duration_seconds: int,
    idle_seconds: int,
    application_name: str | None,
    metadata: dict[str, Any] | None,
    client_event_id: str | None,
) -> tuple[ActivityEvent, EmployeeLiveStatus]:
    app_name = application_name.strip() if application_name else None
    event = ActivityEvent(
        employee_id=employee.id,
        work_session_id=session.id if session else None,
        employee_device_id=device.id,
        event_type=event_type,
        occurred_at=occurred_at,
        duration_seconds=duration_seconds,
        idle_seconds=idle_seconds,
        application_name=app_name,
        metadata_json=metadata,
        client_event_id=client_event_id,
    )
    db.add(event)

    live = get_or_create_live_status(db, employee.id)
    live.current_device_id = device.id
    live.last_activity_at = occurred_at
    live.last_heartbeat_at = occurred_at
    device.last_seen_at = occurred_at

    if app_name:
        live.current_application = app_name

    if event_type == ActivityEventType.USER_ACTIVE:
        live.status = LiveWorkStatus.ACTIVE
        device.connection_status = EmployeeDeviceConnectionStatus.CONNECTED
        if session is not None and session.status == SessionStatus.ACTIVE:
            session.active_seconds += duration_seconds
            session.last_activity_at = occurred_at
            live.active_seconds = session.active_seconds
    elif event_type == ActivityEventType.USER_IDLE:
        live.status = LiveWorkStatus.IDLE
        device.connection_status = EmployeeDeviceConnectionStatus.IDLE
        if session is not None and session.status == SessionStatus.ACTIVE:
            session.idle_seconds += max(idle_seconds, duration_seconds)
            session.last_activity_at = occurred_at
            live.idle_seconds = session.idle_seconds
            from app.models.phase12_notifications_alerts import AlertEventCategory, AlertRule
            from app.services.phase12_service import ensure_default_alert_rules, trigger_operational_alert

            ensure_default_alert_rules(db)
            rule = db.scalar(
                select(AlertRule).where(
                    AlertRule.event_category == AlertEventCategory.LONG_IDLE,
                    AlertRule.is_enabled.is_(True),
                )
            )
            thr_sec = (rule.threshold_value if rule else 20.0) * 60.0
            if session.idle_seconds >= thr_sec:
                trigger_operational_alert(
                    db,
                    event_category=AlertEventCategory.LONG_IDLE,
                    title=f"Long Idle Period ({employee.first_name} {employee.last_name})",
                    description=f"Accumulated {session.idle_seconds // 60}m idle in active session (threshold {int(thr_sec // 60)}m; tracked separately from breaks).",
                    employee=employee,
                    device_id=device.id,
                    work_session_id=session.id,
                    related_entity_type="work_session",
                    related_entity_id=str(session.id),
                    commit=False,
                )
    elif event_type == ActivityEventType.BREAK_STARTED:
        live.status = LiveWorkStatus.ON_BREAK
        device.connection_status = EmployeeDeviceConnectionStatus.CONNECTED
        if session is not None and session.status == SessionStatus.ACTIVE:
            session.status = SessionStatus.ON_BREAK
            session.break_started_at = occurred_at
    elif event_type == ActivityEventType.BREAK_ENDED:
        live.status = LiveWorkStatus.ACTIVE
        device.connection_status = EmployeeDeviceConnectionStatus.CONNECTED
        if session is not None and session.status == SessionStatus.ON_BREAK:
            session.status = SessionStatus.ACTIVE
            session.break_seconds += duration_seconds
            session.break_started_at = None
            live.break_seconds = session.break_seconds
            from app.models.phase12_notifications_alerts import AlertEventCategory, AlertRule
            from app.services.phase12_service import ensure_default_alert_rules, trigger_operational_alert

            ensure_default_alert_rules(db)
            brk_rule = db.scalar(
                select(AlertRule).where(
                    AlertRule.event_category == AlertEventCategory.EXCESSIVE_BREAK,
                    AlertRule.is_enabled.is_(True),
                )
            )
            brk_thr_sec = (brk_rule.threshold_value if brk_rule else 60.0) * 60.0
            if session.break_seconds >= brk_thr_sec:
                trigger_operational_alert(
                    db,
                    event_category=AlertEventCategory.EXCESSIVE_BREAK,
                    title=f"Excessive Break Duration ({employee.first_name} {employee.last_name})",
                    description=f"Declared break duration reached {session.break_seconds // 60}m (allowance {int(brk_thr_sec // 60)}m).",
                    employee=employee,
                    device_id=device.id,
                    work_session_id=session.id,
                    related_entity_type="work_session",
                    related_entity_id=str(session.id),
                    commit=False,
                )
    elif event_type == ActivityEventType.DEVICE_CONNECTED:
        device.connection_status = EmployeeDeviceConnectionStatus.CONNECTED
        if session is not None:
            live.status = (
                LiveWorkStatus.ON_BREAK
                if session.status == SessionStatus.ON_BREAK
                else LiveWorkStatus.ACTIVE
            )
    elif event_type == ActivityEventType.DEVICE_DISCONNECTED:
        device.connection_status = EmployeeDeviceConnectionStatus.OFFLINE
        live.status = LiveWorkStatus.OFFLINE

    return event, live


@router.post(
    "/register-device",
    response_model=AgentDeviceRead,
    status_code=status.HTTP_200_OK,
    summary="Register or Refresh Authenticated Employee Windows Desktop Device",
)
async def register_agent_device(
    payload: AgentDeviceRegisterRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AgentDeviceRead:
    now = datetime.now(UTC)
    identifier = payload.device_identifier.strip()
    try:
        employee = resolve_employee_for_user(db, current_user)
        existing = db.scalar(
            select(EmployeeDevice).where(
                func.lower(EmployeeDevice.device_identifier) == identifier.lower()
            )
        )
        if existing is not None:
            if existing.employee_id != employee.id:
                raise AuthorizationError(
                    "This device identifier is registered to another employee account."
                )
            if existing.registration_status == EmployeeDeviceRegistrationStatus.REVOKED:
                from app.models.phase12_notifications_alerts import AlertEventCategory
                from app.services.phase12_service import trigger_operational_alert

                trigger_operational_alert(
                    db,
                    event_category=AlertEventCategory.DEVICE_REG_FAILED,
                    title=f"Revoked Device Registration Attempt ({employee.first_name} {employee.last_name})",
                    description=f"Device '{existing.device_name}' ({identifier}) attempted re-registration while revoked.",
                    employee=employee,
                    device_id=existing.id,
                    related_entity_type="device",
                    related_entity_id=str(existing.id),
                    commit=True,
                )
                raise AuthorizationError(
                    "This device registration has been revoked by an administrator."
                )
            existing.device_name = payload.device_name.strip()
            existing.os_name = payload.os_name.strip()
            existing.os_version = (
                payload.os_version.strip() if payload.os_version else None
            )
            existing.agent_version = payload.agent_version.strip()
            existing.connection_status = EmployeeDeviceConnectionStatus.CONNECTED
            existing.registration_status = EmployeeDeviceRegistrationStatus.ACTIVE
            existing.last_seen_at = now
            existing.is_demo = False
            device = existing
        else:
            device = EmployeeDevice(
                employee_id=employee.id,
                device_name=payload.device_name.strip(),
                device_identifier=identifier,
                os_name=payload.os_name.strip(),
                os_version=payload.os_version.strip() if payload.os_version else None,
                agent_version=payload.agent_version.strip(),
                connection_status=EmployeeDeviceConnectionStatus.CONNECTED,
                registration_status=EmployeeDeviceRegistrationStatus.ACTIVE,
                last_seen_at=now,
                is_demo=False,
            )
            db.add(device)
            db.flush()

        live = get_or_create_live_status(db, employee.id)
        live.current_device_id = device.id
        live.last_heartbeat_at = now
        db.commit()
        db.refresh(device)
        board_item = build_live_board_item(employee, live, now)
    except (NotFoundError, AuthorizationError, AuthenticationError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Unable to register desktop device.",
            details=str(exc.__class__.__name__),
        ) from exc

    await ws_manager.broadcast(
        "device_status_changed",
        {
            "employee_id": str(employee.id),
            "device_id": str(device.id),
            "connection_status": device.connection_status.value,
        },
    )
    await ws_manager.broadcast(
        "employee_status_updated", board_item.model_dump(mode="json")
    )
    return AgentDeviceRead.model_validate(device)


@router.get(
    "/policy",
    response_model=AgentTrackingPolicyResponse,
    summary="Retrieve Authenticated Employee Tracking Policy and Agent Settings",
)
def get_agent_tracking_policy(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AgentTrackingPolicyResponse:
    try:
        employee = resolve_employee_for_user(db, current_user)
        return _policy_for_employee(employee, db=db)
    except (NotFoundError, AuthorizationError, AuthenticationError):
        raise
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to retrieve employee tracking policy.",
            details=str(exc.__class__.__name__),
        ) from exc


@router.post(
    "/heartbeat",
    response_model=AgentHeartbeatResponse,
    summary="Receive Periodic Desktop Agent Heartbeat",
)
async def receive_agent_heartbeat(
    payload: AgentHeartbeatRequest,
    x_device_credential: str | None = Header(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AgentHeartbeatResponse:
    now = ensure_utc(payload.timestamp) or datetime.now(UTC)
    try:
        employee = resolve_employee_for_user(db, current_user)
        if payload.employee_id is not None and payload.employee_id != employee.id:
            raise AuthorizationError(
                "Agents may only submit heartbeats for their authenticated employee."
            )

        device = resolve_active_device(
            db,
            employee,
            device_id=payload.device_id,
            device_identifier=payload.device_identifier,
        )
        from app.services.phase13_service import validate_device_credential

        validate_device_credential(db, x_device_credential, device)

        session = _resolve_session_for_employee(
            db, employee.id, payload.current_session_id
        )

        device.last_seen_at = now
        device.last_sync_at = now
        device.agent_version = payload.agent_version.strip()
        device.connection_status = payload.connection_status

        hb = DeviceHeartbeat(
            employee_device_id=device.id,
            employee_id=employee.id,
            work_session_id=session.id if session else None,
            agent_version=device.agent_version,
            connection_status=payload.connection_status,
            heartbeat_at=now,
        )
        db.add(hb)

        live = get_or_create_live_status(db, employee.id)
        live.current_device_id = device.id
        live.last_heartbeat_at = now
        if payload.current_application is not None:
            live.current_application = payload.current_application.strip() or None

        if payload.connection_status == EmployeeDeviceConnectionStatus.OFFLINE:
            live.status = LiveWorkStatus.OFFLINE
        elif session is not None:
            live.current_session_id = session.id
            live.session_started_at = session.started_at
            if session.status == SessionStatus.ON_BREAK:
                live.status = LiveWorkStatus.ON_BREAK
            elif payload.connection_status == EmployeeDeviceConnectionStatus.IDLE:
                live.status = LiveWorkStatus.IDLE
            else:
                live.status = LiveWorkStatus.ACTIVE
        else:
            live.status = LiveWorkStatus.NOT_STARTED

        db.commit()
        board_item = build_live_board_item(employee, live, now)
    except (NotFoundError, AuthorizationError, AuthenticationError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error recording device heartbeat.",
            details=str(exc.__class__.__name__),
        ) from exc

    await ws_manager.broadcast(
        "heartbeat_received",
        {
            "employee_id": str(employee.id),
            "device_id": str(device.id),
            "connection_status": device.connection_status.value,
            "heartbeat_at": now.isoformat(),
        },
    )
    await ws_manager.broadcast(
        "device_status_changed",
        {
            "employee_id": str(employee.id),
            "device_id": str(device.id),
            "connection_status": device.connection_status.value,
        },
    )
    await ws_manager.broadcast(
        "employee_status_updated", board_item.model_dump(mode="json")
    )

    return AgentHeartbeatResponse(
        ok=True,
        employee_id=employee.id,
        device_id=device.id,
        live_status=live.status,
        connection_status=device.connection_status,
        heartbeat_at=now,
    )


@router.post(
    "/activity-event",
    response_model=AgentActivityEventResponse,
    summary="Receive OS Inactivity & Activity Signal from Registered Desktop Agent",
)
async def receive_activity_event(
    payload: AgentActivityEventRequest,
    x_device_credential: str | None = Header(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AgentActivityEventResponse:
    now = ensure_utc(payload.occurred_at) or datetime.now(UTC)
    try:
        employee = resolve_employee_for_user(db, current_user)
        if payload.employee_id is not None and payload.employee_id != employee.id:
            raise AuthorizationError(
                "Agents may only submit activity events for their authenticated employee."
            )

        device = resolve_active_device(
            db,
            employee,
            device_id=payload.device_id,
            device_identifier=payload.device_identifier,
        )
        from app.services.phase13_service import validate_device_credential

        validate_device_credential(db, x_device_credential, device)

        if payload.client_event_id:
            existing_event = db.scalar(
                select(ActivityEvent).where(
                    ActivityEvent.client_event_id == payload.client_event_id.strip()
                )
            )
            if existing_event is not None:
                live = get_or_create_live_status(db, employee.id)
                curr_session = _resolve_session_for_employee(
                    db, employee.id, payload.session_id
                )
                return AgentActivityEventResponse(
                    event=ActivityEventRead.model_validate(existing_event),
                    live_status=live.status,
                    session_status=curr_session.status if curr_session else None,
                )

        session = _resolve_session_for_employee(db, employee.id, payload.session_id)
        event, live = _apply_activity_event_to_state(
            db=db,
            employee=employee,
            device=device,
            session=session,
            event_type=payload.event_type,
            occurred_at=now,
            duration_seconds=payload.duration_seconds,
            idle_seconds=payload.idle_seconds,
            application_name=payload.application_name,
            metadata=payload.metadata,
            client_event_id=(
                payload.client_event_id.strip() if payload.client_event_id else None
            ),
        )

        db.commit()
        db.refresh(event)

        board_item = build_live_board_item(employee, live, now)
        session_read = build_session_read(session, now) if session else None
    except (NotFoundError, AuthorizationError, AuthenticationError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error recording activity event.",
            details=str(exc.__class__.__name__),
        ) from exc

    await ws_manager.broadcast(
        "employee_status_updated", board_item.model_dump(mode="json")
    )
    if session_read is not None:
        await ws_manager.broadcast(
            "work_session_updated", session_read.model_dump(mode="json")
        )

    return AgentActivityEventResponse(
        event=ActivityEventRead.model_validate(event),
        live_status=live.status,
        session_status=session.status if session else None,
    )


async def _handle_app_usage_batch(
    payload: ApplicationUsageBatchRequest,
    current_user: User,
    db: Session,
) -> ApplicationUsageBatchResponse:
    now = datetime.now(UTC)
    try:
        employee = resolve_employee_for_user(db, current_user)
        if (
            employee.work_configuration is not None
            and employee.work_configuration.tracking_policy == TrackingPolicy.DISABLED
        ):
            raise AuthorizationError(
                "Application monitoring is disabled for this employee's tracking policy."
            )

        device = resolve_active_device(
            db,
            employee,
            device_id=payload.device_id,
            device_identifier=payload.device_identifier,
        )
        session = _resolve_session_for_employee(db, employee.id, payload.session_id)

        saved_count = 0
        dedup_count = 0
        classifications: dict[str, ApplicationCategory] = {}
        latest_app_name: str | None = None

        for item in payload.items:
            cid = item.client_event_id.strip() if item.client_event_id else None
            if cid:
                existing = db.scalar(
                    select(ApplicationUsageLog.id).where(
                        ApplicationUsageLog.client_event_id == cid
                    )
                )
                if existing is not None:
                    dedup_count += 1
                    continue

            app_name = item.application_name.strip()
            exe_name = item.executable_name.strip().lower()
            fallback_cat = _classify_executable(exe_name, app_name)
            category, _ = resolve_app_classification_for_employee(
                db,
                executable_name=exe_name,
                department_id=employee.department_id,
                fallback_category=fallback_cat,
            )
            classifications[exe_name] = category

            app_catalog = get_or_create_application(
                db,
                name=app_name,
                executable_name=exe_name,
                default_productivity=category,
            )

            started = ensure_utc(item.started_at) or now
            ended = ensure_utc(item.ended_at) or started
            if ended < started:
                ended = started

            db.add(
                ApplicationUsageLog(
                    employee_id=employee.id,
                    work_session_id=session.id if session else None,
                    employee_device_id=device.id,
                    application_id=app_catalog.id,
                    process_id=item.process_id,
                    is_idle_excluded=item.is_idle_excluded,
                    application_name=app_name,
                    executable_name=exe_name,
                    category=category,
                    started_at=started,
                    ended_at=ended,
                    duration_seconds=item.duration_seconds,
                    client_event_id=cid,
                )
            )
            saved_count += 1
            if not item.is_idle_excluded:
                latest_app_name = app_name

        live = get_or_create_live_status(db, employee.id)
        if latest_app_name and session is not None:
            live.current_application = latest_app_name
            live.last_activity_at = now
        device.last_seen_at = now

        db.commit()
        board_item = build_live_board_item(employee, live, now)
    except (NotFoundError, AuthorizationError, AuthenticationError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error saving application usage.",
            details=str(exc.__class__.__name__),
        ) from exc

    if saved_count > 0:
        await ws_manager.broadcast(
            "employee_status_updated", board_item.model_dump(mode="json")
        )

    return ApplicationUsageBatchResponse(
        saved_count=saved_count,
        deduplicated_count=dedup_count,
        classifications=classifications,
    )


@router.post(
    "/app-usage",
    response_model=ApplicationUsageBatchResponse,
    summary="Ingest Batch Foreground Application Usage Events",
)
async def ingest_application_usage(
    payload: ApplicationUsageBatchRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApplicationUsageBatchResponse:
    return await _handle_app_usage_batch(payload, current_user, db)


@router.post(
    "/application-usage",
    response_model=ApplicationUsageBatchResponse,
    summary="Ingest Batch Foreground Application Usage Events (Canonical Phase 7 Endpoint)",
)
async def ingest_application_usage_canonical(
    payload: ApplicationUsageBatchRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApplicationUsageBatchResponse:
    return await _handle_app_usage_batch(payload, current_user, db)


@router.post(
    "/website-usage",
    response_model=WebsiteUsageBatchResponse,
    summary="Ingest Domain-Only Approved Website Usage Events",
)
async def ingest_website_usage(
    payload: WebsiteUsageBatchRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WebsiteUsageBatchResponse:
    now = datetime.now(UTC)
    try:
        employee = resolve_employee_for_user(db, current_user)
        if (
            employee.work_configuration is not None
            and employee.work_configuration.tracking_policy == TrackingPolicy.DISABLED
        ):
            raise AuthorizationError(
                "Website monitoring is disabled for this employee's tracking policy."
            )

        device = resolve_active_device(
            db,
            employee,
            device_id=payload.device_id,
            device_identifier=payload.device_identifier,
        )
        session = _resolve_session_for_employee(db, employee.id, payload.session_id)
        if session is None or session.status != SessionStatus.ACTIVE:
            raise ConflictError(
                message="Website usage events are only accepted during an active work session.",
                code="NO_ACTIVE_WORK_SESSION",
            )

        saved_count = 0
        dedup_count = 0
        classifications: dict[str, ApplicationCategory] = {}

        for item in payload.items:
            cid = item.client_event_id.strip() if item.client_event_id else None
            if cid:
                existing = db.scalar(
                    select(WebsiteUsageLog.id).where(
                        WebsiteUsageLog.client_event_id == cid
                    )
                )
                if existing is not None:
                    dedup_count += 1
                    continue

            clean_domain = sanitize_domain(item.domain)
            category, _ = resolve_website_classification_for_employee(
                db,
                domain=clean_domain,
                department_id=employee.department_id,
            )
            classifications[clean_domain] = category
            dom_obj = get_or_create_website_domain(
                db, domain=clean_domain, default_productivity=category
            )

            started = ensure_utc(item.started_at) or now
            ended = ensure_utc(item.ended_at) or started
            if ended < started:
                ended = started

            db.add(
                WebsiteUsageLog(
                    website_domain_id=dom_obj.id,
                    employee_id=employee.id,
                    work_session_id=session.id,
                    employee_device_id=device.id,
                    domain=clean_domain,
                    browser_name=item.browser_name.strip(),
                    browser_executable=item.browser_executable.strip().lower(),
                    category=category,
                    started_at=started,
                    ended_at=ended,
                    duration_seconds=item.duration_seconds,
                    client_event_id=cid,
                )
            )
            saved_count += 1

        device.last_seen_at = now
        db.commit()
    except (NotFoundError, AuthorizationError, ConflictError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error saving website usage.",
            details=str(exc.__class__.__name__),
        ) from exc

    return WebsiteUsageBatchResponse(
        saved_count=saved_count,
        deduplicated_count=dedup_count,
        classifications=classifications,
    )


@router.post(
    "/screenshots",
    response_model=ScreenshotUploadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload Policy-Controlled Desktop Screenshot for Active Work Session",
)
async def upload_agent_screenshot(
    file: UploadFile = File(...),
    device_identifier: str | None = Form(default=None),
    device_id: uuid.UUID | None = Form(default=None),
    session_id: uuid.UUID | None = Form(default=None),
    captured_at: datetime | None = Form(default=None),
    active_application: str | None = Form(default=None),
    client_event_id: str | None = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ScreenshotUploadResponse:
    now = ensure_utc(captured_at) or datetime.now(UTC)
    try:
        employee = resolve_employee_for_user(db, current_user)
        eff_shot = resolve_effective_screenshot_policy(db, employee, today=now.date())
        policy = _policy_for_employee(employee, db=db)
        if not policy.screenshots_enabled or not eff_shot.is_enabled:
            raise AuthorizationError(
                "Screenshot monitoring is disabled for this employee's tracking policy."
            )

        device = resolve_active_device(
            db,
            employee,
            device_id=device_id,
            device_identifier=device_identifier,
        )
        session = _resolve_session_for_employee(db, employee.id, session_id)
        if session is None or session.status != SessionStatus.ACTIVE:
            raise ConflictError(
                message="Screenshots are only permitted during an active work session.",
                code="NO_ACTIVE_WORK_SESSION",
            )

        cid = client_event_id.strip() if client_event_id else None
        if cid:
            existing = db.scalar(
                select(ScreenshotRecord).where(ScreenshotRecord.client_event_id == cid)
            )
            if existing is not None:
                return ScreenshotUploadResponse(
                    id=existing.id,
                    work_session_id=existing.work_session_id,
                    captured_at=ensure_utc(existing.captured_at) or now,
                    file_size_bytes=existing.file_size_bytes,
                    content_type=existing.content_type,
                    image_format=existing.image_format,
                    image_width=existing.image_width,
                    image_height=existing.image_height,
                    upload_status=existing.upload_status,
                    retention_expires_at=ensure_utc(existing.retention_expires_at),
                    deduplicated=True,
                )

        raw = await file.read()
        if not raw:
            from app.models.phase12_notifications_alerts import AlertEventCategory
            from app.services.phase12_service import trigger_operational_alert

            trigger_operational_alert(
                db,
                event_category=AlertEventCategory.SCREENSHOT_UPLOAD_FAILED,
                title=f"Screenshot Upload Failed ({employee.first_name} {employee.last_name})",
                description="Desktop agent uploaded an empty screenshot payload.",
                employee=employee,
                device_id=device.id,
                work_session_id=session.id,
                related_entity_type="work_session",
                related_entity_id=str(session.id),
                commit=True,
            )
            raise AppException(
                "Uploaded screenshot file is empty.",
                code="INVALID_SCREENSHOT",
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )
        if len(raw) > MAX_SCREENSHOT_BYTES:
            raise AppException(
                "Screenshot exceeds maximum allowed size of 10 MB.",
                code="SCREENSHOT_TOO_LARGE",
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        img_fmt, content_type, width, height = extract_image_metadata(raw)
        ext = "png" if img_fmt == "png" else "jpg"

        storage_dir = get_screenshot_storage_root() / str(employee.id)
        storage_dir.mkdir(parents=True, exist_ok=True)
        filename = f"{uuid.uuid4()}.{ext}"
        target_path = storage_dir / filename
        target_path.write_bytes(raw)

        retention_exp = now + timedelta(days=eff_shot.retention_days)

        record = ScreenshotRecord(
            employee_id=employee.id,
            work_session_id=session.id,
            employee_device_id=device.id,
            policy_id=eff_shot.policy_id,
            captured_at=now,
            file_path=str(Path(str(employee.id)) / filename),
            file_size_bytes=len(raw),
            content_type=content_type,
            image_format=img_fmt,
            image_width=width,
            image_height=height,
            upload_status=ScreenshotUploadStatus.UPLOADED,
            retention_expires_at=retention_exp,
            active_application=(
                active_application.strip() if active_application else None
            ),
            is_privacy_paused=False,
            client_event_id=cid,
        )
        db.add(record)
        db.flush()
        record_screenshot_audit(
            db,
            action=ScreenshotAuditAction.UPLOADED,
            actor=current_user,
            screenshot_id=record.id,
            policy_id=eff_shot.policy_id,
            employee_id=employee.id,
            details=f"Uploaded {img_fmt} {width}x{height} ({len(raw)} bytes)",
        )
        device.last_seen_at = now
        db.commit()
        db.refresh(record)
    except (AppException, NotFoundError, AuthorizationError, ConflictError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error storing screenshot metadata.",
            details=str(exc.__class__.__name__),
        ) from exc

    await ws_manager.broadcast(
        "screenshot_captured",
        {
            "screenshot_id": str(record.id),
            "employee_id": str(employee.id),
            "work_session_id": str(session.id),
            "captured_at": now.isoformat(),
            "active_application": record.active_application,
        },
    )

    return ScreenshotUploadResponse(
        id=record.id,
        work_session_id=record.work_session_id,
        captured_at=now,
        file_size_bytes=record.file_size_bytes,
        content_type=record.content_type,
        image_format=record.image_format,
        image_width=record.image_width,
        image_height=record.image_height,
        upload_status=record.upload_status,
        retention_expires_at=retention_exp,
        deduplicated=False,
    )


@router.get(
    "/screenshots/upload-status",
    response_model=AgentScreenshotUploadStatusResponse,
    summary="Check Server-Side Upload Status for Employee Agent Screenshots",
)
def get_agent_screenshot_upload_status(
    limit: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AgentScreenshotUploadStatusResponse:
    employee = resolve_employee_for_user(db, current_user)
    rows = list(
        db.scalars(
            select(ScreenshotRecord)
            .where(ScreenshotRecord.employee_id == employee.id)
            .order_by(ScreenshotRecord.captured_at.desc())
            .limit(limit)
        ).all()
    )
    uploaded = sum(1 for r in rows if r.upload_status == ScreenshotUploadStatus.UPLOADED)
    pending = sum(1 for r in rows if r.upload_status == ScreenshotUploadStatus.PENDING)
    failed = sum(1 for r in rows if r.upload_status == ScreenshotUploadStatus.FAILED)
    return AgentScreenshotUploadStatusResponse(
        uploaded_count=uploaded,
        pending_count=pending,
        failed_count=failed,
        recent=[
            AgentScreenshotUploadStatusItem(
                screenshot_id=r.id,
                client_event_id=r.client_event_id,
                work_session_id=r.work_session_id,
                captured_at=ensure_utc(r.captured_at) or datetime.now(UTC),
                upload_status=r.upload_status,
                file_size_bytes=r.file_size_bytes,
                image_format=r.image_format,
            )
            for r in rows
        ],
    )


@router.post(
    "/sync-events",
    response_model=AgentSyncEventsResponse,
    summary="Synchronize Offline Buffered Desktop Agent Events Idempotently",
)
async def sync_offline_events(
    payload: AgentSyncEventsRequest,
    x_device_credential: str | None = Header(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AgentSyncEventsResponse:
    now = datetime.now(UTC)
    try:
        employee = resolve_employee_for_user(db, current_user)
        device = resolve_active_device(
            db,
            employee,
            device_id=payload.device_id,
            device_identifier=payload.device_identifier,
        )
        from app.services.phase13_service import validate_device_credential

        validate_device_credential(db, x_device_credential, device)
        device.last_sync_at = now

        ordered = sorted(
            payload.events,
            key=lambda e: ensure_utc(e.occurred_at) or now,
        )
        accepted = 0
        deduplicated = 0
        synced_ids: list[str] = []
        last_session: WorkSession | None = None

        live = get_or_create_live_status(db, employee.id)
        for item in ordered:
            cid = item.client_event_id.strip()
            existing = db.scalar(
                select(ActivityEvent.id).where(ActivityEvent.client_event_id == cid)
            )
            if existing is not None:
                deduplicated += 1
                synced_ids.append(cid)
                continue

            session = _resolve_session_for_employee(db, employee.id, item.session_id)
            occurred = ensure_utc(item.occurred_at) or now
            _, live = _apply_activity_event_to_state(
                db=db,
                employee=employee,
                device=device,
                session=session,
                event_type=item.event_type,
                occurred_at=occurred,
                duration_seconds=item.duration_seconds,
                idle_seconds=item.idle_seconds,
                application_name=item.application_name,
                metadata=item.metadata,
                client_event_id=cid,
            )
            accepted += 1
            synced_ids.append(cid)
            if session is not None:
                last_session = session

        db.commit()
        board_item = build_live_board_item(employee, live, now)
    except (NotFoundError, AuthorizationError, AuthenticationError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error synchronizing offline events.",
            details=str(exc.__class__.__name__),
        ) from exc

    if accepted > 0:
        await ws_manager.broadcast(
            "employee_status_updated", board_item.model_dump(mode="json")
        )

    return AgentSyncEventsResponse(
        accepted=accepted,
        deduplicated=deduplicated,
        synced_event_ids=synced_ids,
        live_status=live.status,
        session_status=last_session.status if last_session else None,
    )


@router.get(
    "/tasks",
    response_model=list[AgentTaskItem],
    summary="List Active Assigned Tasks for Authenticated Desktop Agent Employee",
)
def get_agent_assigned_tasks(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AgentTaskItem]:
    employee = resolve_employee_for_user(db, current_user)
    rows = db.scalars(
        select(Task)
        .where(
            Task.assigned_employee_id == employee.id,
            Task.is_archived.is_(False),
            Task.status.in_(
                [
                    TaskStatus.TO_DO,
                    TaskStatus.IN_PROGRESS,
                    TaskStatus.BLOCKED,
                    TaskStatus.REJECTED,
                ]
            ),
        )
        .options(selectinload(Task.project))
        .order_by(Task.due_date.asc())
    ).all()
    return [
        AgentTaskItem(
            id=t.id,
            task_code=t.task_code,
            title=t.title,
            project_id=t.project_id,
            project_name=t.project.name if t.project else "Project",
            status=t.status,
            priority=t.priority,
            due_date=t.due_date,
            estimated_hours=float(t.estimated_hours),
            actual_seconds=int(t.actual_seconds),
        )
        for t in rows
    ]


@router.post(
    "/task-time-entries",
    response_model=AgentTaskTimeSyncResponse,
    summary="Synchronize Offline/Buffered Task Time Entries Idempotently",
)
def sync_agent_task_time_entries(
    payload: AgentTaskTimeSyncRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AgentTaskTimeSyncResponse:
    now = datetime.now(UTC)
    employee = resolve_employee_for_user(db, current_user)
    resolve_active_device(
        db,
        employee,
        device_identifier=payload.device_identifier,
    )

    accepted = 0
    deduplicated = 0
    synced_ids: list[str] = []
    touched_tasks: set[uuid.UUID] = set()

    for item in payload.entries:
        cid = item.client_event_id.strip()
        existing = db.scalar(
            select(TaskTimeEntry.id).where(TaskTimeEntry.client_event_id == cid)
        )
        if existing is not None:
            deduplicated += 1
            synced_ids.append(cid)
            continue

        task = db.scalar(select(Task).where(Task.id == item.task_id))
        if task is None:
            continue
        if task.assigned_employee_id != employee.id and current_user.role not in (
            UserRole.ADMIN,
            UserRole.MANAGER,
        ):
            raise AuthorizationError(
                "Unauthorized cross-employee task time submission rejected."
            )

        session = (
            _resolve_session_for_employee(db, employee.id, item.work_session_id)
            if item.work_session_id is not None
            else None
        )
        started = ensure_utc(item.started_at) or now
        ended = ensure_utc(item.ended_at) or started
        if ended < started:
            ended = started

        db.add(
            TaskTimeEntry(
                task_id=task.id,
                project_id=task.project_id,
                employee_id=employee.id,
                work_session_id=session.id if session else None,
                started_at=started,
                ended_at=ended,
                duration_seconds=item.duration_seconds,
                is_paused=False,
                notes=item.notes.strip() if item.notes else None,
                client_event_id=cid,
            )
        )
        touched_tasks.add(task.id)
        accepted += 1
        synced_ids.append(cid)

    db.flush()
    for tid in touched_tasks:
        t_row = db.scalar(select(Task).where(Task.id == tid))
        if t_row is not None:
            t_row.actual_seconds = int(
                db.scalar(
                    select(func.coalesce(func.sum(TaskTimeEntry.duration_seconds), 0)).where(
                        TaskTimeEntry.task_id == tid
                    )
                )
                or 0
            )
    db.commit()

    return AgentTaskTimeSyncResponse(
        accepted=accepted,
        deduplicated=deduplicated,
        synced_event_ids=synced_ids,
    )
