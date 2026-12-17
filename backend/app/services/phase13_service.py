import hashlib
import json
import os
import secrets
import shutil
import uuid
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

from sqlalchemy import func, or_, select, text
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.core.exceptions import (
    AppException,
    AuthenticationError,
    AuthorizationError,
    ConflictError,
    NotFoundError,
)
from app.core.security import hash_password
from app.models.agent_tracking import ApplicationUsageLog, ScreenshotRecord
from app.models.analytics_reporting import DeliveryStatus, GeneratedReport, ReportDelivery
from app.models.attendance import Attendance
from app.models.department import Department
from app.models.employee import Employee
from app.models.employee_device import (
    EmployeeDevice,
    EmployeeDeviceConnectionStatus,
    EmployeeDeviceRegistrationStatus,
)
from app.models.monitoring import ActivityEvent
from app.models.phase12_notifications_alerts import (
    ChannelDeliveryStatus,
    NotificationDelivery,
)
from app.models.phase13_admin_security import (
    AgentRelease,
    AgentReleaseStatus,
    AgentUpdateState,
    AgentUpdateStatus,
    AuditResult,
    BackupRecord,
    BackupStatus,
    DataRetentionPolicy,
    DeviceCredential,
    DeviceRegistrationRequest,
    LoginHistory,
    MonitoringPolicy,
    MonitoringPolicyStatus,
    MonitoringPolicyVersion,
    OrganizationSetting,
    Permission,
    RegistrationApprovalStatus,
    Role,
    RolePermission,
    SecurityEvent,
    SystemAuditLog,
    UserSession,
)
from app.models.screenshot_management import ScreenshotUploadStatus
from app.models.task_management import AppNotification
from app.models.user import User, UserRole
from app.models.work_session import WorkSession
from app.schemas.phase13_admin_security import (
    AdminDeviceRead,
    AdminUserCreate,
    AdminUserRead,
    AdminUserUpdate,
    AgentReleaseCreate,
    AgentReleaseRead,
    AgentReleaseUpdate,
    AgentUpdateStatusRead,
    AgentVersionsOverviewResponse,
    BackupRecordRead,
    DataRetentionBulkUpdate,
    DataRetentionPolicyRead,
    DeviceCredentialRead,
    DeviceRegisterRequest13,
    DeviceRegisterResponse13,
    DeviceRegistrationRequestRead,
    DeviceSecurityHistoryResponse,
    MonitoringPolicyResponse,
    MonitoringPolicyUpdate,
    MonitoringPolicyVersionRead,
    OrganizationSettingRead,
    OrganizationSettingUpdate,
    PermissionMatrixResponse,
    PermissionRead,
    RoleCreate,
    RoleRead,
    RoleUpdate,
    StorageSummaryResponse,
    SystemAdminOverviewResponse,
    SystemHealthResponse,
    UserSessionRead,
)
from app.services.monitoring_service import ws_manager
from app.services.phase12_ws import ws_notification_manager
from app.services.screenshot_service import get_screenshot_storage_root

PERMISSION_MODULES = [
    "dashboard_access",
    "employee_management",
    "device_management",
    "screenshot_viewing",
    "attendance_management",
    "leave_management",
    "task_management",
    "project_management",
    "productivity_analytics",
    "report_generation",
    "report_downloads",
    "alert_management",
    "monitoring_policies",
    "organization_settings",
    "user_management",
    "audit_logs",
]
PERMISSION_ACTIONS = ["view", "create", "edit", "delete", "approve", "export", "manage"]

ALLOWED_INSTALLER_EXTENSIONS = {".exe", ".msi", ".msix", ".zip"}
MAX_INSTALLER_BYTES = 150 * 1024 * 1024  # 150 MB


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def _storage_root() -> Path:
    root = Path(os.getenv("WORKFORCE360_STORAGE_DIR", "./storage")).resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def _agent_releases_dir() -> Path:
    d = _storage_root() / "agent_releases"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _backups_dir() -> Path:
    d = _storage_root() / "backups"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def record_audit_log(
    db: Session,
    *,
    actor: User | None = None,
    action: str,
    module: str,
    entity_type: str | None = None,
    entity_reference: str | None = None,
    ip_address: str | None = None,
    result: AuditResult = AuditResult.SUCCESS,
    details: str | None = None,
    metadata_json: dict[str, Any] | None = None,
    commit: bool = False,
) -> SystemAuditLog:
    row = SystemAuditLog(
        actor_user_id=actor.id if actor else None,
        actor_email=actor.email if actor else "system@workforce360",
        actor_role=(
            "super_admin"
            if actor and actor.is_super_admin
            else (actor.role.value if actor else "system")
        ),
        action=action[:80],
        module=module[:64],
        entity_type=entity_type,
        entity_reference=str(entity_reference)[:128] if entity_reference else None,
        ip_address=ip_address,
        result=result,
        details=details,
        metadata_json=metadata_json,
        occurred_at=datetime.now(UTC),
    )
    db.add(row)
    if commit:
        db.commit()
        db.refresh(row)
    return row


def record_security_event(
    db: Session,
    *,
    event_type: str,
    severity: str = "warning",
    user_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    employee_device_id: uuid.UUID | None = None,
    ip_address: str | None = None,
    description: str,
    metadata_json: dict[str, Any] | None = None,
    commit: bool = False,
) -> SecurityEvent:
    ev = SecurityEvent(
        event_type=event_type[:64],
        severity=severity,
        user_id=user_id,
        employee_id=employee_id,
        employee_device_id=employee_device_id,
        ip_address=ip_address,
        description=description,
        metadata_json=metadata_json,
        occurred_at=datetime.now(UTC),
    )
    db.add(ev)
    if commit:
        db.commit()
        db.refresh(ev)
    return ev


# ==================== ROLES & PERMISSIONS MATRIX ====================


def ensure_roles_and_permissions(db: Session) -> tuple[list[Role], list[Permission]]:
    existing_perms = {p.code: p for p in db.scalars(select(Permission)).all()}
    added = False
    for mod in PERMISSION_MODULES:
        for act in PERMISSION_ACTIONS:
            code = f"{mod}.{act}"
            if code not in existing_perms:
                p = Permission(
                    code=code,
                    module=mod,
                    action=act,
                    description=f"{act.title()} access for {mod.replace('_', ' ')}",
                )
                db.add(p)
                existing_perms[code] = p
                added = True
    if added:
        db.flush()

    default_roles = [
        ("super_admin", "Super Admin", "admin", True, True, "Full unrestricted system authority."),
        ("admin", "Admin", "admin", True, False, "Organization administration across all modules."),
        ("hr", "HR", "manager", True, False, "Employees, attendance, leaves, reports & directory."),
        ("manager", "Manager", "manager", True, False, "Team attendance, tasks, alerts, and reports."),
        ("employee", "Employee", "employee", True, False, "Self-service attendance, leaves, and tasks."),
    ]
    roles_by_code = {r.code: r for r in db.scalars(select(Role)).all()}
    created_roles: list[Role] = []
    for code, name, base, is_sys, is_super, desc in default_roles:
        if code not in roles_by_code:
            r = Role(
                code=code,
                name=name,
                base_role=base,
                is_system_role=is_sys,
                is_super_admin=is_super,
                description=desc,
            )
            db.add(r)
            roles_by_code[code] = r
            created_roles.append(r)
    if created_roles:
        db.flush()

    # Seed default RolePermission grants only for newly created default roles
    if created_roles:
        hr_mods = {
            "dashboard_access",
            "employee_management",
            "attendance_management",
            "leave_management",
            "productivity_analytics",
            "report_generation",
            "report_downloads",
            "alert_management",
        }
        mgr_mods = {
            "dashboard_access",
            "attendance_management",
            "leave_management",
            "task_management",
            "project_management",
            "productivity_analytics",
            "report_generation",
            "alert_management",
            "screenshot_viewing",
        }
        emp_allowed = {
            "dashboard_access.view",
            "attendance_management.view",
            "leave_management.view",
            "leave_management.create",
            "task_management.view",
            "task_management.edit",
        }
        for r in created_roles:
            for p_code, perm in existing_perms.items():
                if r.code in ("super_admin", "admin"):
                    allowed = True
                elif r.code == "hr":
                    allowed = perm.module in hr_mods and perm.action in {
                        "view", "create", "edit", "approve", "export"
                    }
                elif r.code == "manager":
                    allowed = perm.module in mgr_mods and perm.action in {
                        "view", "create", "edit", "approve"
                    }
                else:
                    allowed = p_code in emp_allowed
                if allowed:
                    db.add(RolePermission(role_id=r.id, permission_id=perm.id, is_allowed=True))
    if added or created_roles:
        db.commit()

    roles = list(
        db.scalars(
            select(Role)
            .options(selectinload(Role.role_permissions).selectinload(RolePermission.permission))
            .order_by(Role.is_super_admin.desc(), Role.name.asc())
        ).all()
    )
    perms = list(
        db.scalars(select(Permission).order_by(Permission.module.asc(), Permission.action.asc())).all()
    )
    return roles, perms


