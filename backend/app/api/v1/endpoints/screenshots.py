import csv
import io
import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user, require_roles
from app.core.exceptions import AuthorizationError, DatabaseUnavailableError, NotFoundError
from app.db.session import get_db
from app.models.agent_tracking import ScreenshotRecord
from app.models.employee import Employee
from app.models.screenshot_management import ScreenshotAuditAction, ScreenshotUploadStatus
from app.models.user import User, UserRole
from app.schemas.screenshot_management import (
    DateRangeFilter,
    EmployeeScreenshotTimelineResponse,
    RetentionPurgeResponse,
    ScreenshotAuditLogRead,
    ScreenshotItemRead,
    ScreenshotListResponse,
    ScreenshotPolicyCreateRequest,
    ScreenshotPolicyRead,
    ScreenshotPolicyUpdateRequest,
    ScreenshotStorageAnalyticsResponse,
    ScreenshotSummaryResponse,
    SignedScreenshotUrlResponse,
)
from app.services.screenshot_service import (
    _to_screenshot_item,
    assert_viewer_authorized,
    build_screenshot_summary,
    create_screenshot_policy,
    create_signed_view_token,
    delete_screenshot_and_file,
    delete_screenshot_policy,
    get_employee_screenshot_timeline,
    get_storage_analytics,
    list_screenshot_audit_logs,
    list_screenshot_policies,
    list_screenshots_gallery,
    purge_expired_screenshots,
    record_screenshot_audit,
    safe_resolve_screenshot_path,
    update_screenshot_policy,
    verify_signed_view_token,
)

screenshots_router = APIRouter(prefix="/screenshots", tags=["Screenshot Monitoring"])
policies_router = APIRouter(prefix="/screenshot-policies", tags=["Screenshot Policies"])


