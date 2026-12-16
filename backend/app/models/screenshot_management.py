import enum
import uuid
from datetime import date, datetime

from sqlalchemy import JSON, Boolean, Date, DateTime, Enum, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class ScreenshotUploadStatus(str, enum.Enum):
    UPLOADED = "uploaded"
    PENDING = "pending"
    FAILED = "failed"


class ScreenshotAuditAction(str, enum.Enum):
    UPLOADED = "uploaded"
    VIEWED = "viewed"
    DOWNLOADED = "downloaded"
    DELETED = "deleted"
    RETENTION_PURGED = "retention_purged"
    POLICY_CREATED = "policy_created"
    POLICY_UPDATED = "policy_updated"
    POLICY_DELETED = "policy_deleted"


class ScreenshotPolicy(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Administrator-configured screenshot capture, privacy, viewer, and retention policy."""

    __tablename__ = "screenshot_policies"

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    capture_interval_seconds: Mapped[int] = mapped_column(
        Integer, default=300, nullable=False
    )
    image_format: Mapped[str] = mapped_column(
        String(16), default="jpeg", nullable=False
    )
    image_quality: Mapped[int] = mapped_column(Integer, default=75, nullable=False)
    retention_days: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    allow_privacy_pause: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("departments.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    employee_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    work_schedule_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("work_schedules.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    viewer_roles: Mapped[list[str]] = mapped_column(
        JSON, default=lambda: ["admin"], nullable=False
    )
    effective_start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    effective_end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    updated_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    department = relationship("Department")
    employee = relationship("Employee")
    work_schedule = relationship("WorkSchedule")
    updated_by_user = relationship("User")


class ScreenshotAuditLog(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Immutable security audit trail for screenshot views, downloads, deletions, and policy updates."""

    __tablename__ = "screenshot_audit_logs"

    screenshot_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("screenshot_records.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    policy_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("screenshot_policies.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    employee_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("employees.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    actor_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    action: Mapped[ScreenshotAuditAction] = mapped_column(
        Enum(
            ScreenshotAuditAction,
            name="screenshot_audit_action",
            native_enum=False,
        ),
        index=True,
        nullable=False,
    )
    details: Mapped[str | None] = mapped_column(String(400), nullable=True)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )

    actor_user = relationship("User")
    employee = relationship("Employee")