def user_has_permission(db: Session, user: User, module: str, action: str) -> bool:
    if not user.is_active:
        return False
    if user.is_super_admin:
        return True
    from app.db.session import is_init_done, mark_init_done

    if not is_init_done("roles_ensured"):
        ensure_roles_and_permissions(db)
        mark_init_done("roles_ensured")
    role_obj: Role | None = None
    if user.role_id is not None:
        role_obj = db.scalar(
            select(Role)
            .where(Role.id == user.role_id)
            .options(selectinload(Role.role_permissions).selectinload(RolePermission.permission))
        )
    if role_obj is None:
        role_obj = db.scalar(
            select(Role)
            .where(Role.code == user.role.value)
            .options(selectinload(Role.role_permissions).selectinload(RolePermission.permission))
        )
    if role_obj is None:
        return user.role == UserRole.ADMIN
    if role_obj.is_super_admin:
        return True
    target_code = f"{module}.{action}"
    return any(
        rp.is_allowed and rp.permission and rp.permission.code == target_code
        for rp in role_obj.role_permissions
    )


def assert_user_permission(db: Session, user: User, module: str, action: str) -> None:
    if not user_has_permission(db, user, module, action):
        record_audit_log(
            db,
            actor=user,
            action="permission_denied",
            module=module,
            result=AuditResult.DENIED,
            details=f"Missing permission '{module}.{action}'",
            commit=True,
        )
        raise AuthorizationError(
            message=f"Permission denied: requires '{module}.{action}'.",
            details={"module": module, "action": action},
        )


def _count_active_super_admins(db: Session, exclude_user_id: uuid.UUID | None = None) -> int:
    stmt = select(func.count()).select_from(User).where(
        User.is_active.is_(True),
        or_(User.is_super_admin.is_(True), User.role == UserRole.ADMIN),
    )
    if exclude_user_id is not None:
        stmt = stmt.where(User.id != exclude_user_id)
    return int(db.scalar(stmt) or 0)


# ==================== SETTINGS & POLICIES ====================


def ensure_org_settings(db: Session) -> OrganizationSetting:
    row = db.scalar(select(OrganizationSetting))
    if row is None:
        row = OrganizationSetting(
            organization_name="Workforce360 Enterprise",
            timezone="UTC",
            date_format="YYYY-MM-DD",
            time_format="24h",
            week_start_day="mon",
            default_working_days_json=["mon", "tue", "wed", "thu", "fri"],
            default_daily_hours=8.0,
            default_shift_name="General Shift",
            default_break_minutes=45,
            default_idle_threshold_seconds=300,
        )
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def update_org_settings(
    db: Session, actor: User, payload: OrganizationSettingUpdate, ip_address: str | None = None
) -> OrganizationSettingRead:
    assert_user_permission(db, actor, "organization_settings", "edit")
    row = ensure_org_settings(db)
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(row, k, v)
    record_audit_log(
        db,
        actor=actor,
        action="organization_settings_updated",
        module="organization_settings",
        entity_type="organization_setting",
        entity_reference=str(row.id),
        ip_address=ip_address,
        details=f"Updated organization fields: {', '.join(sorted(data.keys()))}",
        commit=False,
    )
    db.commit()
    db.refresh(row)
    return OrganizationSettingRead.model_validate(row)


def ensure_monitoring_policy(db: Session) -> MonitoringPolicy:
    pol = db.scalar(
        select(MonitoringPolicy).options(selectinload(MonitoringPolicy.versions))
    )
    if pol is None:
        pol = MonitoringPolicy(name="Default Enterprise WFH Policy", current_version=1, is_active=True)
        db.add(pol)
        db.flush()
        ver = MonitoringPolicyVersion(
            policy_id=pol.id,
            version_number=1,
            status=MonitoringPolicyStatus.PUBLISHED,
            effective_date=datetime.now(UTC).date(),
            session_handling_mode="manual",
            session_timeout_minutes=720,
            missed_logout_handling="pending_verification",
            idle_threshold_seconds=300,
            app_tracking_enabled=True,
            domain_tracking_enabled=True,
            permitted_break_minutes=60,
            break_categories_json=["lunch", "tea", "personal", "other"],
            break_alert_threshold_minutes=60,
            screenshot_enabled=True,
            screenshot_interval_seconds=600,
            screenshot_retention_days=30,
            visible_tray_indicator_required=True,
            allow_private_session_exclusion=True,
            covert_monitoring_blocked=True,
            keylogging_blocked=True,
            webcam_mic_blocked=True,
            change_notes="Initial transparent monitoring baseline policy.",
            published_at=datetime.now(UTC),
        )
        db.add(ver)
        db.commit()
        pol = db.scalar(
            select(MonitoringPolicy)
            .where(MonitoringPolicy.id == pol.id)
            .options(selectinload(MonitoringPolicy.versions))
        )
    return pol  # type: ignore[return-value]


def get_monitoring_policy_response(db: Session) -> MonitoringPolicyResponse:
    pol = ensure_monitoring_policy(db)
    versions = sorted(pol.versions, key=lambda v: v.version_number, reverse=True)
    active = next((v for v in versions if v.status == MonitoringPolicyStatus.PUBLISHED), versions[0])
    return MonitoringPolicyResponse(
        policy_id=pol.id,
        name=pol.name,
        current_version=pol.current_version,
        active_version=MonitoringPolicyVersionRead.model_validate(active),
        history=[MonitoringPolicyVersionRead.model_validate(v) for v in versions],
    )


def publish_new_monitoring_policy_version(
    db: Session,
    actor: User,
    payload: MonitoringPolicyUpdate,
    *,
    publish_now: bool = True,
    ip_address: str | None = None,
) -> MonitoringPolicyResponse:
    assert_user_permission(db, actor, "monitoring_policies", "manage")
    pol = ensure_monitoring_policy(db)
    versions = sorted(pol.versions, key=lambda v: v.version_number, reverse=True)
    latest = versions[0]
    next_ver_num = pol.current_version + 1
    now_utc = datetime.now(UTC)

    if publish_now:
        for v in pol.versions:
            if v.status == MonitoringPolicyStatus.PUBLISHED:
                v.status = MonitoringPolicyStatus.ARCHIVED

    ver = MonitoringPolicyVersion(
        policy_id=pol.id,
        version_number=next_ver_num,
        status=MonitoringPolicyStatus.PUBLISHED if publish_now else MonitoringPolicyStatus.DRAFT,
        effective_date=payload.effective_date or now_utc.date(),
        session_handling_mode=payload.session_handling_mode or latest.session_handling_mode,
        session_timeout_minutes=payload.session_timeout_minutes or latest.session_timeout_minutes,
        missed_logout_handling=payload.missed_logout_handling or latest.missed_logout_handling,
        idle_threshold_seconds=payload.idle_threshold_seconds or latest.idle_threshold_seconds,
        app_tracking_enabled=(
            payload.app_tracking_enabled
            if payload.app_tracking_enabled is not None
            else latest.app_tracking_enabled
        ),
        domain_tracking_enabled=(
            payload.domain_tracking_enabled
            if payload.domain_tracking_enabled is not None
            else latest.domain_tracking_enabled
        ),
        permitted_break_minutes=(
            payload.permitted_break_minutes
            if payload.permitted_break_minutes is not None
            else latest.permitted_break_minutes
        ),
        break_categories_json=payload.break_categories_json or latest.break_categories_json,
        break_alert_threshold_minutes=(
            payload.break_alert_threshold_minutes
            if payload.break_alert_threshold_minutes is not None
            else latest.break_alert_threshold_minutes
        ),
        screenshot_enabled=(
            payload.screenshot_enabled
            if payload.screenshot_enabled is not None
            else latest.screenshot_enabled
        ),
        screenshot_interval_seconds=(
            payload.screenshot_interval_seconds
            if payload.screenshot_interval_seconds is not None
            else latest.screenshot_interval_seconds
        ),
        screenshot_retention_days=(
            payload.screenshot_retention_days
            if payload.screenshot_retention_days is not None
            else latest.screenshot_retention_days
        ),
        allow_private_session_exclusion=(
            payload.allow_private_session_exclusion
            if payload.allow_private_session_exclusion is not None
            else latest.allow_private_session_exclusion
        ),
        # Non-negotiable transparency & ethical guardrails
        visible_tray_indicator_required=True,
        covert_monitoring_blocked=True,
        keylogging_blocked=True,
        webcam_mic_blocked=True,
        change_notes=payload.change_notes or f"Policy v{next_ver_num} saved.",
        published_by_user_id=actor.id if publish_now else None,
        published_at=now_utc if publish_now else None,
    )
    db.add(ver)
    pol.current_version = next_ver_num
    record_audit_log(
        db,
        actor=actor,
        action="monitoring_policy_published" if publish_now else "monitoring_policy_drafted",
        module="monitoring_policies",
        entity_type="monitoring_policy",
        entity_reference=f"v{next_ver_num}",
        ip_address=ip_address,
        details=ver.change_notes,
        commit=False,
    )
    db.commit()
    return get_monitoring_policy_response(db)


# ==================== DEVICES & CREDENTIALS ====================


