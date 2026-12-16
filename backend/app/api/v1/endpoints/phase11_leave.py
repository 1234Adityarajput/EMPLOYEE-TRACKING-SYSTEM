import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user, require_roles
from app.core.exceptions import NotFoundError
from app.db.session import get_db
from app.models.attendance import LeaveApprovalStatus, LeaveRequest
from app.models.employee import Employee
from app.models.user import User, UserRole
from app.schemas.attendance import LeaveDecisionRequest
from app.schemas.phase11_attendance_leave import (
    LeaveAnalyticsSummary,
    LeaveApplicationCreate,
    LeaveApplicationRead,
    LeaveBalanceRead,
    LeaveInfoRequest,
    LeaveRejectRequest,
    LeaveTypeCreate,
    LeaveTypeRead,
    LeaveTypeUpdate,
)
from app.services.phase11_service import (
    _safe_doc_path,
    approve_leave_application,
    build_leave_analytics,
    cancel_leave_application,
    create_leave_type,
    get_employee_balances,
    list_all_leave_balances,
    list_leave_applications,
    list_leave_types,
    reject_leave_application,
    request_info_leave_application,
    submit_leave_application,
    update_leave_type,
    upload_leave_attachment,
)
from app.services.productivity_engine import assert_employee_access, resolve_access_scope

leave_router = APIRouter(prefix="/leave", tags=["Leave Management (Phase 11)"])


@leave_router.get(
    "/types",
    response_model=list[LeaveTypeRead],
    summary="List Configurable Leave Types",
)
def api_list_leave_types(
    enabled_only: bool = Query(default=False),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[LeaveTypeRead]:
    return list_leave_types(db, enabled_only=enabled_only)


@leave_router.post(
    "/types",
    response_model=LeaveTypeRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create Leave Type",
)
def api_create_leave_type(
    payload: LeaveTypeCreate,
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> LeaveTypeRead:
    return create_leave_type(db, payload)


@leave_router.put(
    "/types/{leave_type_id}",
    response_model=LeaveTypeRead,
    summary="Update Leave Type Rules",
)
def api_update_leave_type(
    leave_type_id: uuid.UUID,
    payload: LeaveTypeUpdate,
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> LeaveTypeRead:
    return update_leave_type(db, leave_type_id, payload)


@leave_router.get(
    "/analytics",
    response_model=LeaveAnalyticsSummary,
    summary="Leave Management KPIs & Analytics",
)
def api_leave_analytics(
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> LeaveAnalyticsSummary:
    scope = resolve_access_scope(db, current_user)
    return build_leave_analytics(db, scope)


@leave_router.get(
    "/balances",
    response_model=list[LeaveBalanceRead],
    summary="List Leave Balances (Admin/Manager Scoped)",
)
def api_list_leave_balances(
    year: int = Query(default_factory=lambda: datetime.now(UTC).year, ge=2020, le=2100),
    department_id: uuid.UUID | None = Query(default=None),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[LeaveBalanceRead]:
    scope = resolve_access_scope(db, current_user)
    return list_all_leave_balances(db, scope, year=year, department_id=department_id)


@leave_router.get(
    "/balances/{employee_id}",
    response_model=list[LeaveBalanceRead],
    summary="Get Leave Balances for Employee",
)
def api_get_employee_leave_balances(
    employee_id: uuid.UUID,
    year: int = Query(default_factory=lambda: datetime.now(UTC).year, ge=2020, le=2100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[LeaveBalanceRead]:
    scope = resolve_access_scope(db, current_user)
    return get_employee_balances(db, scope, employee_id, year=year)


@leave_router.get(
    "/applications/my",
    response_model=list[LeaveApplicationRead],
    summary="List My Leave Applications",
)
def api_my_leave_applications(
    approval_status: LeaveApprovalStatus | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[LeaveApplicationRead]:
    scope = resolve_access_scope(db, current_user)
    return list_leave_applications(db, scope, my_only=True, approval_status=approval_status)


@leave_router.get(
    "/applications",
    response_model=list[LeaveApplicationRead],
    summary="List Leave Applications (Role-Scoped)",
)
def api_list_leave_applications(
    approval_status: LeaveApprovalStatus | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[LeaveApplicationRead]:
    scope = resolve_access_scope(db, current_user)
    return list_leave_applications(
        db,
        scope,
        approval_status=approval_status,
        department_id=department_id,
        employee_id=employee_id,
    )


@leave_router.post(
    "/applications",
    response_model=LeaveApplicationRead,
    status_code=status.HTTP_201_CREATED,
    summary="Submit Leave Application",
)
def api_submit_leave_application(
    payload: LeaveApplicationCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LeaveApplicationRead:
    scope = resolve_access_scope(db, current_user)
    return submit_leave_application(db, scope, payload, actor=current_user)


@leave_router.post(
    "/applications/{application_id}/attachment",
    response_model=LeaveApplicationRead,
    summary="Upload Supporting Document for Leave Application",
)
async def api_upload_leave_attachment(
    application_id: uuid.UUID,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LeaveApplicationRead:
    scope = resolve_access_scope(db, current_user)
    return await upload_leave_attachment(db, scope, application_id, file)


@leave_router.get(
    "/applications/{application_id}/attachment",
    summary="Download Leave Supporting Document (Protected)",
)
def api_download_leave_attachment(
    application_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    scope = resolve_access_scope(db, current_user)
    lv = db.scalar(
        select(LeaveRequest)
        .where(LeaveRequest.id == application_id)
        .options(selectinload(LeaveRequest.employee))
    )
    if lv is None or not lv.attachment_key:
        raise NotFoundError("Leave attachment not found.")
    assert_employee_access(scope, lv.employee_id)
    path = _safe_doc_path("leave_attachments", lv.attachment_key)
    if not path.exists():
        raise NotFoundError("Attachment file missing on storage.")
    return FileResponse(path=str(path), filename=lv.attachment_name or "leave_attachment")


@leave_router.put(
    "/applications/{application_id}/approve",
    response_model=LeaveApplicationRead,
    summary="Approve Leave Application",
)
def api_approve_leave_application(
    application_id: uuid.UUID,
    payload: LeaveDecisionRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> LeaveApplicationRead:
    scope = resolve_access_scope(db, current_user)
    return approve_leave_application(db, scope, application_id, payload.admin_comments, actor=current_user)


@leave_router.put(
    "/applications/{application_id}/reject",
    response_model=LeaveApplicationRead,
    summary="Reject Leave Application (Reason Required)",
)
def api_reject_leave_application(
    application_id: uuid.UUID,
    payload: LeaveRejectRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> LeaveApplicationRead:
    scope = resolve_access_scope(db, current_user)
    return reject_leave_application(db, scope, application_id, payload.admin_comments, actor=current_user)


@leave_router.put(
    "/applications/{application_id}/request-info",
    response_model=LeaveApplicationRead,
    summary="Request Additional Information on Leave Application",
)
def api_request_info_leave(
    application_id: uuid.UUID,
    payload: LeaveInfoRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> LeaveApplicationRead:
    scope = resolve_access_scope(db, current_user)
    return request_info_leave_application(db, scope, application_id, payload.message, actor=current_user)


@leave_router.put(
    "/applications/{application_id}/cancel",
    response_model=LeaveApplicationRead,
    summary="Cancel Pending Leave Application",
)
def api_cancel_leave_application(
    application_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LeaveApplicationRead:
    scope = resolve_access_scope(db, current_user)
    return cancel_leave_application(db, scope, application_id, actor=current_user)
