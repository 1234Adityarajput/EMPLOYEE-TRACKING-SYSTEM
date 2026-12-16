import uuid
from datetime import date, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.employee_device import (
    EmployeeDeviceConnectionStatus,
    EmployeeDeviceRegistrationStatus,
)
from app.models.phase13_admin_security import (
    AgentReleaseStatus,
    AgentUpdateState,
    AuditResult,
    BackupStatus,
    MonitoringPolicyStatus,
    RegistrationApprovalStatus,
)
from app.models.user import UserRole


# ==================== ADMIN OVERVIEW ====================


class SystemAdminOverviewResponse(BaseModel):
    total_registered_devices: int
    active_devices: int
    offline_devices: int
    revoked_devices: int
    windows_agent_versions_count: int
    security_alerts_count: int
    pending_device_approvals: int
    total_system_users: int
    device_status_distribution: list[dict[str, Any]]
    agent_version_distribution: list[dict[str, Any]]
    registrations_over_time: list[dict[str, Any]]
    security_event_trends: list[dict[str, Any]]
    department_device_distribution: list[dict[str, Any]]


# ==================== DEVICES & CREDENTIALS ====================


class AdminDeviceRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_id: uuid.UUID | None = None
    department_name: str
    device_name: str
    device_identifier: str
    os_name: str
    os_version: str | None = None
    agent_version: str
    registration_date: datetime
    last_active_at: datetime | None = None
    last_sync_at: datetime | None = None
    connection_status: EmployeeDeviceConnectionStatus
    approval_status: EmployeeDeviceRegistrationStatus
    effective_status: str  # active, offline, pending_approval, revoked, disabled, update_required
    update_required: bool = False
    has_active_credential: bool = False
    credential_prefix: str | None = None
    approved_at: datetime | None = None
    rejected_reason: str | None = None


class DeviceCredentialRead(BaseModel):
    id: uuid.UUID
    token_prefix: str
    is_active: bool
    issued_at: datetime
    expires_at: datetime | None = None
    last_used_at: datetime | None = None
    revoked_at: datetime | None = None
    revoke_reason: str | None = None


class DeviceRegistrationRequestRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_name: str
    employee_device_id: uuid.UUID | None = None
    device_name: str
    device_identifier: str
    os_name: str
    os_version: str | None = None
    agent_version: str
    status: RegistrationApprovalStatus
    is_duplicate_detected: bool
    requested_at: datetime
    reviewed_at: datetime | None = None
    review_notes: str | None = None
    ip_address: str | None = None


class DeviceRegisterRequest13(BaseModel):
    employee_id: uuid.UUID | None = None
    device_name: str = Field(min_length=2, max_length=150)
    device_identifier: str = Field(min_length=3, max_length=128)
    os_name: str = Field(default="Windows", min_length=2, max_length=80)
    os_version: str | None = Field(default=None, max_length=80)
    agent_version: str = Field(default="1.0.0", min_length=1, max_length=40)


class DeviceRegisterResponse13(BaseModel):
    device: AdminDeviceRead
    registration_request: DeviceRegistrationRequestRead
    device_credential_token: str | None = None
    approval_required: bool


class DeviceDecisionRequest(BaseModel):
    notes: str | None = Field(default=None, max_length=1000)


class DeviceSecurityHistoryResponse(BaseModel):
    device: AdminDeviceRead
    credentials: list[DeviceCredentialRead]
    registration_history: list[DeviceRegistrationRequestRead]
    security_events: list[dict[str, Any]]
    recent_syncs: list[dict[str, Any]]


# ==================== WINDOWS AGENT RELEASES ====================


class AgentReleaseCreate(BaseModel):
    version: str = Field(min_length=2, max_length=40)
    platform: str = Field(default="windows", max_length=24)
    min_os_version: str | None = Field(default="Windows 10", max_length=80)
    release_notes: str | None = None
    is_stable: bool = False
    allow_auto_update: bool = False
    status: AgentReleaseStatus = AgentReleaseStatus.DRAFT


class AgentReleaseUpdate(BaseModel):
    status: AgentReleaseStatus | None = None
    is_stable: bool | None = None
    allow_auto_update: bool | None = None
    min_os_version: str | None = Field(default=None, max_length=80)
    release_notes: str | None = None


class AgentReleaseRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    version: str
    platform: str
    min_os_version: str | None = None
    status: AgentReleaseStatus
    is_stable: bool
    allow_auto_update: bool
    release_notes: str | None = None
    installer_filename: str | None = None
    installer_size_bytes: int
    sha256_checksum: str | None = None
    published_at: datetime | None = None
    created_at: datetime
    installed_count: int = 0


class AgentUpdateStatusRead(BaseModel):
    id: uuid.UUID
    employee_device_id: uuid.UUID
    device_name: str
    employee_name: str
    employee_code: str
    installed_version: str
    target_version: str | None = None
    state: AgentUpdateState
    last_checked_at: datetime | None = None
    last_updated_at: datetime | None = None
    error_message: str | None = None