def _to_admin_device_read(db: Session, dev: EmployeeDevice) -> AdminDeviceRead:
    emp = dev.employee or db.scalar(
        select(Employee).where(Employee.id == dev.employee_id).options(selectinload(Employee.department))
    )
    dept_name = emp.department.name if emp and emp.department else "Unassigned"
    active_cred = db.scalar(
        select(DeviceCredential).where(
            DeviceCredential.employee_device_id == dev.id,
            DeviceCredential.is_active.is_(True),
        )
    )
    upd = db.scalar(
        select(AgentUpdateStatus).where(AgentUpdateStatus.employee_device_id == dev.id)
    )
    update_req = bool(dev.update_required or (upd and upd.state == AgentUpdateState.UPDATE_AVAILABLE))
    if dev.registration_status == EmployeeDeviceRegistrationStatus.REVOKED:
        eff_status = "revoked"
    elif dev.registration_status == EmployeeDeviceRegistrationStatus.DISABLED:
        eff_status = "disabled"
    elif dev.registration_status == EmployeeDeviceRegistrationStatus.PENDING:
        eff_status = "pending_approval"
    elif dev.registration_status == EmployeeDeviceRegistrationStatus.REJECTED:
        eff_status = "rejected"
    elif update_req:
        eff_status = "update_required"
    elif dev.connection_status in {
        EmployeeDeviceConnectionStatus.CONNECTED,
        EmployeeDeviceConnectionStatus.IDLE,
    }:
        eff_status = "active"
    else:
        eff_status = "offline"

    return AdminDeviceRead(
        id=dev.id,
        employee_id=dev.employee_id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip() if emp else "Unknown",
        employee_code=emp.employee_code if emp else "—",
        department_id=emp.department_id if emp else None,
        department_name=dept_name,
        device_name=dev.device_name,
        device_identifier=dev.device_identifier,
        os_name=dev.os_name,
        os_version=dev.os_version,
        agent_version=dev.agent_version,
        registration_date=dev.registered_at or dev.created_at,
        last_active_at=dev.last_seen_at,
        last_sync_at=dev.last_sync_at or dev.last_seen_at,
        connection_status=dev.connection_status,
        approval_status=dev.registration_status,
        effective_status=eff_status,
        update_required=update_req,
        has_active_credential=active_cred is not None,
        credential_prefix=active_cred.token_prefix if active_cred else None,
        approved_at=dev.approved_at,
        rejected_reason=dev.rejected_reason,
    )


def _to_reg_req_read(db: Session, req: DeviceRegistrationRequest) -> DeviceRegistrationRequestRead:
    emp = req.employee or db.scalar(
        select(Employee).where(Employee.id == req.employee_id).options(selectinload(Employee.department))
    )
    return DeviceRegistrationRequestRead(
        id=req.id,
        employee_id=req.employee_id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip() if emp else "Unknown",
        employee_code=emp.employee_code if emp else "—",
        department_name=emp.department.name if emp and emp.department else "Unassigned",
        employee_device_id=req.employee_device_id,
        device_name=req.device_name,
        device_identifier=req.device_identifier,
        os_name=req.os_name,
        os_version=req.os_version,
        agent_version=req.agent_version,
        status=req.status,
        is_duplicate_detected=req.is_duplicate_detected,
        requested_at=req.requested_at,
        reviewed_at=req.reviewed_at,
        review_notes=req.review_notes,
        ip_address=req.ip_address,
    )


def _issue_device_credential(db: Session, dev: EmployeeDevice) -> str:
    # Deactivate older credentials for this device before issuing a new one
    old_creds = list(
        db.scalars(
            select(DeviceCredential).where(
                DeviceCredential.employee_device_id == dev.id,
                DeviceCredential.is_active.is_(True),
            )
        ).all()
    )
    now_utc = datetime.now(UTC)
    for c in old_creds:
        c.is_active = False
        c.revoked_at = now_utc
        c.revoke_reason = "Rotated on approval/activation"

    raw_token = f"wf360_dev_{secrets.token_urlsafe(32)}"
    cred = DeviceCredential(
        employee_device_id=dev.id,
        employee_id=dev.employee_id,
        token_prefix=raw_token[:14],
        token_hash=_hash_token(raw_token),
        is_active=True,
        issued_at=now_utc,
        expires_at=now_utc + timedelta(days=365),
    )
    db.add(cred)
    return raw_token


def validate_device_credential(
    db: Session, raw_credential: str | None, device: EmployeeDevice
) -> bool:
    """Validate optional/enforced revocable device credential without trusting hardware identifier alone."""
    if not raw_credential:
        return True
    hashed = _hash_token(raw_credential.strip())
    cred = db.scalar(
        select(DeviceCredential).where(
            DeviceCredential.employee_device_id == device.id,
            DeviceCredential.token_hash == hashed,
        )
    )
    now_utc = datetime.now(UTC)
    exp = _ensure_utc(cred.expires_at) if cred else None
    if cred is None or not cred.is_active or (exp is not None and exp < now_utc):
        record_security_event(
            db,
            event_type="device_auth_failed",
            severity="critical",
            employee_id=device.employee_id,
            employee_device_id=device.id,
            description=f"Invalid or revoked device credential presented for device '{device.device_name}'.",
            commit=True,
        )
        raise AuthenticationError(
            "Invalid or revoked device credential.", code="INVALID_DEVICE_CREDENTIAL"
        )
    cred.last_used_at = now_utc
    return True


def register_windows_device(
    db: Session,
    actor: User,
    payload: DeviceRegisterRequest13,
    *,
    ip_address: str | None = None,
) -> DeviceRegisterResponse13:
    os_lower = payload.os_name.strip().lower()
    if "mac" in os_lower or "darwin" in os_lower or "linux" in os_lower:
        raise AppException(
            "Only Windows desktop agents are supported in the current release scope.",
            code="PLATFORM_NOT_SUPPORTED",
            status_code=422,
        )

    if payload.employee_id and actor.role in (UserRole.ADMIN, UserRole.MANAGER):
        employee = db.scalar(select(Employee).where(Employee.id == payload.employee_id))
    else:
        employee = db.scalar(
            select(Employee).where(
                or_(
                    Employee.user_id == actor.id,
                    func.lower(Employee.login_email) == actor.email.lower(),
                )
            )
        )
    if employee is None:
        raise NotFoundError("Employee profile not found for device registration.")

    settings = ensure_org_settings(db)
    now_utc = datetime.now(UTC)
    identifier = payload.device_identifier.strip()
    existing = db.scalar(
        select(EmployeeDevice).where(EmployeeDevice.device_identifier == identifier)
    )
    is_dup = existing is not None
    if existing is not None:
        if existing.employee_id != employee.id:
            record_security_event(
                db,
                event_type="duplicate_device_registration_conflict",
                severity="critical",
                user_id=actor.id,
                employee_id=employee.id,
                employee_device_id=existing.id,
                ip_address=ip_address,
                description=f"Duplicate identifier '{identifier}' attempted by {employee.employee_code}.",
                commit=True,
            )
            raise ConflictError(
                "Device identifier is already bound to another employee.",
                code="DUPLICATE_DEVICE_IDENTIFIER",
            )
        if existing.registration_status == EmployeeDeviceRegistrationStatus.REVOKED:
            record_security_event(
                db,
                event_type="revoked_device_registration_attempt",
                severity="critical",
                user_id=actor.id,
                employee_id=employee.id,
                employee_device_id=existing.id,
                ip_address=ip_address,
                description=f"Revoked device '{existing.device_name}' attempted re-registration.",
                commit=True,
            )
            raise AuthorizationError("Device access has been revoked by an administrator.")
        dev = existing
        dev.device_name = payload.device_name.strip()
        dev.os_name = payload.os_name.strip()
        dev.os_version = payload.os_version.strip() if payload.os_version else None
        dev.agent_version = payload.agent_version.strip()
        dev.last_seen_at = now_utc
    else:
        initial_status = (
            EmployeeDeviceRegistrationStatus.PENDING
            if settings.require_device_approval
            else EmployeeDeviceRegistrationStatus.ACTIVE
        )
        dev = EmployeeDevice(
            employee_id=employee.id,
            device_name=payload.device_name.strip(),
            device_identifier=identifier,
            os_name=payload.os_name.strip(),
            os_version=payload.os_version.strip() if payload.os_version else None,
            agent_version=payload.agent_version.strip(),
            last_seen_at=now_utc,
            registered_at=now_utc,
            connection_status=(
                EmployeeDeviceConnectionStatus.CONNECTED
                if initial_status == EmployeeDeviceRegistrationStatus.ACTIVE
                else EmployeeDeviceConnectionStatus.OFFLINE
            ),
            registration_status=initial_status,
            is_demo=False,
        )
        db.add(dev)
        db.flush()

    req_status = (
        RegistrationApprovalStatus.PENDING
        if dev.registration_status == EmployeeDeviceRegistrationStatus.PENDING
        else RegistrationApprovalStatus.APPROVED
    )
    reg_req = DeviceRegistrationRequest(
        employee_id=employee.id,
        employee_device_id=dev.id,
        device_name=dev.device_name,
        device_identifier=dev.device_identifier,
        os_name=dev.os_name,
        os_version=dev.os_version,
        agent_version=dev.agent_version,
        status=req_status,
        is_duplicate_detected=is_dup,
        requested_at=now_utc,
        reviewed_at=now_utc if req_status == RegistrationApprovalStatus.APPROVED else None,
        review_notes="Auto-approved per organization setting." if req_status == RegistrationApprovalStatus.APPROVED else None,
        ip_address=ip_address,
    )
    db.add(reg_req)

    # Track AgentUpdateStatus
    latest_pub = db.scalar(
        select(AgentRelease)
        .where(AgentRelease.status == AgentReleaseStatus.PUBLISHED)
        .order_by(AgentRelease.published_at.desc())
    )
    needs_update = bool(latest_pub and latest_pub.version != dev.agent_version)
    dev.update_required = needs_update
    upd = db.scalar(
        select(AgentUpdateStatus).where(AgentUpdateStatus.employee_device_id == dev.id)
    )
    if upd is None:
        upd = AgentUpdateStatus(
            employee_device_id=dev.id,
            release_id=latest_pub.id if latest_pub else None,
            installed_version=dev.agent_version,
            target_version=latest_pub.version if latest_pub else dev.agent_version,
            state=AgentUpdateState.UPDATE_AVAILABLE if needs_update else AgentUpdateState.UP_TO_DATE,
            last_checked_at=now_utc,
        )
        db.add(upd)
    else:
        upd.installed_version = dev.agent_version
        upd.target_version = latest_pub.version if latest_pub else dev.agent_version
        upd.state = AgentUpdateState.UPDATE_AVAILABLE if needs_update else AgentUpdateState.UP_TO_DATE
        upd.last_checked_at = now_utc

    issued_token: str | None = None
    if dev.registration_status == EmployeeDeviceRegistrationStatus.ACTIVE:
        issued_token = _issue_device_credential(db, dev)
        dev.approved_at = dev.approved_at or now_utc

    record_audit_log(
        db,
        actor=actor,
        action="device_registered",
        module="device_management",
        entity_type="employee_device",
        entity_reference=str(dev.id),
        ip_address=ip_address,
        details=f"Registered '{dev.device_name}' ({dev.os_name}) status={dev.registration_status.value}, duplicate={is_dup}",
        commit=False,
    )
    db.commit()
    db.refresh(dev)
    db.refresh(reg_req)
    return DeviceRegisterResponse13(
        device=_to_admin_device_read(db, dev),
        registration_request=_to_reg_req_read(db, reg_req),
        device_credential_token=issued_token,
        approval_required=(dev.registration_status == EmployeeDeviceRegistrationStatus.PENDING),
    )


