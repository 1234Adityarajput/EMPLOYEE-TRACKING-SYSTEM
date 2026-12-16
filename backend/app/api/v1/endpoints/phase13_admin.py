import csv
import io
import math
import uuid
from datetime import UTC, date, datetime, timedelta

from fastapi import APIRouter, Depends, File, Query, Request, UploadFile, status
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user, require_roles
from app.core.exceptions import AppException, NotFoundError
from app.db.session import get_db
from app.models.employee import Employee
from app.models.employee_device import EmployeeDevice, EmployeeDeviceRegistrationStatus
from app.models.phase13_admin_security import (
    AgentRelease,
    AgentReleaseStatus,
    AgentUpdateStatus,
    AuditResult,
    BackupRecord,
    DeviceRegistrationRequest,
    LoginHistory,
    SecurityEvent,
    SystemAuditLog,
    UserSession,
)
from app.models.user import User, UserRole
from app.schemas.common import MessageResponse
from app.schemas.phase13_admin_security import (
    AdminDeviceRead,
    AdminResetPasswordRequest,
    AdminUserCreate,
    AdminUserRead,
    AdminUserUpdate,
    AgentReleaseCreate,
    AgentReleaseRead,
    AgentReleaseUpdate,
    AgentUpdateStatusRead,
    AgentVersionsOverviewResponse,
    BackupCreateRequest,
    BackupRecordRead,
    BackupRestoreRequest,
    DataRetentionBulkUpdate,
    DataRetentionPolicyRead,
    DeviceDecisionRequest,
    DeviceRegisterRequest13,
    DeviceRegisterResponse13,
    DeviceRegistrationRequestRead,
    DeviceSecurityHistoryResponse,
    LoginHistoryRead,
    MonitoringPolicyResponse,
    MonitoringPolicyUpdate,
    OrganizationSettingRead,
    OrganizationSettingUpdate,
    PermissionMatrixResponse,
    PermissionRead,
    RoleCreate,
    RoleRead,
    RoleUpdate,
    StorageSummaryResponse,
    SystemAdminOverviewResponse,
    SystemAuditLogPaginatedResponse,
    SystemAuditLogRead,
    SystemHealthResponse,
    UserSessionRead,
)
from app.services.phase13_service import (
    _agent_releases_dir,
    _to_admin_device_read,
    _to_agent_release_read,
    _to_reg_req_read,
    assert_user_permission,
    attach_installer_to_release,
    create_admin_user,
    create_agent_release,
    create_custom_role,
    create_database_backup,
    decide_device_status,
    ensure_monitoring_policy,
    ensure_org_settings,
    ensure_roles_and_permissions,
    get_agent_versions_overview,
    get_device_security_history,
    get_monitoring_policy_response,
    get_permission_matrix,
    get_storage_summary,
    get_system_admin_overview,
    get_system_health,
    list_admin_users,
    list_retention_policies_with_counts,
    publish_new_monitoring_policy_version,
    record_audit_log,
    register_windows_device,
    reset_user_password,
    restore_backup_record,
    run_retention_cleanup,
    update_admin_user,
    update_agent_release,
    update_org_settings,
    update_retention_policies,
    update_role_permissions,
)

devices_router = APIRouter(prefix="/devices", tags=["Devices & Credentials (Phase 13)"])
agent_mgmt_router = APIRouter(prefix="/agent", tags=["Windows Agent Releases (Phase 13)"])
settings_router = APIRouter(prefix="/settings", tags=["Organization & Monitoring Settings (Phase 13)"])
admin_router = APIRouter(prefix="/admin", tags=["System Administration (Phase 13)"])
audit_logs_router = APIRouter(prefix="/audit-logs", tags=["System Audit Logs (Phase 13)"])


def _ip(request: Request) -> str | None:
    return request.client.host if request.client else None


# ==================== DEVICE MANAGEMENT ====================


