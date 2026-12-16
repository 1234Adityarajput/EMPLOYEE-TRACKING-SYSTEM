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
from app.models.attendance import AttendanceStatus, LeaveType


class CorrectionRequestType(str, enum.Enum):
    MISSING_LOGIN = "missing_login"
    MISSING_LOGOUT = "missing_logout"
    INCORRECT_DURATION = "incorrect_duration"
    INCORRECT_STATUS = "incorrect_status"
    MISSED_BREAK = "missed_break"
    OTHER = "other"


class CorrectionStatus(str, enum.Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class AttendancePolicy(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Configurable organization, department, or shift-level attendance rules."""

    __tablename__ = "attendance_policies"

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("departments.id", ondelete="CASCADE"), index=True, nullable=True
    )
    shift_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("shifts.id", ondelete="CASCADE"), index=True, nullable=True
    )
    standard_daily_hours: Mapped[float] = mapped_column(Float, default=8.0, nullable=False)
    login_grace_minutes: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    late_threshold_minutes: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    half_day_threshold_hours: Mapped[float] = mapped_column(Float, default=4.5, nullable=False)
    early_logout_threshold_minutes: Mapped[int] = mapped_column(Integer, default=15, nullable=False)
    overtime_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    overtime_threshold_hours: Mapped[float] = mapped_column(Float, default=8.5, nullable=False)
    min_working_hours_for_present: Mapped[float] = mapped_column(Float, default=6.0, nullable=False)
    weekly_off_days: Mapped[list[str]] = mapped_column(
        JSON, default=lambda: ["sat", "sun"], nullable=False
    )
    holiday_handling: Mapped[str] = mapped_column(
        String(40), default="exclude_from_working", nullable=False
    )
    calculation_method: Mapped[str] = mapped_column(
        String(40), default="tracked_session_time", nullable=False
    )
    missing_logout_handling: Mapped[str] = mapped_column(
        String(40), default="pending_verification", nullable=False
    )
    late_login_alert_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True, nullable=False)
    updated_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    department = relationship("Department")
    shift = relationship("Shift")
    updated_by = relationship("User")


class WeeklyOffConfiguration(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Configurable weekly-off policy per organization, department, or employee."""

    __tablename__ = "weekly_off_configurations"

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("departments.id", ondelete="CASCADE"), index=True, nullable=True
    )
    employee_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"), index=True, nullable=True
    )
    weekly_off_days: Mapped[list[str]] = mapped_column(
        JSON, default=lambda: ["sat", "sun"], nullable=False
    )
    alternate_saturdays: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    effective_from: Mapped[date] = mapped_column(Date, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True, nullable=False)

    department = relationship("Department")
    employee = relationship("Employee")


class LeaveTypeConfig(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Configurable leave type catalog with allocation and carry-forward rules."""

    __tablename__ = "leave_types"

    code: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    annual_allocation: Mapped[float] = mapped_column(Float, default=12.0, nullable=False)
    carry_forward_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    max_carry_forward_days: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    is_paid: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True, index=True, nullable=False)
    min_duration_days: Mapped[float] = mapped_column(Float, default=0.5, nullable=False)
    max_duration_days: Mapped[float] = mapped_column(Float, default=30.0, nullable=False)
    requires_document: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    legacy_enum: Mapped[LeaveType | None] = mapped_column(
        Enum(LeaveType, name="leave_type_config_enum", native_enum=False),
        nullable=True,
    )


class LeaveBalance(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Annual employee leave balance tracking per leave type."""

    __tablename__ = "leave_balances"
    __table_args__ = (
        UniqueConstraint(
            "employee_id",
            "leave_type_id",
            "year",
            name="uq_leave_balance_emp_type_year",
        ),
    )

    employee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"), index=True, nullable=False
    )
    leave_type_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("leave_types.id", ondelete="CASCADE"), index=True, nullable=False
    )
    year: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    allocated_days: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    carried_forward_days: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    used_days: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    pending_days: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    employee = relationship("Employee")
    leave_type = relationship("LeaveTypeConfig")


class LeaveApproval(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Immutable audit trail of leave application submissions, approvals, rejections, and cancellations."""

    __tablename__ = "leave_approvals"

    leave_request_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("leave_requests.id", ondelete="CASCADE"), index=True, nullable=False
    )
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    actor_name: Mapped[str] = mapped_column(String(150), nullable=False)
    action: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    comments: Mapped[str | None] = mapped_column(Text, nullable=True)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )

    leave_request = relationship("LeaveRequest", back_populates="approvals")
    actor_user = relationship("User")


class AttendanceCorrectionRequest(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Employee attendance regularization request preserving original and corrected snapshots."""

    __tablename__ = "attendance_correction_requests"

    employee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"), index=True, nullable=False
    )
    attendance_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("attendances.id", ondelete="SET NULL"), index=True, nullable=True
    )
    attendance_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    request_type: Mapped[CorrectionRequestType] = mapped_column(
        Enum(CorrectionRequestType, name="correction_request_type", native_enum=False),
        nullable=False,
    )
    requested_check_in_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    requested_check_out_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    requested_status: Mapped[AttendanceStatus | None] = mapped_column(
        Enum(AttendanceStatus, name="correction_requested_status", native_enum=False),
        nullable=True,
    )
    requested_break_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    attachment_key: Mapped[str | None] = mapped_column(String(500), nullable=True)
    attachment_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    status: Mapped[CorrectionStatus] = mapped_column(
        Enum(CorrectionStatus, name="correction_status", native_enum=False),
        default=CorrectionStatus.PENDING,
        index=True,
        nullable=False,
    )
    original_snapshot_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    corrected_snapshot_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    reviewed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewer_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    review_comments: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    employee = relationship("Employee")
    attendance = relationship("Attendance")
    reviewed_by = relationship("User")


class AttendanceAuditLog(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Immutable audit log for attendance regularizations, policy changes, and shift assignments."""

    __tablename__ = "attendance_audit_logs"

    attendance_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("attendances.id", ondelete="SET NULL"), index=True, nullable=True
    )
    correction_request_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("attendance_correction_requests.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    employee_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("employees.id", ondelete="SET NULL"), index=True, nullable=True
    )
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    actor_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    action: Mapped[str] = mapped_column(String(60), index=True, nullable=False)
    original_data_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    new_data_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    details: Mapped[str | None] = mapped_column(String(400), nullable=True)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )

    actor_user = relationship("User")
    employee = relationship("Employee")