def decide_device_status(
    db: Session,
    actor: User,
    device_id: uuid.UUID,
    action: str,
    notes: str | None = None,
    ip_address: str | None = None,
) -> tuple[AdminDeviceRead, str | None]:
    assert_user_permission(
        db,
        actor,
        "device_management",
        "approve" if action in ("approve", "reject") else "manage",
    )
    dev = db.scalar(select(EmployeeDevice).where(EmployeeDevice.id == device_id))
    if dev is None:
        raise NotFoundError("Device not found.")
    now_utc = datetime.now(UTC)
    new_cred: str | None = None

    pending_reqs = list(
        db.scalars(
            select(DeviceRegistrationRequest).where(
                DeviceRegistrationRequest.employee_device_id == dev.id,
                DeviceRegistrationRequest.status == RegistrationApprovalStatus.PENDING,
            )
        ).all()
    )

    if action == "approve":
        dev.registration_status = EmployeeDeviceRegistrationStatus.ACTIVE
        dev.approved_by_user_id = actor.id
        dev.approved_at = now_utc
        dev.rejected_reason = None
        new_cred = _issue_device_credential(db, dev)
        for req in pending_reqs:
            req.status = RegistrationApprovalStatus.APPROVED
            req.reviewed_by_user_id = actor.id
            req.reviewed_at = now_utc
            req.review_notes = notes or "Approved by administrator."
        ev_type = "device_approved"
        sev = "info"
    elif action == "reject":
        dev.registration_status = EmployeeDeviceRegistrationStatus.REJECTED
        dev.connection_status = EmployeeDeviceConnectionStatus.OFFLINE
        dev.rejected_reason = notes or "Rejected by administrator."
        for req in pending_reqs:
            req.status = RegistrationApprovalStatus.REJECTED
            req.reviewed_by_user_id = actor.id
            req.reviewed_at = now_utc
            req.review_notes = dev.rejected_reason
        for c in db.scalars(
            select(DeviceCredential).where(
                DeviceCredential.employee_device_id == dev.id,
                DeviceCredential.is_active.is_(True),
            )
        ).all():
            c.is_active = False
            c.revoked_at = now_utc
            c.revoked_by_user_id = actor.id
            c.revoke_reason = dev.rejected_reason
        ev_type = "device_rejected"
        sev = "warning"
    elif action == "disable":
        dev.registration_status = EmployeeDeviceRegistrationStatus.DISABLED
        dev.connection_status = EmployeeDeviceConnectionStatus.OFFLINE
        for c in db.scalars(
            select(DeviceCredential).where(
                DeviceCredential.employee_device_id == dev.id,
                DeviceCredential.is_active.is_(True),
            )
        ).all():
            c.is_active = False
            c.revoked_at = now_utc
            c.revoked_by_user_id = actor.id
            c.revoke_reason = notes or "Device temporarily disabled."
        ev_type = "device_disabled"
        sev = "warning"
    elif action == "activate":
        if dev.registration_status == EmployeeDeviceRegistrationStatus.REVOKED:
            raise AppException(
                "Revoked devices require explicit re-approval rather than simple activation.",
                code="DEVICE_REVOKED",
                status_code=400,
            )
        dev.registration_status = EmployeeDeviceRegistrationStatus.ACTIVE
        dev.approved_by_user_id = actor.id
        dev.approved_at = dev.approved_at or now_utc
        new_cred = _issue_device_credential(db, dev)
        ev_type = "device_activated"
        sev = "info"
    elif action == "revoke":
        dev.registration_status = EmployeeDeviceRegistrationStatus.REVOKED
        dev.connection_status = EmployeeDeviceConnectionStatus.OFFLINE
        for c in db.scalars(
            select(DeviceCredential).where(
                DeviceCredential.employee_device_id == dev.id,
                DeviceCredential.is_active.is_(True),
            )
        ).all():
            c.is_active = False
            c.revoked_at = now_utc
            c.revoked_by_user_id = actor.id
            c.revoke_reason = notes or "Revoked by administrator."
        ev_type = "device_revoked"
        sev = "critical"
    else:
        raise AppException("Unsupported device action.", status_code=400)

    record_security_event(
        db,
        event_type=ev_type,
        severity=sev,
        user_id=actor.id,
        employee_id=dev.employee_id,
        employee_device_id=dev.id,
        ip_address=ip_address,
        description=f"Device '{dev.device_name}' ({dev.device_identifier}) action={action}. {notes or ''}".strip(),
        commit=False,
    )
    record_audit_log(
        db,
        actor=actor,
        action=ev_type,
        module="device_management",
        entity_type="employee_device",
        entity_reference=str(dev.id),
        ip_address=ip_address,
        details=notes or f"Device {action}",
        commit=False,
    )
    db.commit()
    db.refresh(dev)
    return _to_admin_device_read(db, dev), new_cred


def get_device_security_history(
    db: Session, device_id: uuid.UUID
) -> DeviceSecurityHistoryResponse:
    dev = db.scalar(select(EmployeeDevice).where(EmployeeDevice.id == device_id))
    if dev is None:
        raise NotFoundError("Device not found.")
    creds = list(
        db.scalars(
            select(DeviceCredential)
            .where(DeviceCredential.employee_device_id == dev.id)
            .order_by(DeviceCredential.issued_at.desc())
        ).all()
    )
    reqs = list(
        db.scalars(
            select(DeviceRegistrationRequest)
            .where(DeviceRegistrationRequest.employee_device_id == dev.id)
            .order_by(DeviceRegistrationRequest.requested_at.desc())
        ).all()
    )
    sec_events = list(
        db.scalars(
            select(SecurityEvent)
            .where(SecurityEvent.employee_device_id == dev.id)
            .order_by(SecurityEvent.occurred_at.desc())
            .limit(40)
        ).all()
    )
    acts = list(
        db.scalars(
            select(ActivityEvent)
            .where(ActivityEvent.employee_device_id == dev.id)
            .order_by(ActivityEvent.occurred_at.desc())
            .limit(30)
        ).all()
    )
    return DeviceSecurityHistoryResponse(
        device=_to_admin_device_read(db, dev),
        credentials=[
            DeviceCredentialRead(
                id=c.id,
                token_prefix=c.token_prefix,
                is_active=c.is_active,
                issued_at=c.issued_at,
                expires_at=c.expires_at,
                last_used_at=c.last_used_at,
                revoked_at=c.revoked_at,
                revoke_reason=c.revoke_reason,
            )
            for c in creds
        ],
        registration_history=[_to_reg_req_read(db, r) for r in reqs],
        security_events=[
            {
                "id": str(e.id),
                "event_type": e.event_type,
                "severity": e.severity,
                "description": e.description,
                "occurred_at": e.occurred_at.isoformat(),
            }
            for e in sec_events
        ],
        recent_syncs=[
            {
                "id": str(a.id),
                "event_type": a.event_type.value,
                "application_name": a.application_name,
                "occurred_at": a.occurred_at.isoformat(),
            }
            for a in acts
        ],
    )


# ==================== WINDOWS AGENT RELEASES ====================


