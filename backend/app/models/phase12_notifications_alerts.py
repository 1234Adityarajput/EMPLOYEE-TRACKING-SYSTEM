import enum
import uuid
from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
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
from app.models.task_management import NotificationCategory, NotificationPriority


class AlertSeverity(str, enum.Enum):
    INFO = "info"
    WARNING = "warning"
    CRITICAL = "critical"


class AlertStatus(str, enum.Enum):
    NEW = "new"
    ACKNOWLEDGED = "acknowledged"
    IN_PROGRESS = "in_progress"
    RESOLVED = "resolved"
    DISMISSED = "dismissed"


class AlertEventCategory(str, enum.Enum):
    LATE_LOGIN = "late_login"
    MISSED_LOGOUT = "missed_logout"
    LONG_IDLE = "long_idle"
    MULTIPLE_IDLE_PERIODS = "multiple_idle_periods"
    EXCESSIVE_BREAK = "excessive_break"
    INACTIVE_SESSION = "inactive_session"
    AGENT_OFFLINE = "agent_offline"
    AGENT_SYNC_STALLED = "agent_sync_stalled"
    SESSION_INTERRUPTED = "session_interrupted"
    AGENT_UNAVAILABLE = "agent_unavailable"
    DEVICE_REG_FAILED = "device_reg_failed"
    SCREENSHOT_CAPTURE_FAILED = "screenshot_capture_failed"
    SCREENSHOT_UPLOAD_FAILED = "screenshot_upload_failed"
    EARLY_LOGOUT = "early_logout"
    ATTENDANCE_MISSING = "attendance_missing"
    ATTENDANCE_HALF_DAY = "attendance_half_day"
    ATTENDANCE_ABSENT = "attendance_absent"


class NotificationFrequency(str, enum.Enum):
    INSTANT = "instant"
    HOURLY_DIGEST = "hourly_digest"
    DAILY_DIGEST = "daily_digest"


class DeliveryChannel(str, enum.Enum):
    IN_APP = "in_app"
    WEBSOCKET = "websocket"
    EMAIL = "email"


class ChannelDeliveryStatus(str, enum.Enum):
    PENDING = "pending"
    SENT = "sent"
    DELIVERED = "delivered"
    FAILED = "failed"
    RETRYING = "retrying"
    SKIPPED_UNCONFIGURED = "skipped_unconfigured"