class AgentVersionsOverviewResponse(BaseModel):
    current_stable_version: str | None = None
    latest_available_version: str | None = None
    total_installed_agents: int
    agents_requiring_updates: int
    outdated_agent_count: int
    failed_update_count: int
    platform_scope: str = "Windows Only (Initial Scope)"
    releases: list[AgentReleaseRead]
    update_statuses: list[AgentUpdateStatusRead]


# ==================== ORGANIZATION & MONITORING POLICIES ====================


class OrganizationSettingRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_name: str
    company_logo_url: str | None = None
    official_email: str | None = None
    contact_number: str | None = None
    address: str | None = None
    website: str | None = None
    timezone: str
    date_format: str
    time_format: str
    week_start_day: str
    default_working_days_json: list[str]
    default_daily_hours: float
    default_shift_name: str
    default_break_minutes: int
    default_idle_threshold_seconds: int
    require_device_approval: bool
    password_min_length: int
    password_require_special: bool
    max_failed_login_attempts: int
    lockout_duration_minutes: int
    session_expiration_minutes: int
    allow_optional_2fa: bool
    updated_at: datetime


class OrganizationSettingUpdate(BaseModel):
    organization_name: str | None = Field(default=None, min_length=2, max_length=160)
    company_logo_url: str | None = None
    official_email: str | None = Field(default=None, max_length=200)
    contact_number: str | None = Field(default=None, max_length=48)
    address: str | None = None
    website: str | None = Field(default=None, max_length=200)
    timezone: str | None = Field(default=None, max_length=64)
    date_format: str | None = Field(default=None, max_length=32)
    time_format: str | None = Field(default=None, max_length=16)
    week_start_day: str | None = Field(default=None, max_length=16)
    default_working_days_json: list[str] | None = None
    default_daily_hours: float | None = Field(default=None, ge=1, le=24)
    default_shift_name: str | None = Field(default=None, max_length=120)
    default_break_minutes: int | None = Field(default=None, ge=0, le=240)
    default_idle_threshold_seconds: int | None = Field(default=None, ge=60, le=3600)
    require_device_approval: bool | None = None
    password_min_length: int | None = Field(default=None, ge=6, le=64)
    password_require_special: bool | None = None
    max_failed_login_attempts: int | None = Field(default=None, ge=3, le=20)
    lockout_duration_minutes: int | None = Field(default=None, ge=1, le=1440)
    session_expiration_minutes: int | None = Field(default=None, ge=5, le=10080)
    allow_optional_2fa: bool | None = None


class MonitoringPolicyVersionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    policy_id: uuid.UUID
    version_number: int
    status: MonitoringPolicyStatus
    effective_date: date
    session_handling_mode: str
    session_timeout_minutes: int
    missed_logout_handling: str
    idle_threshold_seconds: int
    app_tracking_enabled: bool
    domain_tracking_enabled: bool
    permitted_break_minutes: int
    break_categories_json: list[str]
    break_alert_threshold_minutes: int
    screenshot_enabled: bool
    screenshot_interval_seconds: int
    screenshot_retention_days: int
    visible_tray_indicator_required: bool
    allow_private_session_exclusion: bool
    covert_monitoring_blocked: bool
    keylogging_blocked: bool
    webcam_mic_blocked: bool
    change_notes: str | None = None
    published_at: datetime | None = None
    created_at: datetime


class MonitoringPolicyUpdate(BaseModel):
    effective_date: date | None = None
    session_handling_mode: str | None = None
    session_timeout_minutes: int | None = Field(default=None, ge=30, le=1440)
    missed_logout_handling: str | None = None
    idle_threshold_seconds: int | None = Field(default=None, ge=60, le=3600)
    app_tracking_enabled: bool | None = None
    domain_tracking_enabled: bool | None = None
    permitted_break_minutes: int | None = Field(default=None, ge=0, le=240)
    break_categories_json: list[str] | None = None
    break_alert_threshold_minutes: int | None = Field(default=None, ge=5, le=240)
    screenshot_enabled: bool | None = None
    screenshot_interval_seconds: int | None = Field(default=None, ge=60, le=7200)
    screenshot_retention_days: int | None = Field(default=None, ge=1, le=365)
    allow_private_session_exclusion: bool | None = None
    change_notes: str | None = None


class MonitoringPolicyResponse(BaseModel):
    policy_id: uuid.UUID
    name: str
    current_version: int
    active_version: MonitoringPolicyVersionRead
    history: list[MonitoringPolicyVersionRead]


# ==================== USERS, ROLES, PERMISSIONS ====================


class AdminUserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=150)
    password: str = Field(min_length=8, max_length=128)
    role: UserRole = UserRole.EMPLOYEE
    role_id: uuid.UUID | None = None
    is_super_admin: bool = False
    department: str | None = Field(default=None, max_length=120)
    is_active: bool = True


class AdminUserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    role: UserRole | None = None
    role_id: uuid.UUID | None = None
    is_super_admin: bool | None = None
    department: str | None = Field(default=None, max_length=120)
    is_active: bool | None = None
    two_factor_enabled: bool | None = None


class AdminResetPasswordRequest(BaseModel):
    new_password: str = Field(min_length=8, max_length=128)


class AdminUserRead(BaseModel):
    id: uuid.UUID
    email: str
    full_name: str
    role: UserRole
    role_id: uuid.UUID | None = None
    role_name: str | None = None
    is_super_admin: bool
    department: str | None = None
    is_active: bool
    failed_login_attempts: int = 0
    locked_until: datetime | None = None
    last_login_at: datetime | None = None
    two_factor_enabled: bool = False
    created_at: datetime


class PermissionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    module: str
    action: str
    description: str | None = None


class RoleRead(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    description: str | None = None
    base_role: str
    is_system_role: bool
    is_super_admin: bool
    permission_codes: list[str]
    user_count: int = 0


class RoleCreate(BaseModel):
    code: str = Field(min_length=2, max_length=48)
    name: str = Field(min_length=2, max_length=100)
    description: str | None = None
    base_role: str = "employee"
    permission_codes: list[str] = Field(default_factory=list)


class RoleUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = None
    base_role: str | None = None
    permission_codes: list[str] | None = None


class PermissionMatrixResponse(BaseModel):
    roles: list[RoleRead]
    permissions: list[PermissionRead]
    modules: list[str]
    actions: list[str]


# ==================== SESSIONS, LOGIN HISTORY, AUDIT ====================


class UserSessionRead(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    user_email: str
    user_name: str
    ip_address: str | None = None
    user_agent: str | None = None
    issued_at: datetime
    expires_at: datetime
    last_activity_at: datetime | None = None
    is_active: bool


class LoginHistoryRead(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID | None = None
    email: str
    success: bool
    failure_reason: str | None = None
    ip_address: str | None = None
    user_agent: str | None = None
    occurred_at: datetime


class SystemAuditLogRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    actor_user_id: uuid.UUID | None = None
    actor_email: str | None = None
    actor_role: str | None = None
    action: str
    module: str
    entity_type: str | None = None
    entity_reference: str | None = None
    ip_address: str | None = None
    result: AuditResult
    details: str | None = None
    metadata_json: dict[str, Any] | None = None
    occurred_at: datetime


class SystemAuditLogPaginatedResponse(BaseModel):
    items: list[SystemAuditLogRead]
    total: int
    page: int
    page_size: int
    total_pages: int


# ==================== RETENTION, STORAGE, HEALTH, BACKUPS ====================


class DataRetentionPolicyRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    category: str
    label: str
    retention_days: int
    auto_cleanup_enabled: bool
    legal_hold: bool
    last_cleanup_at: datetime | None = None
    last_deleted_count: int
    current_record_count: int = 0


class DataRetentionUpdateItem(BaseModel):
    category: str
    retention_days: int = Field(ge=1, le=3650)
    auto_cleanup_enabled: bool
    legal_hold: bool


class DataRetentionBulkUpdate(BaseModel):
    policies: list[DataRetentionUpdateItem]


class StorageSummaryResponse(BaseModel):
    total_storage_bytes: int
    screenshot_storage_bytes: int
    screenshot_count: int
    report_storage_bytes: int
    report_count: int
    agent_release_bytes: int
    backup_storage_bytes: int
    database_storage_bytes: int | None = None
    available_disk_bytes: int | None = None
    failed_screenshot_uploads: int
    monthly_usage: list[dict[str, Any]]
    category_breakdown: list[dict[str, Any]]


class SystemHealthResponse(BaseModel):
    checked_at: datetime
    api_status: str
    database_status: str
    database_dialect: str
    websocket_status: str
    active_ws_connections: int
    background_jobs_status: str
    storage_status: str
    email_service_status: str
    windows_agent_sync_status: str
    last_agent_sync_at: datetime | None = None
    last_successful_backup_at: datetime | None = None
    failed_background_jobs: int
    recent_errors: list[dict[str, Any]]


class BackupRecordRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    backup_code: str
    status: BackupStatus
    backup_type: str
    file_path: str | None = None
    size_bytes: int
    sha256_checksum: str | None = None
    verification_status: str
    verified_at: datetime | None = None
    restored_at: datetime | None = None
    notes: str | None = None
    created_at: datetime


class BackupCreateRequest(BaseModel):
    notes: str | None = Field(default=None, max_length=500)


class BackupRestoreRequest(BaseModel):
    confirm_restore: bool = False