def _to_agent_release_read(db: Session, rel: AgentRelease) -> AgentReleaseRead:
    cnt = int(
        db.scalar(
            select(func.count())
            .select_from(EmployeeDevice)
            .where(EmployeeDevice.agent_version == rel.version)
        )
        or 0
    )
    return AgentReleaseRead(
        id=rel.id,
        version=rel.version,
        platform=rel.platform,
        min_os_version=rel.min_os_version,
        status=rel.status,
        is_stable=rel.is_stable,
        allow_auto_update=rel.allow_auto_update,
        release_notes=rel.release_notes,
        installer_filename=rel.installer_filename,
        installer_size_bytes=rel.installer_size_bytes,
        sha256_checksum=rel.sha256_checksum,
        published_at=rel.published_at,
        created_at=rel.created_at,
        installed_count=cnt,
    )


def create_agent_release(
    db: Session, actor: User, payload: AgentReleaseCreate, ip_address: str | None = None
) -> AgentReleaseRead:
    assert_user_permission(db, actor, "device_management", "manage")
    if payload.platform.strip().lower() != "windows":
        raise AppException(
            "Initial desktop release scope is Windows only (macOS not supported).",
            code="WINDOWS_ONLY_SCOPE",
            status_code=422,
        )
    ver = payload.version.strip()
    if db.scalar(select(AgentRelease.id).where(AgentRelease.version == ver)) is not None:
        raise ConflictError(f"Agent version {ver} already exists.", code="DUPLICATE_VERSION")
    now_utc = datetime.now(UTC)
    rel = AgentRelease(
        version=ver,
        platform="windows",
        min_os_version=payload.min_os_version,
        status=payload.status,
        is_stable=payload.is_stable,
        allow_auto_update=payload.allow_auto_update,
        release_notes=payload.release_notes,
        published_by_user_id=actor.id if payload.status == AgentReleaseStatus.PUBLISHED else None,
        published_at=now_utc if payload.status == AgentReleaseStatus.PUBLISHED else None,
    )
    db.add(rel)
    record_audit_log(
        db,
        actor=actor,
        action="agent_release_created",
        module="agent_management",
        entity_type="agent_release",
        entity_reference=ver,
        ip_address=ip_address,
        details=f"Created Windows release {ver} status={payload.status.value}",
        commit=False,
    )
    db.commit()
    db.refresh(rel)
    return _to_agent_release_read(db, rel)


def update_agent_release(
    db: Session,
    actor: User,
    release_id: uuid.UUID,
    payload: AgentReleaseUpdate,
    ip_address: str | None = None,
) -> AgentReleaseRead:
    assert_user_permission(db, actor, "device_management", "manage")
    rel = db.scalar(select(AgentRelease).where(AgentRelease.id == release_id))
    if rel is None:
        raise NotFoundError("Agent release not found.")
    now_utc = datetime.now(UTC)
    if payload.status is not None:
        rel.status = payload.status
        if payload.status == AgentReleaseStatus.PUBLISHED and rel.published_at is None:
            rel.published_at = now_utc
            rel.published_by_user_id = actor.id
    if payload.is_stable is not None:
        if payload.is_stable:
            for other in db.scalars(select(AgentRelease).where(AgentRelease.id != rel.id)).all():
                other.is_stable = False
        rel.is_stable = payload.is_stable
    if payload.allow_auto_update is not None:
        rel.allow_auto_update = payload.allow_auto_update
    if payload.min_os_version is not None:
        rel.min_os_version = payload.min_os_version
    if payload.release_notes is not None:
        rel.release_notes = payload.release_notes

    if rel.status == AgentReleaseStatus.PUBLISHED:
        # Mark older active devices as update_required cleanly
        for dev in db.scalars(select(EmployeeDevice)).all():
            dev.update_required = dev.agent_version != rel.version

    record_audit_log(
        db,
        actor=actor,
        action="agent_release_updated",
        module="agent_management",
        entity_type="agent_release",
        entity_reference=rel.version,
        ip_address=ip_address,
        details=f"Updated release {rel.version} status={rel.status.value}, stable={rel.is_stable}",
        commit=False,
    )
    db.commit()
    db.refresh(rel)
    return _to_agent_release_read(db, rel)


def attach_installer_to_release(
    db: Session,
    actor: User,
    release_id: uuid.UUID,
    filename: str,
    raw_bytes: bytes,
    ip_address: str | None = None,
) -> AgentReleaseRead:
    assert_user_permission(db, actor, "device_management", "manage")
    rel = db.scalar(select(AgentRelease).where(AgentRelease.id == release_id))
    if rel is None:
        raise NotFoundError("Agent release not found.")
    safe_name = Path(filename or "installer.exe").name
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_INSTALLER_EXTENSIONS:
        raise AppException(
            f"Unsupported Windows installer format '{ext}'. Allowed: {', '.join(sorted(ALLOWED_INSTALLER_EXTENSIONS))}.",
            code="INVALID_INSTALLER_TYPE",
            status_code=422,
        )
    if not raw_bytes or len(raw_bytes) > MAX_INSTALLER_BYTES:
        raise AppException("Installer payload empty or exceeds 150 MB.", code="INVALID_INSTALLER_SIZE", status_code=422)

    digest = hashlib.sha256(raw_bytes).hexdigest()
    key = f"{rel.version}_{uuid.uuid4().hex[:8]}_{safe_name}"
    target = _agent_releases_dir() / key
    target.write_bytes(raw_bytes)

    rel.installer_filename = safe_name
    rel.installer_storage_key = key
    rel.installer_size_bytes = len(raw_bytes)
    rel.sha256_checksum = digest

    record_audit_log(
        db,
        actor=actor,
        action="agent_installer_uploaded",
        module="agent_management",
        entity_type="agent_release",
        entity_reference=rel.version,
        ip_address=ip_address,
        details=f"Uploaded '{safe_name}' ({len(raw_bytes)} bytes, sha256={digest[:16]}...)",
        commit=False,
    )
    db.commit()
    db.refresh(rel)
    return _to_agent_release_read(db, rel)


def get_agent_versions_overview(db: Session) -> AgentVersionsOverviewResponse:
    releases = list(
        db.scalars(select(AgentRelease).order_by(AgentRelease.created_at.desc())).all()
    )
    stable = next((r for r in releases if r.is_stable and r.status == AgentReleaseStatus.PUBLISHED), None)
    latest = next((r for r in releases if r.status == AgentReleaseStatus.PUBLISHED), None)
    devices = list(
        db.scalars(select(EmployeeDevice).options(selectinload(EmployeeDevice.employee))).all()
    )
    target_ver = (stable or latest).version if (stable or latest) else None
    outdated = sum(1 for d in devices if target_ver and d.agent_version != target_ver)
    upds = list(
        db.scalars(
            select(AgentUpdateStatus).options(
                selectinload(AgentUpdateStatus.employee_device).selectinload(EmployeeDevice.employee)
            )
        ).all()
    )
    failed_cnt = sum(1 for u in upds if u.state == AgentUpdateState.FAILED)
    req_upd = sum(1 for d in devices if d.update_required or (target_ver and d.agent_version != target_ver))
    return AgentVersionsOverviewResponse(
        current_stable_version=stable.version if stable else None,
        latest_available_version=latest.version if latest else None,
        total_installed_agents=len(devices),
        agents_requiring_updates=req_upd,
        outdated_agent_count=outdated,
        failed_update_count=failed_cnt,
        releases=[_to_agent_release_read(db, r) for r in releases],
        update_statuses=[
            AgentUpdateStatusRead(
                id=u.id,
                employee_device_id=u.employee_device_id,
                device_name=u.employee_device.device_name if u.employee_device else "Unknown",
                employee_name=(
                    f"{u.employee_device.employee.first_name} {u.employee_device.employee.last_name}".strip()
                    if u.employee_device and u.employee_device.employee
                    else "Unknown"
                ),
                employee_code=(
                    u.employee_device.employee.employee_code
                    if u.employee_device and u.employee_device.employee
                    else "—"
                ),
                installed_version=u.installed_version,
                target_version=u.target_version,
                state=u.state,
                last_checked_at=u.last_checked_at,
                last_updated_at=u.last_updated_at,
                error_message=u.error_message,
            )
            for u in upds
        ],
    )


# ==================== ADMIN USERS, ROLES, SESSIONS ====================


def _to_admin_user_read(db: Session, u: User) -> AdminUserRead:
    role_name = (
        db.scalar(select(Role.name).where(Role.id == u.role_id))
        if u.role_id
        else ("Super Admin" if u.is_super_admin else u.role.value.title())
    )
    return AdminUserRead(
        id=u.id,
        email=u.email,
        full_name=u.full_name,
        role=u.role,
        role_id=u.role_id,
        role_name=role_name,
        is_super_admin=u.is_super_admin,
        department=u.department,
        is_active=u.is_active,
        failed_login_attempts=u.failed_login_attempts,
        locked_until=u.locked_until,
        last_login_at=u.last_login_at,
        two_factor_enabled=u.two_factor_enabled,
        created_at=u.created_at,
    )


def list_admin_users(db: Session) -> list[AdminUserRead]:
    rows = list(db.scalars(select(User).order_by(User.created_at.desc())).all())
    return [_to_admin_user_read(db, u) for u in rows]


