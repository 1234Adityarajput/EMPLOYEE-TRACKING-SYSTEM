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
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class ReportCategory(str, enum.Enum):
    WORKING_HOURS = "working_hours"
    ATTENDANCE = "attendance"
    ACTIVE_IDLE = "active_idle"
    BREAK_MANAGEMENT = "break_management"
    APPLICATION_USAGE = "application_usage"
    WEBSITE_USAGE = "website_usage"
    PRODUCTIVITY_ANALYTICS = "productivity_analytics"
    TASK_PERFORMANCE = "task_performance"
    PROJECT_PERFORMANCE = "project_performance"
    DEPARTMENT_ANALYTICS = "department_analytics"


class ReportFormat(str, enum.Enum):
    PDF = "pdf"
    XLSX = "xlsx"
    CSV = "csv"


class ReportStatus(str, enum.Enum):
    PENDING = "pending"
    COMPLETED = "completed"
    FAILED = "failed"


class ScheduleFrequency(str, enum.Enum):
    DAILY = "daily"
    WEEKLY = "weekly"
    MONTHLY = "monthly"


class DeliveryStatus(str, enum.Enum):
    PENDING = "pending"
    SENT = "sent"
    FAILED = "failed"
    UNCONFIGURED = "unconfigured"


class ProductivityRuleConfig(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Configurable business rules for the centralized Productivity Calculation Engine."""

    __tablename__ = "productivity_rule_configs"

    name: Mapped[str] = mapped_column(String(120), default="Organization Default", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True, nullable=False)
    include_unclassified_in_denominator: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    exclude_idle_from_working_time: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    exclude_breaks_from_working_time: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )
    min_session_seconds_for_validity: Mapped[int] = mapped_column(
        Integer, default=60, nullable=False
    )
    default_daily_target_hours: Mapped[float] = mapped_column(
        Float, default=8.0, nullable=False
    )
    updated_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    updated_by_user = relationship("User")


class ScheduledReport(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Recurring scheduled report configuration for automated generation and SMTP delivery."""

    __tablename__ = "scheduled_reports"

    report_name: Mapped[str] = mapped_column(String(180), nullable=False)
    report_category: Mapped[ReportCategory] = mapped_column(
        Enum(ReportCategory, name="scheduled_report_category", native_enum=False),
        index=True,
        nullable=False,
    )
    date_range_rule: Mapped[str] = mapped_column(
        String(40), default="last_7_days", nullable=False
    )
    frequency: Mapped[ScheduleFrequency] = mapped_column(
        Enum(ScheduleFrequency, name="schedule_frequency", native_enum=False),
        index=True,
        nullable=False,
    )
    export_format: Mapped[ReportFormat] = mapped_column(
        Enum(ReportFormat, name="scheduled_report_format", native_enum=False),
        default=ReportFormat.PDF,
        nullable=False,
    )
    recipients: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    filters_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True, index=True, nullable=False)
    next_run_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    last_run_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_delivery_status: Mapped[str | None] = mapped_column(String(60), nullable=True)
    last_report_id: Mapped[uuid.UUID | None] = mapped_column(nullable=True)
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )

    created_by_user = relationship("User")
    deliveries = relationship(
        "ReportDelivery", back_populates="scheduled_report", cascade="all, delete-orphan"
    )


class GeneratedReport(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Persisted metadata and secure file reference for generated Phase 10 reports."""

    __tablename__ = "generated_reports"
    __table_args__ = (
        Index("ix_generated_reports_user_date", "generated_by_user_id", "generated_at"),
        Index("ix_generated_reports_cat_date", "report_category", "generated_at"),
    )

    report_name: Mapped[str] = mapped_column(String(180), nullable=False)
    report_category: Mapped[ReportCategory] = mapped_column(
        Enum(ReportCategory, name="generated_report_category", native_enum=False),
        index=True,
        nullable=False,
    )
    file_format: Mapped[ReportFormat] = mapped_column(
        Enum(ReportFormat, name="generated_report_format", native_enum=False),
        nullable=False,
    )
    date_range_preset: Mapped[str] = mapped_column(String(40), default="30d", nullable=False)
    start_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    filters_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    summary_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    storage_key: Mapped[str | None] = mapped_column(String(500), nullable=True)
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    status: Mapped[ReportStatus] = mapped_column(
        Enum(ReportStatus, name="generated_report_status", native_enum=False),
        default=ReportStatus.COMPLETED,
        index=True,
        nullable=False,
    )
    error_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    generated_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    generated_by_name: Mapped[str] = mapped_column(String(150), nullable=False)
    generated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    scheduled_report_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("scheduled_reports.id", ondelete="SET NULL"), index=True, nullable=True
    )

    generated_by_user = relationship("User")
    scheduled_report = relationship("ScheduledReport")


class ReportDelivery(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Email delivery log for scheduled report runs."""

    __tablename__ = "report_deliveries"

    scheduled_report_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("scheduled_reports.id", ondelete="CASCADE"), index=True, nullable=False
    )
    generated_report_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("generated_reports.id", ondelete="SET NULL"), index=True, nullable=True
    )
    recipients: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    status: Mapped[DeliveryStatus] = mapped_column(
        Enum(DeliveryStatus, name="report_delivery_status", native_enum=False),
        default=DeliveryStatus.PENDING,
        index=True,
        nullable=False,
    )
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    attempted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    delivered_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    scheduled_report = relationship("ScheduledReport", back_populates="deliveries")
    generated_report = relationship("GeneratedReport")


class ReportAuditLog(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Immutable audit trail for report generation, previews, downloads, and deletions."""

    __tablename__ = "report_audit_logs"

    report_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("generated_reports.id", ondelete="SET NULL"), index=True, nullable=True
    )
    scheduled_report_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("scheduled_reports.id", ondelete="SET NULL"), index=True, nullable=True
    )
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    actor_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    action: Mapped[str] = mapped_column(String(60), index=True, nullable=False)
    details: Mapped[str | None] = mapped_column(String(400), nullable=True)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )

    actor_user = relationship("User")
