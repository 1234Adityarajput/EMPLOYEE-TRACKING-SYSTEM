import enum
import uuid
from datetime import date, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class RegistrationApprovalStatus(str, enum.Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class AgentReleaseStatus(str, enum.Enum):
    DRAFT = "draft"
    PUBLISHED = "published"
    DEPRECATED = "deprecated"
    DISABLED = "disabled"


class AgentUpdateState(str, enum.Enum):
    UP_TO_DATE = "up_to_date"
    UPDATE_AVAILABLE = "update_available"
    DOWNLOADING = "downloading"
    UPDATED = "updated"
    FAILED = "failed"


class MonitoringPolicyStatus(str, enum.Enum):
    DRAFT = "draft"
    PUBLISHED = "published"
    ARCHIVED = "archived"


class AuditResult(str, enum.Enum):
    SUCCESS = "success"
    FAILURE = "failure"
    DENIED = "denied"


class BackupStatus(str, enum.Enum):
    CREATED = "created"
    VERIFIED = "verified"
    FAILED = "failed"
    RESTORED = "restored"


class Role(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Configurable system role backing the permission matrix."""

    __tablename__ = "roles"

    code: Mapped[str] = mapped_column(String(48), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    base_role: Mapped[str] = mapped_column(String(24), default="employee", nullable=False)
    is_system_role: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_super_admin: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    role_permissions = relationship(
        "RolePermission", back_populates="role", cascade="all, delete-orphan"
    )


class Permission(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Granular module/action permission definition."""

    __tablename__ = "permissions"
    __table_args__ = (UniqueConstraint("module", "action", name="uq_permission_module_action"),)

    code: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    module: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    action: Mapped[str] = mapped_column(String(32), nullable=False)
    description: Mapped[str | None] = mapped_column(String(240), nullable=True)


class RolePermission(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Assignment mapping Roles to Permissions."""

    __tablename__ = "role_permissions"
    __table_args__ = (UniqueConstraint("role_id", "permission_id", name="uq_role_permission"),)

    role_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("roles.id", ondelete="CASCADE"), index=True, nullable=False
    )
    permission_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("permissions.id", ondelete="CASCADE"), index=True, nullable=False
    )
    is_allowed: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    role = relationship("Role", back_populates="role_permissions")
    permission = relationship("Permission")


class DeviceCredential(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Revocable, hashed credential token issued to an approved Windows device."""

    __tablename__ = "device_credentials"

    employee_device_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employee_devices.id", ondelete="CASCADE"), index=True, nullable=False
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"), index=True, nullable=False
    )
    token_prefix: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True, nullable=False)
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    revoke_reason: Mapped[str | None] = mapped_column(String(240), nullable=True)

    employee_device = relationship("EmployeeDevice")
    employee = relationship("Employee")


class DeviceRegistrationRequest(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Tracks Windows tracking agent device enrollment requests and approval workflow."""

    __tablename__ = "device_registration_requests"

    employee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"), index=True, nullable=False
    )
    employee_device_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("employee_devices.id", ondelete="SET NULL"), index=True, nullable=True
    )
    device_name: Mapped[str] = mapped_column(String(150), nullable=False)
    device_identifier: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    os_name: Mapped[str] = mapped_column(String(80), nullable=False)
    os_version: Mapped[str | None] = mapped_column(String(80), nullable=True)
    agent_version: Mapped[str] = mapped_column(String(40), nullable=False)
    status: Mapped[RegistrationApprovalStatus] = mapped_column(
        Enum(RegistrationApprovalStatus, name="device_reg_req_status", native_enum=False),
        default=RegistrationApprovalStatus.PENDING,
        index=True,
        nullable=False,
    )
    is_duplicate_detected: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    requested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    reviewed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    review_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)

    employee = relationship("Employee")
    employee_device = relationship("EmployeeDevice")
    reviewed_by_user = relationship("User")


class AgentRelease(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Windows desktop tracking agent releases with integrity verification (Windows-only initial scope)."""

    __tablename__ = "agent_releases"

    version: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    platform: Mapped[str] = mapped_column(String(24), default="windows", nullable=False)
    min_os_version: Mapped[str | None] = mapped_column(String(80), nullable=True)
    status: Mapped[AgentReleaseStatus] = mapped_column(
        Enum(AgentReleaseStatus, name="agent_release_status", native_enum=False),
        default=AgentReleaseStatus.DRAFT,
        index=True,
        nullable=False,
    )
    is_stable: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    allow_auto_update: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    release_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    installer_filename: Mapped[str | None] = mapped_column(String(240), nullable=True)
    installer_storage_key: Mapped[str | None] = mapped_column(String(300), nullable=True)
    installer_size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    sha256_checksum: Mapped[str | None] = mapped_column(String(64), nullable=True)
    published_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AgentUpdateStatus(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Per-device Windows agent version and rollout update telemetry."""

    __tablename__ = "agent_update_statuses"
    __table_args__ = (UniqueConstraint("employee_device_id", name="uq_agent_update_device"),)

    employee_device_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employee_devices.id", ondelete="CASCADE"), index=True, nullable=False
    )
    release_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("agent_releases.id", ondelete="SET NULL"), nullable=True
    )
    installed_version: Mapped[str] = mapped_column(String(40), nullable=False)
    target_version: Mapped[str | None] = mapped_column(String(40), nullable=True)
    state: Mapped[AgentUpdateState] = mapped_column(
        Enum(AgentUpdateState, name="agent_update_state", native_enum=False),
        default=AgentUpdateState.UP_TO_DATE,
        index=True,
        nullable=False,
    )
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    error_message: Mapped[str | None] = mapped_column(String(300), nullable=True)

    employee_device = relationship("EmployeeDevice")
    release = relationship("AgentRelease")


class OrganizationSetting(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Singleton persisted organization profile, working defaults, regional, and auth policies."""

    __tablename__ = "organization_settings"

    organization_name: Mapped[str] = mapped_column(String(160), default="Workforce360 Enterprise", nullable=False)
    company_logo_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    official_email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    contact_number: Mapped[str | None] = mapped_column(String(48), nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    website: Mapped[str | None] = mapped_column(String(200), nullable=True)
    timezone: Mapped[str] = mapped_column(String(64), default="UTC", nullable=False)
    date_format: Mapped[str] = mapped_column(String(32), default="YYYY-MM-DD", nullable=False)
    time_format: Mapped[str] = mapped_column(String(16), default="24h", nullable=False)
    week_start_day: Mapped[str] = mapped_column(String(16), default="mon", nullable=False)

    # Working defaults
    default_working_days_json: Mapped[list[str]] = mapped_column(
        JSON, default=lambda: ["mon", "tue", "wed", "thu", "fri"], nullable=False
    )
    default_daily_hours: Mapped[float] = mapped_column(Float, default=8.0, nullable=False)
    default_shift_name: Mapped[str] = mapped_column(String(120), default="General Shift", nullable=False)
    default_break_minutes: Mapped[int] = mapped_column(Integer, default=45, nullable=False)
    default_idle_threshold_seconds: Mapped[int] = mapped_column(Integer, default=300, nullable=False)

    # Device & Authentication security rules
    require_device_approval: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    password_min_length: Mapped[int] = mapped_column(Integer, default=8, nullable=False)
    password_require_special: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    max_failed_login_attempts: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    lockout_duration_minutes: Mapped[int] = mapped_column(Integer, default=15, nullable=False)
    session_expiration_minutes: Mapped[int] = mapped_column(Integer, default=60, nullable=False)
    allow_optional_2fa: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class MonitoringPolicy(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Centralized transparent monitoring policy definition."""

    __tablename__ = "monitoring_policies"

    name: Mapped[str] = mapped_column(String(160), default="Default Enterprise WFH Policy", nullable=False)
    current_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("departments.id", ondelete="SET NULL"), index=True, nullable=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    versions = relationship(
        "MonitoringPolicyVersion", back_populates="policy", cascade="all, delete-orphan"
    )


class MonitoringPolicyVersion(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Immutable versioned monitoring policy snapshots (strictly transparent, zero covert capture)."""

    __tablename__ = "monitoring_policy_versions"

    policy_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("monitoring_policies.id", ondelete="CASCADE"), index=True, nullable=False
    )
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[MonitoringPolicyStatus] = mapped_column(
        Enum(MonitoringPolicyStatus, name="monitoring_policy_status", native_enum=False),
        default=MonitoringPolicyStatus.PUBLISHED,
        nullable=False,
    )
    effective_date: Mapped[date] = mapped_column(Date, nullable=False)

    # Session rules
    session_handling_mode: Mapped[str] = mapped_column(String(32), default="manual", nullable=False)
    session_timeout_minutes: Mapped[int] = mapped_column(Integer, default=720, nullable=False)
    missed_logout_handling: Mapped[str] = mapped_column(
        String(40), default="pending_verification", nullable=False
    )

    # Activity rules
    idle_threshold_seconds: Mapped[int] = mapped_column(Integer, default=300, nullable=False)
    app_tracking_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    domain_tracking_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Break rules
    permitted_break_minutes: Mapped[int] = mapped_column(Integer, default=60, nullable=False)
    break_categories_json: Mapped[list[str]] = mapped_column(
        JSON, default=lambda: ["lunch", "tea", "personal", "other"], nullable=False
    )
    break_alert_threshold_minutes: Mapped[int] = mapped_column(Integer, default=60, nullable=False)

    # Screenshot & Transparency guardrails
    screenshot_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    screenshot_interval_seconds: Mapped[int] = mapped_column(Integer, default=600, nullable=False)
    screenshot_retention_days: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    visible_tray_indicator_required: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    allow_private_session_exclusion: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # Explicit prohibition flags (always locked True)
    covert_monitoring_blocked: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    keylogging_blocked: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    webcam_mic_blocked: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    change_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    published_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    policy = relationship("MonitoringPolicy", back_populates="versions")


class UserSession(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Tracks authenticated user sessions + revocable session/refresh records."""

    __tablename__ = "user_sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    session_jti: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    refresh_token_hash: Mapped[str | None] = mapped_column(String(128), index=True, nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(240), nullable=True)
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    last_activity_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True, nullable=False)

    user = relationship("User")


class LoginHistory(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Immutable log of successful and failed login attempts."""

    __tablename__ = "login_history"

    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    email: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    success: Mapped[bool] = mapped_column(Boolean, index=True, nullable=False)
    failure_reason: Mapped[str | None] = mapped_column(String(160), nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(240), nullable=True)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)

    user = relationship("User")


class SecurityEvent(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Device authentication, credential revocation, lockout, and security events."""

    __tablename__ = "security_events"

    event_type: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    severity: Mapped[str] = mapped_column(String(20), default="warning", index=True, nullable=False)
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    employee_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("employees.id", ondelete="SET NULL"), index=True, nullable=True
    )
    employee_device_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("employee_devices.id", ondelete="SET NULL"), index=True, nullable=True
    )
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    metadata_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)


class SystemAuditLog(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Centralized append-only system audit log covering security, device, HR, and policy events."""

    __tablename__ = "system_audit_logs"

    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    actor_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    actor_role: Mapped[str | None] = mapped_column(String(48), nullable=True)
    action: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    module: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    entity_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    entity_reference: Mapped[str | None] = mapped_column(String(128), nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    result: Mapped[AuditResult] = mapped_column(
        Enum(AuditResult, name="system_audit_result", native_enum=False),
        default=AuditResult.SUCCESS,
        index=True,
        nullable=False,
    )
    details: Mapped[str | None] = mapped_column(Text, nullable=True)
    metadata_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)


class DataRetentionPolicy(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Configurable per-category retention rules with legal hold protection."""

    __tablename__ = "data_retention_policies"

    category: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    retention_days: Mapped[int] = mapped_column(Integer, default=180, nullable=False)
    auto_cleanup_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    legal_hold: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    last_cleanup_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_deleted_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class StorageRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Tracks storage telemetry snapshots across screenshots, reports, and database artifacts."""

    __tablename__ = "storage_records"

    category: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    file_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    storage_backend: Mapped[str] = mapped_column(String(48), default="local_secure_fs", nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)


class BackupRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Database backup metadata, integrity checksums, verification status, and recovery log."""

    __tablename__ = "backup_records"

    backup_code: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    status: Mapped[BackupStatus] = mapped_column(
        Enum(BackupStatus, name="backup_record_status", native_enum=False),
        default=BackupStatus.CREATED,
        index=True,
        nullable=False,
    )
    backup_type: Mapped[str] = mapped_column(String(32), default="snapshot_json", nullable=False)
    file_path: Mapped[str | None] = mapped_column(String(300), nullable=True)
    size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    sha256_checksum: Mapped[str | None] = mapped_column(String(64), nullable=True)
    verification_status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    restored_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