def create_admin_user(
    db: Session, actor: User, payload: AdminUserCreate, ip_address: str | None = None
) -> AdminUserRead:
    assert_user_permission(db, actor, "user_management", "create")
    email = payload.email.lower().strip()
    if db.scalar(select(User.id).where(User.email == email)) is not None:
        raise ConflictError("User email already exists.", code="DUPLICATE_EMAIL")
    org = ensure_org_settings(db)
    if len(payload.password) < org.password_min_length:
        raise AppException(
            f"Password must be at least {org.password_min_length} characters.",
            code="PASSWORD_POLICY_VIOLATION",
            status_code=422,
        )
    ensure_roles_and_permissions(db)
    role_obj = (
        db.scalar(select(Role).where(Role.id == payload.role_id))
        if payload.role_id
        else db.scalar(
            select(Role).where(
                Role.code == ("super_admin" if payload.is_super_admin else payload.role.value)
            )
        )
    )
    u = User(
        email=email,
        full_name=payload.full_name.strip(),
        hashed_password=hash_password(payload.password),
        role=payload.role,
        role_id=role_obj.id if role_obj else None,
        is_super_admin=payload.is_super_admin or (role_obj.is_super_admin if role_obj else False),
        department=payload.department.strip() if payload.department else None,
        is_active=payload.is_active,
        password_updated_at=datetime.now(UTC),
    )
    db.add(u)
    db.flush()
    record_audit_log(
        db,
        actor=actor,
        action="user_created",
        module="user_management",
        entity_type="user",
        entity_reference=str(u.id),
        ip_address=ip_address,
        details=f"Created user {u.email} role={u.role.value} super_admin={u.is_super_admin}",
        commit=False,
    )
    db.commit()
    db.refresh(u)
    return _to_admin_user_read(db, u)


def update_admin_user(
    db: Session,
    actor: User,
    user_id: uuid.UUID,
    payload: AdminUserUpdate,
    ip_address: str | None = None,
) -> AdminUserRead:
    assert_user_permission(db, actor, "user_management", "edit")
    u = db.scalar(select(User).where(User.id == user_id))
    if u is None:
        raise NotFoundError("User not found.")

    was_admin_power = u.is_active and (u.is_super_admin or u.role == UserRole.ADMIN)
    will_lose_power = (payload.is_active is False) or (
        payload.role is not None and payload.role != UserRole.ADMIN and not (payload.is_super_admin or u.is_super_admin)
    ) or (u.is_super_admin and payload.is_super_admin is False)

    if was_admin_power and will_lose_power and _count_active_super_admins(db, exclude_user_id=u.id) == 0:
        raise AppException(
            "Cannot remove, demote, or deactivate the last active Super Admin / Administrator.",
            code="LAST_SUPER_ADMIN_PROTECTED",
            status_code=400,
        )

    if payload.full_name is not None:
        u.full_name = payload.full_name.strip()
    if payload.role is not None:
        u.role = payload.role
    if payload.role_id is not None:
        role_obj = db.scalar(select(Role).where(Role.id == payload.role_id))
        if role_obj is None:
            raise NotFoundError("Role not found.")
        u.role_id = role_obj.id
        u.is_super_admin = role_obj.is_super_admin
    if payload.is_super_admin is not None:
        u.is_super_admin = payload.is_super_admin
    if payload.department is not None:
        u.department = payload.department.strip() or None
    if payload.is_active is not None:
        u.is_active = payload.is_active
        if not payload.is_active:
            for s in db.scalars(
                select(UserSession).where(UserSession.user_id == u.id, UserSession.is_active.is_(True))
            ).all():
                s.is_active = False
                s.revoked_at = datetime.now(UTC)
    if payload.two_factor_enabled is not None:
        u.two_factor_enabled = payload.two_factor_enabled

    record_audit_log(
        db,
        actor=actor,
        action="user_updated",
        module="user_management",
        entity_type="user",
        entity_reference=str(u.id),
        ip_address=ip_address,
        details=f"Updated user {u.email} (active={u.is_active}, role={u.role.value})",
        commit=False,
    )
    db.commit()
    db.refresh(u)
    return _to_admin_user_read(db, u)


def reset_user_password(
    db: Session, actor: User, user_id: uuid.UUID, new_password: str, ip_address: str | None = None
) -> None:
    assert_user_permission(db, actor, "user_management", "manage")
    u = db.scalar(select(User).where(User.id == user_id))
    if u is None:
        raise NotFoundError("User not found.")
    org = ensure_org_settings(db)
    if len(new_password) < org.password_min_length:
        raise AppException(
            f"Password must be at least {org.password_min_length} characters.",
            code="PASSWORD_POLICY_VIOLATION",
            status_code=422,
        )
    now_utc = datetime.now(UTC)
    u.hashed_password = hash_password(new_password)
    u.password_updated_at = now_utc
    u.failed_login_attempts = 0
    u.locked_until = None
    # Revoke active sessions upon credential reset
    for s in db.scalars(
        select(UserSession).where(UserSession.user_id == u.id, UserSession.is_active.is_(True))
    ).all():
        s.is_active = False
        s.revoked_at = now_utc
    record_security_event(
        db,
        event_type="password_reset_by_admin",
        severity="warning",
        user_id=u.id,
        ip_address=ip_address,
        description=f"Credentials reset for {u.email} by {actor.email}; active sessions invalidated.",
        commit=False,
    )
    record_audit_log(
        db,
        actor=actor,
        action="user_password_reset",
        module="user_management",
        entity_type="user",
        entity_reference=str(u.id),
        ip_address=ip_address,
        details=f"Reset credentials for {u.email}",
        commit=False,
    )
    db.commit()


def get_permission_matrix(db: Session) -> PermissionMatrixResponse:
    roles, perms = ensure_roles_and_permissions(db)
    role_reads: list[RoleRead] = []
    for r in roles:
        ucnt = int(
            db.scalar(select(func.count()).select_from(User).where(User.role_id == r.id)) or 0
        )
        role_reads.append(
            RoleRead(
                id=r.id,
                code=r.code,
                name=r.name,
                description=r.description,
                base_role=r.base_role,
                is_system_role=r.is_system_role,
                is_super_admin=r.is_super_admin,
                permission_codes=sorted(
                    rp.permission.code
                    for rp in r.role_permissions
                    if rp.is_allowed and rp.permission
                ),
                user_count=ucnt,
            )
        )
    return PermissionMatrixResponse(
        roles=role_reads,
        permissions=[PermissionRead.model_validate(p) for p in perms],
        modules=PERMISSION_MODULES,
        actions=PERMISSION_ACTIONS,
    )


def create_custom_role(
    db: Session, actor: User, payload: RoleCreate, ip_address: str | None = None
) -> RoleRead:
    assert_user_permission(db, actor, "user_management", "manage")
    ensure_roles_and_permissions(db)
    code = payload.code.lower().strip().replace(" ", "_")
    if db.scalar(select(Role.id).where(Role.code == code)) is not None:
        raise ConflictError("Role code already exists.", code="DUPLICATE_ROLE")
    r = Role(
        code=code,
        name=payload.name.strip(),
        description=payload.description,
        base_role=payload.base_role,
        is_system_role=False,
        is_super_admin=False,
    )
    db.add(r)
    db.flush()
    perms = {p.code: p for p in db.scalars(select(Permission)).all()}
    for pc in payload.permission_codes:
        if pc in perms:
            db.add(RolePermission(role_id=r.id, permission_id=perms[pc].id, is_allowed=True))
    record_audit_log(
        db,
        actor=actor,
        action="role_created",
        module="user_management",
        entity_type="role",
        entity_reference=r.code,
        ip_address=ip_address,
        details=f"Created role '{r.name}' with {len(payload.permission_codes)} permission(s)",
        commit=False,
    )
    db.commit()
    matrix = get_permission_matrix(db)
    return next(x for x in matrix.roles if x.id == r.id)


def update_role_permissions(
    db: Session,
    actor: User,
    role_id: uuid.UUID,
    payload: RoleUpdate,
    ip_address: str | None = None,
) -> RoleRead:
    assert_user_permission(db, actor, "user_management", "manage")
    ensure_roles_and_permissions(db)
    r = db.scalar(
        select(Role)
        .where(Role.id == role_id)
        .options(selectinload(Role.role_permissions))
    )
    if r is None:
        raise NotFoundError("Role not found.")
    if r.is_super_admin and payload.permission_codes is not None:
        raise AppException(
            "Super Admin permissions cannot be restricted.",
            code="SUPER_ADMIN_IMMUTABLE",
            status_code=400,
        )
    if payload.name is not None:
        r.name = payload.name.strip()
    if payload.description is not None:
        r.description = payload.description
    if payload.base_role is not None:
        r.base_role = payload.base_role
    if payload.permission_codes is not None:
        for existing_rp in list(r.role_permissions):
            db.delete(existing_rp)
        db.flush()
        perms = {p.code: p for p in db.scalars(select(Permission)).all()}
        for pc in set(payload.permission_codes):
            if pc in perms:
                db.add(RolePermission(role_id=r.id, permission_id=perms[pc].id, is_allowed=True))
    record_audit_log(
        db,
        actor=actor,
        action="role_permissions_updated",
        module="user_management",
        entity_type="role",
        entity_reference=r.code,
        ip_address=ip_address,
        details=f"Updated permissions on role '{r.name}'",
        commit=False,
    )
    db.commit()
    matrix = get_permission_matrix(db)
    return next(x for x in matrix.roles if x.id == r.id)


# ==================== OVERVIEW, RETENTION, STORAGE, HEALTH, BACKUPS ====================