class NotificationRecipient(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Per-recipient delivery and read tracking linked to AppNotification."""

    __tablename__ = "notification_recipients"
    __table_args__ = (
        UniqueConstraint("notification_id", "user_id", name="uq_notif_recipient_user"),
    )

    notification_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("app_notifications.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, index=True, nullable=False)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    notification = relationship("AppNotification")
    user = relationship("User")


class NotificationPreference(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """User-level notification channel, frequency, quiet-hours, and category preferences."""

    __tablename__ = "notification_preferences"
    __table_args__ = (UniqueConstraint("user_id", name="uq_notif_pref_user"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    in_app_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    email_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    frequency: Mapped[NotificationFrequency] = mapped_column(
        Enum(NotificationFrequency, name="notification_frequency", native_enum=False),
        default=NotificationFrequency.INSTANT,
        nullable=False,
    )
    quiet_hours_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    quiet_hours_start: Mapped[str | None] = mapped_column(String(8), nullable=True)  # HH:MM
    quiet_hours_end: Mapped[str | None] = mapped_column(String(8), nullable=True)  # HH:MM
    muted_categories_json: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    critical_alerts_override: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # Task & project notification triggers (configurable by managers/admins)
    task_event_config_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    user = relationship("User")


class AlertRule(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Configurable business rules evaluating tracking, idle, break, and attendance alerts."""

    __tablename__ = "alert_rules"

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    code: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    event_category: Mapped[AlertEventCategory] = mapped_column(
        Enum(AlertEventCategory, name="alert_event_category", native_enum=False),
        index=True,
        nullable=False,
    )
    trigger_condition: Mapped[str] = mapped_column(String(240), nullable=False)
    threshold_value: Mapped[float] = mapped_column(Float, default=15.0, nullable=False)
    threshold_unit: Mapped[str] = mapped_column(String(24), default="minutes", nullable=False)
    severity: Mapped[AlertSeverity] = mapped_column(
        Enum(AlertSeverity, name="alert_rule_severity", native_enum=False),
        default=AlertSeverity.WARNING,
        nullable=False,
    )
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("departments.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    employee_ids_json: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    recipient_roles_json: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    recipient_user_ids_json: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    cooldown_minutes: Mapped[int] = mapped_column(Integer, default=60, nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True, index=True, nullable=False)
    is_system_default: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    department = relationship("Department")


class AlertInstance(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Real operational alert triggered from backend tracking, attendance, or device telemetry."""

    __tablename__ = "alert_instances"

    alert_code: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    rule_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("alert_rules.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    employee_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("departments.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    device_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("employee_devices.id", ondelete="SET NULL"),
        nullable=True,
    )
    work_session_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("work_sessions.id", ondelete="SET NULL"),
        nullable=True,
    )
    category: Mapped[AlertEventCategory] = mapped_column(
        Enum(AlertEventCategory, name="alert_instance_category", native_enum=False),
        index=True,
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    severity: Mapped[AlertSeverity] = mapped_column(
        Enum(AlertSeverity, name="alert_instance_severity", native_enum=False),
        default=AlertSeverity.WARNING,
        index=True,
        nullable=False,
    )
    status: Mapped[AlertStatus] = mapped_column(
        Enum(AlertStatus, name="alert_instance_status", native_enum=False),
        default=AlertStatus.NEW,
        index=True,
        nullable=False,
    )
    triggered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    assigned_to_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    acknowledged_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    acknowledged_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    resolved_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    resolved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    dismissed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    dismissed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    dismiss_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolution_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    related_entity_type: Mapped[str | None] = mapped_column(String(60), nullable=True)
    related_entity_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    dedup_key: Mapped[str | None] = mapped_column(
        String(180), unique=True, index=True, nullable=True
    )
    metadata_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    rule = relationship("AlertRule")
    employee = relationship("Employee")
    department = relationship("Department")
    device = relationship("EmployeeDevice")
    assigned_to_user = relationship("User", foreign_keys=[assigned_to_user_id])
    assignments = relationship(
        "AlertAssignment", back_populates="alert", cascade="all, delete-orphan"
    )
    comments = relationship(
        "AlertComment", back_populates="alert", cascade="all, delete-orphan"
    )


class AlertAssignment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Assignment audit history for operational alerts."""

    __tablename__ = "alert_assignments"

    alert_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("alert_instances.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    assigned_to_user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    assigned_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    assigned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    alert = relationship("AlertInstance", back_populates="assignments")
    assigned_to_user = relationship("User", foreign_keys=[assigned_to_user_id])
    assigned_by_user = relationship("User", foreign_keys=[assigned_by_user_id])


class AlertComment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Internal investigation notes and lifecycle audit trail entries for alerts."""

    __tablename__ = "alert_comments"

    alert_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("alert_instances.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    author_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    action_type: Mapped[str] = mapped_column(
        String(32), default="comment", nullable=False
    )  # comment, acknowledged, resolved, dismissed, assigned, status_change
    comment: Mapped[str] = mapped_column(Text, nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    alert = relationship("AlertInstance", back_populates="comments")
    author_user = relationship("User")


class NotificationTemplate(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """HTML and plain-text notification/email templates with Workforce360 branding."""

    __tablename__ = "notification_templates"

    code: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    subject_template: Mapped[str] = mapped_column(String(240), nullable=False)
    html_body_template: Mapped[str] = mapped_column(Text, nullable=False)
    text_body_template: Mapped[str] = mapped_column(Text, nullable=False)
    default_priority: Mapped[NotificationPriority] = mapped_column(
        Enum(NotificationPriority, name="notif_tpl_priority", native_enum=False),
        default=NotificationPriority.INFO,
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_mandatory: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class NotificationDelivery(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Delivery audit log tracking in-app, WebSocket, and SMTP email attempts + retries."""

    __tablename__ = "notification_deliveries"

    notification_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("app_notifications.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    alert_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("alert_instances.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    template_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("notification_templates.id", ondelete="SET NULL"),
        nullable=True,
    )
    recipient_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    recipient_email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    channel: Mapped[DeliveryChannel] = mapped_column(
        Enum(DeliveryChannel, name="notification_delivery_channel", native_enum=False),
        index=True,
        nullable=False,
    )
    status: Mapped[ChannelDeliveryStatus] = mapped_column(
        Enum(ChannelDeliveryStatus, name="notification_delivery_status", native_enum=False),
        default=ChannelDeliveryStatus.PENDING,
        index=True,
        nullable=False,
    )
    attempt_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    max_attempts: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    subject: Mapped[str | None] = mapped_column(String(240), nullable=True)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    provider_response: Mapped[str | None] = mapped_column(String(240), nullable=True)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    next_retry_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    notification = relationship("AppNotification")
    recipient_user = relationship("User")