@screenshots_router.get(
    "/summary",
    response_model=ScreenshotSummaryResponse,
    summary="Screenshot Monitoring KPI Summary",
)
def get_screenshots_summary(
    date_range: DateRangeFilter = Query(default="today"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ScreenshotSummaryResponse:
    return build_screenshot_summary(
        db,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
    )


@screenshots_router.get(
    "",
    response_model=ScreenshotListResponse,
    summary="List Filtered Screenshots for Gallery",
)
def get_screenshots_gallery(
    date_range: DateRangeFilter = Query(default="7d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    upload_status: ScreenshotUploadStatus | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=100),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ScreenshotListResponse:
    return list_screenshots_gallery(
        db,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
        upload_status=upload_status,
        search=search,
        page=page,
        page_size=page_size,
    )


@screenshots_router.get(
    "/storage",
    response_model=ScreenshotStorageAnalyticsResponse,
    summary="Screenshot Storage Analytics by Department and Employee",
)
def get_screenshot_storage_stats(
    date_range: DateRangeFilter = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ScreenshotStorageAnalyticsResponse:
    return get_storage_analytics(
        db, date_range=date_range, start_date=start_date, end_date=end_date
    )


@screenshots_router.post(
    "/retention/purge",
    response_model=RetentionPurgeResponse,
    summary="Enforce Retention Policy by Removing Expired Screenshots",
)
def trigger_retention_purge(
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> RetentionPurgeResponse:
    try:
        return purge_expired_screenshots(db, actor=current_user)
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Unable to purge expired screenshots.",
            details=str(exc.__class__.__name__),
        ) from exc


@screenshots_router.get(
    "/export",
    summary="Export Filtered Screenshot Metadata as CSV",
)
def export_screenshots_csv(
    date_range: DateRangeFilter = Query(default="7d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    upload_status: ScreenshotUploadStatus | None = Query(default=None),
    search: str | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    res = list_screenshots_gallery(
        db,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
        upload_status=upload_status,
        search=search,
        page=1,
        page_size=1000,
    )
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(
        [
            "Screenshot ID",
            "Employee",
            "Employee Code",
            "Department",
            "Device",
            "Session ID",
            "Captured At",
            "Application",
            "Format",
            "Resolution",
            "Size (bytes)",
            "Upload Status",
            "Retention Expires At",
        ]
    )
    for item in res.items:
        w.writerow(
            [
                str(item.id),
                item.employee_name,
                item.employee_code,
                item.department_name,
                item.device_name,
                str(item.work_session_id),
                item.captured_at.isoformat(),
                item.active_application or "",
                item.image_format,
                f"{item.image_width}x{item.image_height}",
                item.file_size_bytes,
                item.upload_status.value,
                item.retention_expires_at.isoformat() if item.retention_expires_at else "",
            ]
        )
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="screenshots_metadata.csv"'},
    )


@screenshots_router.get(
    "/audit-logs",
    response_model=list[ScreenshotAuditLogRead],
    summary="List Security Audit Logs for Screenshot Access & Policy Changes",
)
def get_screenshot_audit_logs(
    limit: int = Query(default=50, ge=1, le=200),
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> list[ScreenshotAuditLogRead]:
    return list_screenshot_audit_logs(db, limit=limit)


@screenshots_router.get(
    "/employee/{employee_id}",
    response_model=EmployeeScreenshotTimelineResponse,
    summary="Employee Screenshot History Grouped by Work Session",
)
def get_employee_screenshots(
    employee_id: uuid.UUID,
    date_range: DateRangeFilter = Query(default="7d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> EmployeeScreenshotTimelineResponse:
    return get_employee_screenshot_timeline(
        db,
        employee_id,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
    )


@screenshots_router.get(
    "/{screenshot_id}",
    response_model=ScreenshotItemRead,
    summary="Get Single Screenshot Metadata",
)
def get_screenshot_metadata(
    screenshot_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ScreenshotItemRead:
    rec = db.scalar(
        select(ScreenshotRecord)
        .where(ScreenshotRecord.id == screenshot_id)
        .options(
            selectinload(ScreenshotRecord.employee).selectinload(Employee.department),
            selectinload(ScreenshotRecord.employee_device),
        )
    )
    if rec is None:
        raise NotFoundError("Screenshot not found.")
    assert_viewer_authorized(db, rec, current_user)
    return _to_screenshot_item(rec)


@screenshots_router.get(
    "/{screenshot_id}/signed-url",
    response_model=SignedScreenshotUrlResponse,
    summary="Generate Short-Lived Signed View Path for Authorized Screenshot Viewer",
)
def get_screenshot_signed_url(
    screenshot_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> SignedScreenshotUrlResponse:
    rec = db.scalar(
        select(ScreenshotRecord)
        .where(ScreenshotRecord.id == screenshot_id)
        .options(selectinload(ScreenshotRecord.employee))
    )
    if rec is None:
        raise NotFoundError("Screenshot not found.")
    assert_viewer_authorized(db, rec, current_user)
    token = create_signed_view_token(rec.id, current_user.id, ttl_seconds=120)
    return SignedScreenshotUrlResponse(
        screenshot_id=rec.id,
        signed_path=f"/api/v1/screenshots/{rec.id}/view?token={token}",
        expires_in_seconds=120,
    )


@screenshots_router.get(
    "/{screenshot_id}/view",
    summary="Stream Original Screenshot Image Securely",
)
def view_screenshot_image(
    screenshot_id: uuid.UUID,
    token: str | None = Query(default=None),
    current_user: User | None = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    # Support standard Bearer auth; short-lived signed token validates user when Bearer matches
    rec = db.scalar(
        select(ScreenshotRecord)
        .where(ScreenshotRecord.id == screenshot_id)
        .options(selectinload(ScreenshotRecord.employee))
    )
    if rec is None:
        raise NotFoundError("Screenshot not found.")
    if current_user is None:
        raise AuthorizationError("Authentication required to view screenshot.")
    if token is not None:
        tok_uid = verify_signed_view_token(token, screenshot_id)
        if tok_uid != current_user.id:
            raise AuthorizationError("Signed screenshot token is invalid or expired.")
    assert_viewer_authorized(db, rec, current_user)

    img_path = safe_resolve_screenshot_path(rec.file_path)
    if not img_path.exists():
        raise NotFoundError("Screenshot file missing from secure storage.")

    raw = img_path.read_bytes()
    record_screenshot_audit(
        db,
        action=ScreenshotAuditAction.VIEWED,
        actor=current_user,
        screenshot_id=rec.id,
        employee_id=rec.employee_id,
        details=f"Viewed {rec.image_format} ({rec.file_size_bytes} bytes)",
    )
    db.commit()
    return Response(
        content=raw,
        media_type=rec.content_type,
        headers={"Cache-Control": "no-store, max-age=0"},
    )


@screenshots_router.get(
    "/{screenshot_id}/download",
    summary="Download Original Screenshot Image with Audit Logging",
)
def download_screenshot_image(
    screenshot_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> Response:
    rec = db.scalar(
        select(ScreenshotRecord)
        .where(ScreenshotRecord.id == screenshot_id)
        .options(selectinload(ScreenshotRecord.employee))
    )
    if rec is None:
        raise NotFoundError("Screenshot not found.")
    assert_viewer_authorized(db, rec, current_user)

    img_path = safe_resolve_screenshot_path(rec.file_path)
    if not img_path.exists():
        raise NotFoundError("Screenshot file missing from secure storage.")

    raw = img_path.read_bytes()
    ext = "jpg" if rec.image_format == "jpeg" else rec.image_format
    record_screenshot_audit(
        db,
        action=ScreenshotAuditAction.DOWNLOADED,
        actor=current_user,
        screenshot_id=rec.id,
        employee_id=rec.employee_id,
        details=f"Downloaded {rec.id}.{ext}",
    )
    db.commit()
    return Response(
        content=raw,
        media_type=rec.content_type,
        headers={
            "Content-Disposition": f'attachment; filename="screenshot_{rec.id}.{ext}"',
            "Cache-Control": "no-store, max-age=0",
        },
    )


@screenshots_router.delete(
    "/{screenshot_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete Screenshot File and Metadata (Admin Only)",
)
def delete_screenshot(
    screenshot_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> Response:
    rec = db.scalar(select(ScreenshotRecord).where(ScreenshotRecord.id == screenshot_id))
    if rec is None:
        raise NotFoundError("Screenshot not found.")
    delete_screenshot_and_file(db, rec, actor=current_user)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Screenshot Policy Routes ---


@policies_router.get(
    "",
    response_model=list[ScreenshotPolicyRead],
    summary="List Configured Screenshot Monitoring Policies",
)
def get_policies(
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[ScreenshotPolicyRead]:
    return list_screenshot_policies(db)


@policies_router.post(
    "",
    response_model=ScreenshotPolicyRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create Screenshot Monitoring Policy",
)
def create_policy(
    payload: ScreenshotPolicyCreateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ScreenshotPolicyRead:
    return create_screenshot_policy(db, payload, actor=current_user)


@policies_router.put(
    "/{policy_id}",
    response_model=ScreenshotPolicyRead,
    summary="Update Screenshot Monitoring Policy",
)
def edit_policy(
    policy_id: uuid.UUID,
    payload: ScreenshotPolicyUpdateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ScreenshotPolicyRead:
    return update_screenshot_policy(db, policy_id, payload, actor=current_user)


@policies_router.delete(
    "/{policy_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete Screenshot Monitoring Policy",
)
def remove_policy(
    policy_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> Response:
    delete_screenshot_policy(db, policy_id, actor=current_user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