def get_system_admin_overview(db: Session) -> SystemAdminOverviewResponse:
    devices = list(
        db.scalars(
            select(EmployeeDevice).options(
                selectinload(EmployeeDevice.employee).selectinload(Employee.department)
            )
        ).all()
    )
    now_utc = datetime.now(UTC)
    active = sum(
        1
        for d in devices
        if d.registration_status == EmployeeDeviceRegistrationStatus.ACTIVE
        and d.connection_status
        in {EmployeeDeviceConnectionStatus.CONNECTED, EmployeeDeviceConnectionStatus.IDLE}
    )
    offline = sum(
        1
        for d in devices
        if d.registration_status == EmployeeDeviceRegistrationStatus.ACTIVE
        and d.connection_status == EmployeeDeviceConnectionStatus.OFFLINE
    )
    revoked = sum(
        1 for d in devices if d.registration_status == EmployeeDeviceRegistrationStatus.REVOKED
    )
    disabled = sum(
        1 for d in devices if d.registration_status == EmployeeDeviceRegistrationStatus.DISABLED
    )
    pending = sum(
        1 for d in devices if d.registration_status == EmployeeDeviceRegistrationStatus.PENDING
    )
    ver_counts: dict[str, int] = {}
    dept_counts: dict[str, int] = {}
    for d in devices:
        ver_counts[d.agent_version] = ver_counts.get(d.agent_version, 0) + 1
        dname = d.employee.department.name if d.employee and d.employee.department else "Unassigned"
        dept_counts[dname] = dept_counts.get(dname, 0) + 1

    counts_row = db.execute(
        select(
            select(func.count()).select_from(AgentRelease).scalar_subquery(),
            select(func.count()).select_from(SecurityEvent).scalar_subquery(),
            select(func.count()).select_from(User).scalar_subquery(),
        )
    ).one()
    releases_cnt = int(counts_row[0] or 0)
    sec_alerts_cnt = int(counts_row[1] or 0)
    users_cnt = int(counts_row[2] or 0)

    # 14-day registrations & security events trends
    s_day = now_utc.date() - timedelta(days=13)
    reg_map = {(s_day + timedelta(days=i)).isoformat(): 0 for i in range(14)}
    sec_map = {(s_day + timedelta(days=i)).isoformat(): 0 for i in range(14)}
    for d in devices:
        iso = (d.registered_at or d.created_at).date().isoformat()
        if iso in reg_map:
            reg_map[iso] += 1
    for ev in db.scalars(
        select(SecurityEvent).where(
            SecurityEvent.occurred_at >= datetime.combine(s_day, datetime.min.time(), tzinfo=UTC)
        )
    ).all():
        iso = ev.occurred_at.date().isoformat()
        if iso in sec_map:
            sec_map[iso] += 1

    return SystemAdminOverviewResponse(
        total_registered_devices=len(devices),
        active_devices=active,
        offline_devices=offline,
        revoked_devices=revoked,
        windows_agent_versions_count=max(releases_cnt, len(ver_counts)),
        security_alerts_count=sec_alerts_cnt,
        pending_device_approvals=pending,
        total_system_users=users_cnt,
        device_status_distribution=[
            {"status": "Active", "count": active},
            {"status": "Offline", "count": offline},
            {"status": "Pending Approval", "count": pending},
            {"status": "Disabled", "count": disabled},
            {"status": "Revoked", "count": revoked},
        ],
        agent_version_distribution=[
            {"version": k, "count": v}
            for k, v in sorted(ver_counts.items(), key=lambda x: -x[1])
        ],
        registrations_over_time=[
            {"date": k, "count": v} for k, v in reg_map.items()
        ],
        security_event_trends=[
            {"date": k, "count": v} for k, v in sec_map.items()
        ],
        department_device_distribution=[
            {"department": k, "count": v}
            for k, v in sorted(dept_counts.items(), key=lambda x: -x[1])
        ],
    )


DEFAULT_RETENTION_CATEGORIES = [
    ("tracking_events", "Activity & Tracking Events", 180, False),
    ("application_usage", "Application Usage Logs", 180, False),
    ("attendance_records", "Attendance Records", 730, True),
    ("work_sessions", "Work Sessions", 365, False),
    ("screenshots", "Screenshot Files & Metadata", 90, False),
    ("notifications", "Notification History", 180, False),
    ("audit_logs", "System Audit Logs", 1095, True),
    ("generated_reports", "Generated Reports", 365, False),
]


def ensure_retention_policies(db: Session) -> list[DataRetentionPolicy]:
    existing = {p.category for p in db.scalars(select(DataRetentionPolicy)).all()}
    added = False
    for cat, lbl, days, hold in DEFAULT_RETENTION_CATEGORIES:
        if cat not in existing:
            db.add(
                DataRetentionPolicy(
                    category=cat,
                    label=lbl,
                    retention_days=days,
                    auto_cleanup_enabled=False,
                    legal_hold=hold,
                )
            )
            added = True
    if added:
        db.commit()
    return list(
        db.scalars(select(DataRetentionPolicy).order_by(DataRetentionPolicy.label.asc())).all()
    )


def list_retention_policies_with_counts(db: Session) -> list[DataRetentionPolicyRead]:
    rows = ensure_retention_policies(db)
    model_map = {
        "tracking_events": ActivityEvent,
        "application_usage": ApplicationUsageLog,
        "attendance_records": Attendance,
        "work_sessions": WorkSession,
        "screenshots": ScreenshotRecord,
        "notifications": AppNotification,
        "audit_logs": SystemAuditLog,
        "generated_reports": GeneratedReport,
    }
    out: list[DataRetentionPolicyRead] = []
    for r in rows:
        mdl = model_map.get(r.category)
        cnt = int(db.scalar(select(func.count()).select_from(mdl)) or 0) if mdl else 0
        item = DataRetentionPolicyRead.model_validate(r)
        item.current_record_count = cnt
        out.append(item)
    return out


def update_retention_policies(
    db: Session, actor: User, payload: DataRetentionBulkUpdate, ip_address: str | None = None
) -> list[DataRetentionPolicyRead]:
    assert_user_permission(db, actor, "organization_settings", "manage")
    policies_by_cat = {p.category: p for p in ensure_retention_policies(db)}
    for item in payload.policies:
        p = policies_by_cat.get(item.category)
        if p:
            p.retention_days = item.retention_days
            p.auto_cleanup_enabled = item.auto_cleanup_enabled
            p.legal_hold = item.legal_hold
    record_audit_log(
        db,
        actor=actor,
        action="data_retention_updated",
        module="data_retention",
        ip_address=ip_address,
        details=f"Updated {len(payload.policies)} retention rule(s).",
        commit=False,
    )
    db.commit()
    return list_retention_policies_with_counts(db)


def run_retention_cleanup(
    db: Session, actor: User, ip_address: str | None = None
) -> dict[str, int]:
    assert_user_permission(db, actor, "organization_settings", "manage")
    rows = ensure_retention_policies(db)
    now_utc = datetime.now(UTC)
    summary: dict[str, int] = {}
    shot_root = get_screenshot_storage_root()

    for pol in rows:
        if not pol.auto_cleanup_enabled or pol.legal_hold:
            continue
        cutoff = now_utc - timedelta(days=pol.retention_days)
        deleted = 0
        if pol.category == "screenshots":
            expired_shots = list(
                db.scalars(
                    select(ScreenshotRecord).where(ScreenshotRecord.captured_at < cutoff)
                ).all()
            )
            for shot in expired_shots:
                if shot.file_path:
                    fpath = (shot_root / shot.file_path).resolve()
                    if str(fpath).startswith(str(shot_root.resolve())) and fpath.is_file():
                        fpath.unlink(missing_ok=True)
                db.delete(shot)
                deleted += 1
        elif pol.category == "notifications":
            for n in db.scalars(
                select(AppNotification).where(AppNotification.created_at < cutoff)
            ).all():
                db.delete(n)
                deleted += 1
        elif pol.category == "tracking_events":
            for ev in db.scalars(
                select(ActivityEvent).where(ActivityEvent.occurred_at < cutoff)
            ).all():
                db.delete(ev)
                deleted += 1
        elif pol.category == "application_usage":
            for ap in db.scalars(
                select(ApplicationUsageLog).where(ApplicationUsageLog.started_at < cutoff)
            ).all():
                db.delete(ap)
                deleted += 1
        pol.last_cleanup_at = now_utc
        pol.last_deleted_count = deleted
        summary[pol.category] = deleted

    record_audit_log(
        db,
        actor=actor,
        action="retention_cleanup_executed",
        module="data_retention",
        ip_address=ip_address,
        details=f"Retention cleanup processed: {json.dumps(summary)}",
        metadata_json=summary,
        commit=False,
    )
    db.commit()
    return summary


def _dir_size(path: Path) -> tuple[int, int]:
    if not path.exists():
        return 0, 0
    total = 0
    count = 0
    for f in path.rglob("*"):
        if f.is_file():
            total += f.stat().st_size
            count += 1
    return total, count