@devices_router.get("", response_model=list[AdminDeviceRead], summary="List Registered Devices")
def api_list_devices(
    status_filter: str | None = Query(default=None, alias="status"),
    department_id: uuid.UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[AdminDeviceRead]:
    assert_user_permission(db, current_user, "device_management", "view")
    stmt = (
        select(EmployeeDevice)
        .join(Employee, EmployeeDevice.employee_id == Employee.id)
        .options(selectinload(EmployeeDevice.employee).selectinload(Employee.department))
        .order_by(EmployeeDevice.created_at.desc())
    )
    if department_id is not None:
        stmt = stmt.where(Employee.department_id == department_id)
    if search and search.strip():
        pat = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                EmployeeDevice.device_name.ilike(pat),
                EmployeeDevice.device_identifier.ilike(pat),
                Employee.first_name.ilike(pat),
                Employee.last_name.ilike(pat),
                Employee.employee_code.ilike(pat),
            )
        )
    rows = [_to_admin_device_read(db, d) for d in db.scalars(stmt).all()]
    if status_filter:
        rows = [r for r in rows if r.effective_status == status_filter]
    return rows


@devices_router.get(
    "/requests",
    response_model=list[DeviceRegistrationRequestRead],
    summary="List Device Registration Requests",
)
def api_list_device_requests(
    status_filter: str | None = Query(default=None, alias="status"),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[DeviceRegistrationRequestRead]:
    assert_user_permission(db, current_user, "device_management", "view")
    stmt = (
        select(DeviceRegistrationRequest)
        .options(selectinload(DeviceRegistrationRequest.employee).selectinload(Employee.department))
        .order_by(DeviceRegistrationRequest.requested_at.desc())
    )
    if status_filter:
        stmt = stmt.where(DeviceRegistrationRequest.status == status_filter)
    return [_to_reg_req_read(db, r) for r in db.scalars(stmt).all()]


@devices_router.post(
    "/register",
    response_model=DeviceRegisterResponse13,
    status_code=status.HTTP_201_CREATED,
    summary="Secure Windows Device Enrollment & Credential Issuance",
)
def api_register_device_workflow(
    payload: DeviceRegisterRequest13,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DeviceRegisterResponse13:
    return register_windows_device(db, current_user, payload, ip_address=_ip(request))


@devices_router.get("/me", response_model=list[AdminDeviceRead], summary="Get Authenticated Employee Devices")
def api_get_my_devices(
    device_identifier: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AdminDeviceRead]:
    from app.services.monitoring_service import resolve_employee_for_user

    employee = resolve_employee_for_user(db, current_user)
    stmt = (
        select(EmployeeDevice)
        .where(EmployeeDevice.employee_id == employee.id)
        .options(selectinload(EmployeeDevice.employee).selectinload(Employee.department))
        .order_by(EmployeeDevice.created_at.desc())
    )
    if device_identifier and device_identifier.strip():
        stmt = stmt.where(
            func.lower(EmployeeDevice.device_identifier) == device_identifier.strip().lower()
        )
    return [_to_admin_device_read(db, d) for d in db.scalars(stmt).all()]


@devices_router.get("/status", summary="Get Current Windows Device Approval & Credential Status")
def api_get_device_status(
    device_identifier: str = Query(..., min_length=3, max_length=128),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.services.monitoring_service import resolve_employee_for_user
    from app.services.phase13_service import ensure_org_settings

    employee = resolve_employee_for_user(db, current_user)
    dev = db.scalar(
        select(EmployeeDevice)
        .where(
            EmployeeDevice.employee_id == employee.id,
            func.lower(EmployeeDevice.device_identifier) == device_identifier.strip().lower(),
        )
        .options(selectinload(EmployeeDevice.employee).selectinload(Employee.department))
    )
    org = ensure_org_settings(db)
    if dev is None:
        return {
            "found": False,
            "device": None,
            "approval_status": "not_registered",
            "effective_status": "not_registered",
            "has_active_credential": False,
            "approval_required": org.require_device_approval,
            "rejected_reason": None,
        }
    read = _to_admin_device_read(db, dev)
    return {
        "found": True,
        "device": read.model_dump(mode="json"),
        "approval_status": read.approval_status.value,
        "effective_status": read.effective_status,
        "has_active_credential": read.has_active_credential,
        "approval_required": org.require_device_approval,
        "rejected_reason": read.rejected_reason,
    }


@devices_router.get("/{device_id}", response_model=AdminDeviceRead, summary="Get Device Details")
def api_get_device(
    device_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AdminDeviceRead:
    assert_user_permission(db, current_user, "device_management", "view")
    dev = db.scalar(select(EmployeeDevice).where(EmployeeDevice.id == device_id))
    if dev is None:
        raise NotFoundError("Device not found.")
    return _to_admin_device_read(db, dev)


@devices_router.get(
    "/{device_id}/history",
    response_model=DeviceSecurityHistoryResponse,
    summary="Get Device Credentials, Registration & Security History",
)
def api_get_device_history(
    device_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> DeviceSecurityHistoryResponse:
    assert_user_permission(db, current_user, "device_management", "view")
    return get_device_security_history(db, device_id)


@devices_router.put("/{device_id}/approve", response_model=DeviceRegisterResponse13)
def api_approve_device(
    device_id: uuid.UUID,
    request: Request,
    payload: DeviceDecisionRequest | None = None,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> DeviceRegisterResponse13:
    dev, cred = decide_device_status(
        db, current_user, device_id, "approve", payload.notes if payload else None, ip_address=_ip(request)
    )
    req = db.scalar(
        select(DeviceRegistrationRequest)
        .where(DeviceRegistrationRequest.employee_device_id == dev.id)
        .order_by(DeviceRegistrationRequest.requested_at.desc())
    )
    return DeviceRegisterResponse13(
        device=dev,
        registration_request=_to_reg_req_read(db, req)
        if req
        else DeviceRegistrationRequestRead(
            id=dev.id,
            employee_id=dev.employee_id,
            employee_name=dev.employee_name,
            employee_code=dev.employee_code,
            department_name=dev.department_name,
            employee_device_id=dev.id,
            device_name=dev.device_name,
            device_identifier=dev.device_identifier,
            os_name=dev.os_name,
            os_version=dev.os_version,
            agent_version=dev.agent_version,
            status="approved",  # type: ignore[arg-type]
            is_duplicate_detected=False,
            requested_at=dev.registration_date,
        ),
        device_credential_token=cred,
        approval_required=False,
    )


@devices_router.put("/{device_id}/reject", response_model=AdminDeviceRead)
def api_reject_device(
    device_id: uuid.UUID,
    request: Request,
    payload: DeviceDecisionRequest | None = None,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminDeviceRead:
    dev, _ = decide_device_status(
        db, current_user, device_id, "reject", payload.notes if payload else None, ip_address=_ip(request)
    )
    return dev


@devices_router.put("/{device_id}/disable", response_model=AdminDeviceRead)
def api_disable_device(
    device_id: uuid.UUID,
    request: Request,
    payload: DeviceDecisionRequest | None = None,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminDeviceRead:
    dev, _ = decide_device_status(
        db, current_user, device_id, "disable", payload.notes if payload else None, ip_address=_ip(request)
    )
    return dev


@devices_router.put("/{device_id}/activate", response_model=AdminDeviceRead)
def api_activate_device(
    device_id: uuid.UUID,
    request: Request,
    payload: DeviceDecisionRequest | None = None,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminDeviceRead:
    dev, _ = decide_device_status(
        db, current_user, device_id, "activate", payload.notes if payload else None, ip_address=_ip(request)
    )
    return dev


@devices_router.put("/{device_id}/revoke", response_model=AdminDeviceRead)
def api_revoke_device(
    device_id: uuid.UUID,
    request: Request,
    payload: DeviceDecisionRequest | None = None,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminDeviceRead:
    dev, _ = decide_device_status(
        db, current_user, device_id, "revoke", payload.notes if payload else None, ip_address=_ip(request)
    )
    return dev


# ==================== WINDOWS AGENT VERSION MANAGEMENT ====================


@agent_mgmt_router.get("/releases", response_model=list[AgentReleaseRead])
def api_list_agent_releases(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AgentReleaseRead]:
    rows = list(db.scalars(select(AgentRelease).order_by(AgentRelease.created_at.desc())).all())
    return [_to_agent_release_read(db, r) for r in rows]


@agent_mgmt_router.post(
    "/releases",
    response_model=AgentReleaseRead,
    status_code=status.HTTP_201_CREATED,
)
def api_create_agent_release(
    payload: AgentReleaseCreate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AgentReleaseRead:
    return create_agent_release(db, current_user, payload, ip_address=_ip(request))


@agent_mgmt_router.put("/releases/{release_id}", response_model=AgentReleaseRead)
def api_update_agent_release(
    release_id: uuid.UUID,
    payload: AgentReleaseUpdate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AgentReleaseRead:
    return update_agent_release(db, current_user, release_id, payload, ip_address=_ip(request))


@agent_mgmt_router.post("/releases/{release_id}/installer", response_model=AgentReleaseRead)
async def api_upload_agent_installer(
    release_id: uuid.UUID,
    request: Request,
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AgentReleaseRead:
    raw = await file.read()
    return attach_installer_to_release(
        db,
        current_user,
        release_id,
        file.filename or "workforce360-agent-setup.exe",
        raw,
        ip_address=_ip(request),
    )


@agent_mgmt_router.get("/releases/{release_id}/download")
def api_download_agent_installer(
    release_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rel = db.scalar(select(AgentRelease).where(AgentRelease.id == release_id))
    if rel is None or not rel.installer_storage_key:
        raise NotFoundError("Approved installer package not found.")
    if rel.status not in {AgentReleaseStatus.PUBLISHED, AgentReleaseStatus.DEPRECATED} and current_user.role != UserRole.ADMIN:
        raise AppException("Release is not approved for download.", code="RELEASE_UNAPPROVED", status_code=403)
    fpath = (_agent_releases_dir() / rel.installer_storage_key).resolve()
    if not fpath.is_file():
        raise NotFoundError("Installer binary missing from storage.")
    return FileResponse(
        path=fpath,
        filename=rel.installer_filename or f"workforce360-agent-{rel.version}.exe",
        media_type="application/octet-stream",
        headers={"X-Agent-SHA256": rel.sha256_checksum or ""},
    )


@agent_mgmt_router.get("/version", summary="Check Latest Approved Windows Agent Version")
def api_get_agent_latest_version(
    current_version: str | None = Query(default=None),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    published = list(
        db.scalars(
            select(AgentRelease)
            .where(
                AgentRelease.status == AgentReleaseStatus.PUBLISHED,
                func.lower(AgentRelease.platform) == "windows",
            )
            .order_by(AgentRelease.published_at.desc(), AgentRelease.created_at.desc())
        ).all()
    )
    stable = next((r for r in published if r.is_stable), published[0] if published else None)
    latest = published[0] if published else None
    recommended = stable or latest
    update_available = bool(
        recommended
        and current_version
        and recommended.version.strip() != current_version.strip()
    )
    return {
        "platform": "windows",
        "platform_scope": "Windows Only (Initial Scope)",
        "latest_available_version": latest.version if latest else None,
        "current_stable_version": stable.version if stable else None,
        "recommended_release_id": str(recommended.id) if recommended else None,
        "recommended_version": recommended.version if recommended else None,
        "min_os_version": recommended.min_os_version if recommended else "Windows 10",
        "release_notes": recommended.release_notes if recommended else None,
        "sha256_checksum": recommended.sha256_checksum if recommended else None,
        "installer_filename": recommended.installer_filename if recommended else None,
        "installer_size_bytes": recommended.installer_size_bytes if recommended else 0,
        "allow_auto_update": recommended.allow_auto_update if recommended else False,
        "update_available": update_available,
        "download_url": (
            f"/api/v1/agent/releases/{recommended.id}/download"
            if recommended and recommended.installer_storage_key
            else None
        ),
    }


@agent_mgmt_router.post("/update-status", summary="Report Windows Agent Update Status")
def api_report_agent_update_status(
    payload: dict,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.phase13_admin_security import AgentUpdateState
    from app.services.monitoring_service import resolve_employee_for_user

    employee = resolve_employee_for_user(db, current_user)
    device_identifier = str(payload.get("device_identifier") or "").strip()
    dev = db.scalar(
        select(EmployeeDevice).where(
            EmployeeDevice.employee_id == employee.id,
            func.lower(EmployeeDevice.device_identifier) == device_identifier.lower(),
        )
    )
    if dev is None:
        raise NotFoundError("Registered device not found for update status report.")
    installed_ver = str(payload.get("installed_version") or dev.agent_version).strip()
    target_ver = payload.get("target_version")
    state_raw = str(payload.get("state") or "up_to_date").strip().lower()
    err_msg = payload.get("error_message")
    now_utc = datetime.now(UTC)
    try:
        state_enum = AgentUpdateState(state_raw)
    except ValueError:
        state_enum = AgentUpdateState.UP_TO_DATE

    upd = db.scalar(
        select(AgentUpdateStatus).where(AgentUpdateStatus.employee_device_id == dev.id)
    )
    if upd is None:
        upd = AgentUpdateStatus(
            employee_device_id=dev.id,
            installed_version=installed_ver,
            target_version=str(target_ver) if target_ver else installed_ver,
            state=state_enum,
            last_checked_at=now_utc,
            last_updated_at=now_utc if state_enum == AgentUpdateState.UPDATED else None,
            error_message=str(err_msg) if err_msg else None,
        )
        db.add(upd)
    else:
        upd.installed_version = installed_ver
        if target_ver:
            upd.target_version = str(target_ver)
        upd.state = state_enum
        upd.last_checked_at = now_utc
        if state_enum == AgentUpdateState.UPDATED:
            upd.last_updated_at = now_utc
        upd.error_message = str(err_msg) if err_msg else None

    dev.agent_version = installed_ver
    dev.update_required = state_enum == AgentUpdateState.UPDATE_AVAILABLE
    db.commit()
    return {"ok": True, "state": state_enum.value, "installed_version": installed_ver}


@agent_mgmt_router.get("/versions", response_model=AgentVersionsOverviewResponse)
def api_get_agent_versions(
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AgentVersionsOverviewResponse:
    return get_agent_versions_overview(db)


@agent_mgmt_router.get("/update-status", response_model=list[AgentUpdateStatusRead])
def api_get_agent_update_statuses(
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[AgentUpdateStatusRead]:
    return get_agent_versions_overview(db).update_statuses


# ==================== ORGANIZATION & MONITORING POLICIES ====================


@settings_router.get("/organization", response_model=OrganizationSettingRead)
def api_get_organization_settings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrganizationSettingRead:
    return OrganizationSettingRead.model_validate(ensure_org_settings(db))


@settings_router.put("/organization", response_model=OrganizationSettingRead)
def api_update_organization_settings(
    payload: OrganizationSettingUpdate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> OrganizationSettingRead:
    return update_org_settings(db, current_user, payload, ip_address=_ip(request))


@settings_router.get("/monitoring", response_model=MonitoringPolicyResponse)
def api_get_monitoring_policies(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MonitoringPolicyResponse:
    return get_monitoring_policy_response(db)


@settings_router.put("/monitoring", response_model=MonitoringPolicyResponse)
def api_save_monitoring_policy_draft(
    payload: MonitoringPolicyUpdate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> MonitoringPolicyResponse:
    return publish_new_monitoring_policy_version(
        db, current_user, payload, publish_now=False, ip_address=_ip(request)
    )


@settings_router.get("/monitoring/history")
def api_monitoring_policy_history(
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    return get_monitoring_policy_response(db).history


@settings_router.post("/monitoring/publish", response_model=MonitoringPolicyResponse)
def api_publish_monitoring_policy(
    payload: MonitoringPolicyUpdate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> MonitoringPolicyResponse:
    return publish_new_monitoring_policy_version(
        db, current_user, payload, publish_now=True, ip_address=_ip(request)
    )


# ==================== ADMIN OVERVIEW, USERS, ROLES, SESSIONS, DATA ====================


@admin_router.get("/overview", response_model=SystemAdminOverviewResponse)
def api_system_admin_overview(
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> SystemAdminOverviewResponse:
    assert_user_permission(db, current_user, "dashboard_access", "view")
    return get_system_admin_overview(db)


@admin_router.get("/users", response_model=list[AdminUserRead])
def api_list_admin_users(
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[AdminUserRead]:
    assert_user_permission(db, current_user, "user_management", "view")
    return list_admin_users(db)


@admin_router.post(
    "/users",
    response_model=AdminUserRead,
    status_code=status.HTTP_201_CREATED,
)
def api_create_admin_user(
    payload: AdminUserCreate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminUserRead:
    return create_admin_user(db, current_user, payload, ip_address=_ip(request))


@admin_router.put("/users/{user_id}", response_model=AdminUserRead)
def api_update_admin_user(
    user_id: uuid.UUID,
    payload: AdminUserUpdate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminUserRead:
    return update_admin_user(db, current_user, user_id, payload, ip_address=_ip(request))


@admin_router.post("/users/{user_id}/reset-password", response_model=MessageResponse)
def api_admin_reset_password(
    user_id: uuid.UUID,
    payload: AdminResetPasswordRequest,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> MessageResponse:
    reset_user_password(db, current_user, user_id, payload.new_password, ip_address=_ip(request))
    return MessageResponse(message="User credentials reset and active sessions invalidated.")


@admin_router.get("/roles", response_model=list[RoleRead])
def api_list_roles(
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[RoleRead]:
    assert_user_permission(db, current_user, "user_management", "view")
    return get_permission_matrix(db).roles


@admin_router.post("/roles", response_model=RoleRead, status_code=status.HTTP_201_CREATED)
def api_create_role(
    payload: RoleCreate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> RoleRead:
    return create_custom_role(db, current_user, payload, ip_address=_ip(request))


@admin_router.put("/roles/{role_id}", response_model=RoleRead)
def api_update_role(
    role_id: uuid.UUID,
    payload: RoleUpdate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> RoleRead:
    return update_role_permissions(db, current_user, role_id, payload, ip_address=_ip(request))


@admin_router.get("/permissions", response_model=PermissionMatrixResponse)
def api_get_permissions_matrix(
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> PermissionMatrixResponse:
    assert_user_permission(db, current_user, "user_management", "view")
    return get_permission_matrix(db)


@admin_router.get("/sessions", response_model=list[UserSessionRead])
def api_list_active_sessions(
    active_only: bool = Query(default=True),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[UserSessionRead]:
    stmt = select(UserSession).options(selectinload(UserSession.user))
    if current_user.role != UserRole.ADMIN:
        stmt = stmt.where(UserSession.user_id == current_user.id)
    if active_only:
        stmt = stmt.where(UserSession.is_active.is_(True))
    rows = list(db.scalars(stmt.order_by(UserSession.issued_at.desc()).limit(100)).all())
    return [
        UserSessionRead(
            id=s.id,
            user_id=s.user_id,
            user_email=s.user.email if s.user else "unknown",
            user_name=s.user.full_name if s.user else "Unknown",
            ip_address=s.ip_address,
            user_agent=s.user_agent,
            issued_at=s.issued_at,
            expires_at=s.expires_at,
            last_activity_at=s.last_activity_at,
            is_active=s.is_active,
        )
        for s in rows
    ]


@admin_router.delete("/sessions/{session_id}", response_model=MessageResponse)
def api_revoke_user_session(
    session_id: uuid.UUID,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    sess = db.scalar(select(UserSession).where(UserSession.id == session_id))
    if sess is None:
        raise NotFoundError("Session not found.")
    if sess.user_id != current_user.id:
        assert_user_permission(db, current_user, "user_management", "manage")
    sess.is_active = False
    sess.revoked_at = datetime.now(UTC)
    record_audit_log(
        db,
        actor=current_user,
        action="session_revoked",
        module="authentication",
        entity_type="user_session",
        entity_reference=str(sess.id),
        ip_address=_ip(request),
        details=f"Session {sess.id} revoked by {current_user.email}",
    )
    db.commit()
    return MessageResponse(message="Session terminated.")


@admin_router.post("/sessions/logout-all", response_model=MessageResponse)
def api_logout_all_sessions(
    request: Request,
    user_id: uuid.UUID | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    target_uid = user_id or current_user.id
    if target_uid != current_user.id:
        assert_user_permission(db, current_user, "user_management", "manage")
    rows = list(
        db.scalars(
            select(UserSession).where(
                UserSession.user_id == target_uid, UserSession.is_active.is_(True)
            )
        ).all()
    )
    now_utc = datetime.now(UTC)
    for s in rows:
        s.is_active = False
        s.revoked_at = now_utc
    record_audit_log(
        db,
        actor=current_user,
        action="sessions_revoked_all",
        module="authentication",
        entity_type="user",
        entity_reference=str(target_uid),
        ip_address=_ip(request),
        details=f"Revoked {len(rows)} active session(s)",
    )
    db.commit()
    return MessageResponse(message=f"Revoked {len(rows)} active session(s).")


@admin_router.get("/login-history", response_model=list[LoginHistoryRead])
def api_login_history(
    success: bool | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=300),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[LoginHistoryRead]:
    stmt = select(LoginHistory)
    if current_user.role != UserRole.ADMIN:
        stmt = stmt.where(LoginHistory.user_id == current_user.id)
    if success is not None:
        stmt = stmt.where(LoginHistory.success.is_(success))
    rows = list(db.scalars(stmt.order_by(LoginHistory.occurred_at.desc()).limit(limit)).all())
    return [LoginHistoryRead.model_validate(r, from_attributes=True) for r in rows]


@admin_router.get("/data-retention", response_model=list[DataRetentionPolicyRead])
def api_get_data_retention(
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> list[DataRetentionPolicyRead]:
    assert_user_permission(db, current_user, "organization_settings", "view")
    return list_retention_policies_with_counts(db)


@admin_router.put("/data-retention", response_model=list[DataRetentionPolicyRead])
def api_update_data_retention(
    payload: DataRetentionBulkUpdate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> list[DataRetentionPolicyRead]:
    return update_retention_policies(db, current_user, payload, ip_address=_ip(request))


@admin_router.post("/data-retention/run-cleanup")
def api_run_data_retention_cleanup(
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    return run_retention_cleanup(db, current_user, ip_address=_ip(request))


@admin_router.get("/storage", response_model=StorageSummaryResponse)
def api_get_storage_summary(
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> StorageSummaryResponse:
    assert_user_permission(db, current_user, "organization_settings", "view")
    return get_storage_summary(db)


@admin_router.get("/backups", response_model=list[BackupRecordRead])
def api_list_backups(
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> list[BackupRecordRead]:
    assert_user_permission(db, current_user, "organization_settings", "view")
    rows = list(db.scalars(select(BackupRecord).order_by(BackupRecord.created_at.desc())).all())
    return [BackupRecordRead.model_validate(r) for r in rows]


@admin_router.post("/backups", response_model=BackupRecordRead, status_code=status.HTTP_201_CREATED)
def api_create_backup(
    request: Request,
    payload: BackupCreateRequest | None = None,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> BackupRecordRead:
    return create_database_backup(
        db, current_user, payload.notes if payload else None, ip_address=_ip(request)
    )


@admin_router.post("/backups/{backup_id}/restore", response_model=BackupRecordRead)
def api_restore_backup(
    backup_id: uuid.UUID,
    payload: BackupRestoreRequest,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> BackupRecordRead:
    return restore_backup_record(
        db,
        current_user,
        backup_id,
        confirm_restore=payload.confirm_restore,
        ip_address=_ip(request),
    )


@admin_router.get("/system-health", response_model=SystemHealthResponse)
def api_get_system_health(
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> SystemHealthResponse:
    return get_system_health(db)


@admin_router.get("/system-logs")
def api_get_system_logs(
    limit: int = Query(default=100, ge=1, le=300),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    rows = list(
        db.scalars(select(SecurityEvent).order_by(SecurityEvent.occurred_at.desc()).limit(limit)).all()
    )
    return [
        {
            "id": str(r.id),
            "event_type": r.event_type,
            "severity": r.severity,
            "description": r.description,
            "ip_address": r.ip_address,
            "occurred_at": r.occurred_at.isoformat(),
        }
        for r in rows
    ]


# ==================== AUDIT LOGS (APPEND-ONLY) ====================


@audit_logs_router.get("")
def api_list_audit_logs(
    module: str | None = Query(default=None),
    action: str | None = Query(default=None),
    actor_user_id: uuid.UUID | None = Query(default=None),
    result_filter: AuditResult | None = Query(default=None, alias="result"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    search: str | None = Query(default=None),
    export_csv: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    assert_user_permission(db, current_user, "audit_logs", "view")
    stmt = select(SystemAuditLog)
    if module:
        stmt = stmt.where(SystemAuditLog.module == module)
    if action:
        stmt = stmt.where(SystemAuditLog.action == action)
    if actor_user_id:
        stmt = stmt.where(SystemAuditLog.actor_user_id == actor_user_id)
    if result_filter:
        stmt = stmt.where(SystemAuditLog.result == result_filter)
    if start_date:
        stmt = stmt.where(
            SystemAuditLog.occurred_at >= datetime.combine(start_date, datetime.min.time(), tzinfo=UTC)
        )
    if end_date:
        stmt = stmt.where(
            SystemAuditLog.occurred_at <= datetime.combine(end_date, datetime.max.time(), tzinfo=UTC)
        )
    if search and search.strip():
        pat = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                SystemAuditLog.actor_email.ilike(pat),
                SystemAuditLog.action.ilike(pat),
                SystemAuditLog.module.ilike(pat),
                SystemAuditLog.details.ilike(pat),
                SystemAuditLog.entity_reference.ilike(pat),
            )
        )

    if export_csv:
        assert_user_permission(db, current_user, "audit_logs", "export")
        rows = list(
            db.scalars(stmt.order_by(SystemAuditLog.occurred_at.desc()).limit(2000)).all()
        )
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(
            ["Log ID", "User", "Role", "Action", "Module", "Entity Reference", "Timestamp", "IP Address", "Result", "Details"]
        )
        for r in rows:
            w.writerow(
                [
                    str(r.id),
                    r.actor_email or "system",
                    r.actor_role or "system",
                    r.action,
                    r.module,
                    r.entity_reference or "",
                    r.occurred_at.isoformat(),
                    r.ip_address or "",
                    r.result.value,
                    r.details or "",
                ]
            )
        buf.seek(0)
        return StreamingResponse(
            iter([buf.getvalue()]),
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="workforce360-audit-logs.csv"'},
        )

    total = int(db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
    rows = list(
        db.scalars(
            stmt.order_by(SystemAuditLog.occurred_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return SystemAuditLogPaginatedResponse(
        items=[SystemAuditLogRead.model_validate(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


@audit_logs_router.get("/{log_id}", response_model=SystemAuditLogRead)
def api_get_audit_log_detail(
    log_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> SystemAuditLogRead:
    assert_user_permission(db, current_user, "audit_logs", "view")
    row = db.scalar(select(SystemAuditLog).where(SystemAuditLog.id == log_id))
    if row is None:
        raise NotFoundError("Audit log entry not found.")
    return SystemAuditLogRead.model_validate(row)
