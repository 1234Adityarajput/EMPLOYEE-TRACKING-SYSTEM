import enum
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.models.screenshot_management import ScreenshotUploadStatus


class BreakType(str, enum.Enum):
    LUNCH = "lunch"
    TEA = "tea"
    PERSONAL = "personal"
    OTHER = "other"


class ApplicationCategory(str, enum.Enum):
    PRODUCTIVE = "productive"
    NEUTRAL = "neutral"
    UNPRODUCTIVE = "unproductive"
    UNCLASSIFIED = "unclassified"


class WorkBreak(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Authorized break period linked to an employee work session."""

    __tablename__ = "work_breaks"

    employee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    work_session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("work_sessions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    employee_device_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("employee_devices.id", ondelete="SET NULL"),
        nullable=True,
    )
    break_type: Mapped[BreakType] = mapped_column(
        Enum(BreakType, name="work_break_type", native_enum=False),
        default=BreakType.LUNCH,
        nullable=False,
    )
    reason: Mapped[str | None] = mapped_column(String(250), nullable=True)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    ended_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    client_event_id: Mapped[str | None] = mapped_column(
        String(80), unique=True, index=True, nullable=True
    )

    employee = relationship("Employee")
    work_session = relationship("WorkSession")
    employee_device = relationship("EmployeeDevice")


class ApplicationUsageLog(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Foreground application usage record submitted by registered desktop agents."""

    __tablename__ = "application_usage_logs"

    employee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    work_session_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("work_sessions.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    employee_device_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("employee_devices.id", ondelete="SET NULL"),
        nullable=True,
    )
    application_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("applications.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    process_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_idle_excluded: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    application_name: Mapped[str] = mapped_column(String(150), index=True, nullable=False)
    executable_name: Mapped[str] = mapped_column(String(150), nullable=False)
    category: Mapped[ApplicationCategory] = mapped_column(
        Enum(ApplicationCategory, name="application_category", native_enum=False),
        default=ApplicationCategory.UNCLASSIFIED,
        nullable=False,
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    ended_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    client_event_id: Mapped[str | None] = mapped_column(
        String(80), unique=True, index=True, nullable=True
    )

    employee = relationship("Employee")
    work_session = relationship("WorkSession")
    employee_device = relationship("EmployeeDevice")
    application = relationship("Application")


class ScreenshotRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Metadata for policy-controlled screenshots uploaded by desktop agents."""

    __tablename__ = "screenshot_records"

    employee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    work_session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("work_sessions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    employee_device_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("employee_devices.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    policy_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("screenshot_policies.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    captured_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    file_path: Mapped[str] = mapped_column(String(500), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    content_type: Mapped[str] = mapped_column(String(80), default="image/png", nullable=False)
    image_format: Mapped[str] = mapped_column(String(16), default="png", nullable=False)
    image_width: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    image_height: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    upload_status: Mapped[ScreenshotUploadStatus] = mapped_column(
        Enum(
            ScreenshotUploadStatus,
            name="screenshot_upload_status",
            native_enum=False,
        ),
        default=ScreenshotUploadStatus.UPLOADED,
        index=True,
        nullable=False,
    )
    failure_reason: Mapped[str | None] = mapped_column(String(250), nullable=True)
    retention_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), index=True, nullable=True
    )
    active_application: Mapped[str | None] = mapped_column(String(150), nullable=True)
    is_privacy_paused: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    client_event_id: Mapped[str | None] = mapped_column(
        String(80), unique=True, index=True, nullable=True
    )

    employee = relationship("Employee")
    work_session = relationship("WorkSession")
    employee_device = relationship("EmployeeDevice")