def get_storage_summary(db: Session) -> StorageSummaryResponse:
    shots = list(db.scalars(select(ScreenshotRecord)).all())
    shot_bytes = sum(s.file_size_bytes for s in shots)
    failed_shots = sum(1 for s in shots if s.upload_status == ScreenshotUploadStatus.FAILED)
    reports = list(db.scalars(select(GeneratedReport)).all())
    rep_bytes = sum(r.file_size_bytes or 0 for r in reports)
    rel_bytes, _ = _dir_size(_agent_releases_dir())
    bkp_bytes, _ = _dir_size(_backups_dir())

    settings = get_settings()
    db_bytes: int | None = None
    if settings.DATABASE_URL.startswith("sqlite:///"):
        raw_path = settings.DATABASE_URL.replace("sqlite:///", "", 1)
        if raw_path != ":memory:":
            p = Path(raw_path)
            if p.exists():
                db_bytes = p.stat().st_size
    else:
        try:
            res = db.scalar(text("SELECT pg_database_size(current_database())"))
            if res is not None:
                db_bytes = int(res)
        except Exception:
            db_bytes = None

    try:
        avail_disk = shutil.disk_usage(_storage_root()).free
    except Exception:
        avail_disk = None

    monthly_map: dict[str, dict[str, Any]] = {}
    for s in shots:
        m = s.captured_at.strftime("%Y-%m")
        entry = monthly_map.setdefault(m, {"month": m, "screenshots_bytes": 0, "reports_bytes": 0})
        entry["screenshots_bytes"] += s.file_size_bytes
    for r in reports:
        m = r.created_at.strftime("%Y-%m")
        entry = monthly_map.setdefault(m, {"month": m, "screenshots_bytes": 0, "reports_bytes": 0})
        entry["reports_bytes"] += r.file_size_bytes or 0

    total_bytes = shot_bytes + rep_bytes + rel_bytes + bkp_bytes + (db_bytes or 0)
    return StorageSummaryResponse(
        total_storage_bytes=total_bytes,
        screenshot_storage_bytes=shot_bytes,
        screenshot_count=len(shots),
        report_storage_bytes=rep_bytes,
        report_count=len(reports),
        agent_release_bytes=rel_bytes,
        backup_storage_bytes=bkp_bytes,
        database_storage_bytes=db_bytes,
        available_disk_bytes=avail_disk,
        failed_screenshot_uploads=failed_shots,
        monthly_usage=[monthly_map[k] for k in sorted(monthly_map.keys())],
        category_breakdown=[
            {"category": "Screenshots", "bytes": shot_bytes},
            {"category": "Generated Reports", "bytes": rep_bytes},
            {"category": "Windows Agent Releases", "bytes": rel_bytes},
            {"category": "Backups", "bytes": bkp_bytes},
            {"category": "Database", "bytes": db_bytes or 0},
        ],
    )


def get_system_health(db: Session) -> SystemHealthResponse:
    settings = get_settings()
    now_utc = datetime.now(UTC)
    try:
        db.execute(text("SELECT 1"))
        db_status = "Connected"
    except Exception:
        db_status = "Unavailable"

    storage_ok = os.access(_storage_root(), os.W_OK)
    smtp_ok = bool(settings.SMTP_HOST and settings.SMTP_FROM_EMAIL)

    last_dev_seen = db.scalar(select(func.max(EmployeeDevice.last_seen_at)))
    last_bkp = db.scalar(
        select(func.max(BackupRecord.verified_at)).where(
            BackupRecord.status.in_([BackupStatus.VERIFIED, BackupStatus.RESTORED])
        )
    )
    failed_email = int(
        db.scalar(
            select(func.count())
            .select_from(NotificationDelivery)
            .where(NotificationDelivery.status == ChannelDeliveryStatus.FAILED)
        )
        or 0
    )
    failed_rep = int(
        db.scalar(
            select(func.count())
            .select_from(ReportDelivery)
            .where(ReportDelivery.status == DeliveryStatus.FAILED)
        )
        or 0
    )
    recent_sec = list(
        db.scalars(
            select(SecurityEvent)
            .where(SecurityEvent.severity == "critical")
            .order_by(SecurityEvent.occurred_at.desc())
            .limit(10)
        ).all()
    )

    ws_total = ws_manager.active_count + ws_notification_manager.active_count
    return SystemHealthResponse(
        checked_at=now_utc,
        api_status="Healthy",
        database_status=db_status,
        database_dialect=settings.database_scheme,
        websocket_status="Active" if ws_total > 0 else "Idle (Ready)",
        active_ws_connections=ws_total,
        background_jobs_status="Running" if settings.ENVIRONMENT != "test" else "Disabled in Test",
        storage_status="Writable" if storage_ok else "Unavailable",
        email_service_status="Configured" if smtp_ok else "Not Configured",
        windows_agent_sync_status="Active" if last_dev_seen else "No Agent Sync Yet",
        last_agent_sync_at=last_dev_seen,
        last_successful_backup_at=last_bkp,
        failed_background_jobs=failed_email + failed_rep,
        recent_errors=[
            {
                "id": str(e.id),
                "event_type": e.event_type,
                "severity": e.severity,
                "description": e.description,
                "occurred_at": e.occurred_at.isoformat(),
            }
            for e in recent_sec
        ],
    )


def create_database_backup(
    db: Session, actor: User, notes: str | None = None, ip_address: str | None = None
) -> BackupRecordRead:
    assert_user_permission(db, actor, "organization_settings", "manage")
    now_utc = datetime.now(UTC)
    code = f"BKP-{now_utc.strftime('%y%m%d%H%M%S')}-{uuid.uuid4().hex[:4].upper()}"
    snapshot = {
        "backup_code": code,
        "created_at": now_utc.isoformat(),
        "created_by": actor.email,
        "counts": {
            "users": int(db.scalar(select(func.count()).select_from(User)) or 0),
            "employees": int(db.scalar(select(func.count()).select_from(Employee)) or 0),
            "departments": int(db.scalar(select(func.count()).select_from(Department)) or 0),
            "devices": int(db.scalar(select(func.count()).select_from(EmployeeDevice)) or 0),
            "work_sessions": int(db.scalar(select(func.count()).select_from(WorkSession)) or 0),
            "attendance": int(db.scalar(select(func.count()).select_from(Attendance)) or 0),
        },
        "organization_settings": OrganizationSettingRead.model_validate(
            ensure_org_settings(db)
        ).model_dump(mode="json"),
    }
    raw = json.dumps(snapshot, indent=2).encode("utf-8")
    target = _backups_dir() / f"{code}.json"
    target.write_bytes(raw)
    if not target.is_file() or target.stat().st_size == 0:
        raise AppException("Backup creation failed integrity check.", code="BACKUP_WRITE_FAILED", status_code=500)

    digest = hashlib.sha256(target.read_bytes()).hexdigest()
    rec = BackupRecord(
        backup_code=code,
        status=BackupStatus.VERIFIED,
        backup_type="metadata_snapshot_json",
        file_path=str(target.name),
        size_bytes=len(raw),
        sha256_checksum=digest,
        verification_status="verified",
        verified_at=now_utc,
        notes=notes,
        created_by_user_id=actor.id,
    )
    db.add(rec)
    record_audit_log(
        db,
        actor=actor,
        action="backup_created_and_verified",
        module="backup_recovery",
        entity_type="backup_record",
        entity_reference=code,
        ip_address=ip_address,
        details=f"Created & SHA-256 verified backup {code} ({len(raw)} bytes)",
        commit=False,
    )
    db.commit()
    db.refresh(rec)
    return BackupRecordRead.model_validate(rec)


def restore_backup_record(
    db: Session,
    actor: User,
    backup_id: uuid.UUID,
    *,
    confirm_restore: bool,
    ip_address: str | None = None,
) -> BackupRecordRead:
    assert_user_permission(db, actor, "organization_settings", "manage")
    if not confirm_restore:
        raise AppException(
            "Explicit administrative confirmation (confirm_restore=true) is required to restore a backup.",
            code="RESTORE_CONFIRMATION_REQUIRED",
            status_code=422,
        )
    rec = db.scalar(select(BackupRecord).where(BackupRecord.id == backup_id))
    if rec is None or not rec.file_path:
        raise NotFoundError("Backup record not found.")
    fpath = (_backups_dir() / rec.file_path).resolve()
    if not fpath.is_file():
        raise NotFoundError("Backup archive file missing from storage.")
    actual_sha = hashlib.sha256(fpath.read_bytes()).hexdigest()
    if rec.sha256_checksum and actual_sha != rec.sha256_checksum:
        rec.verification_status = "checksum_mismatch"
        rec.status = BackupStatus.FAILED
        db.commit()
        raise AppException("Backup integrity verification failed.", code="BACKUP_CORRUPTED", status_code=409)

    data = json.loads(fpath.read_text(encoding="utf-8"))
    org_data = data.get("organization_settings")
    if isinstance(org_data, dict):
        org = ensure_org_settings(db)
        for fld in (
            "organization_name",
            "timezone",
            "date_format",
            "time_format",
            "week_start_day",
            "default_daily_hours",
            "default_shift_name",
            "default_break_minutes",
            "default_idle_threshold_seconds",
        ):
            if fld in org_data and org_data[fld] is not None:
                setattr(org, fld, org_data[fld])

    now_utc = datetime.now(UTC)
    rec.status = BackupStatus.RESTORED
    rec.restored_at = now_utc
    record_audit_log(
        db,
        actor=actor,
        action="backup_restored",
        module="backup_recovery",
        entity_type="backup_record",
        entity_reference=rec.backup_code,
        ip_address=ip_address,
        details=f"Verified & restored organization settings snapshot from {rec.backup_code}",
        commit=False,
    )
    db.commit()
    db.refresh(rec)
    return BackupRecordRead.model_validate(rec)
