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


class AttendanceStatus(str, enum.Enum):
    PRESENT = "present"
    ABSENT = "absent"
    LATE = "late"
    HALF_DAY = "half_day"
    ON_LEAVE = "on_leave"
    HOLIDAY = "holiday"
    WEEKLY_OFF = "weekly_off"
    PENDING_VERIFICATION = "pending_verification"


class HolidayType(str, enum.Enum):
    PUBLIC = "public"
    COMPANY = "company"
    REGIONAL = "regional"
    OPTIONAL = "optional"


class LeaveType(str, enum.Enum):
    CASUAL = "casual"
    SICK = "sick"
    EARNED = "earned"
    PAID = "paid"
    UNPAID = "unpaid"
    EMERGENCY = "emergency"
    OTHER = "other"


class LeaveApprovalStatus(str, enum.Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    INFO_REQUESTED = "info_requested"
    CANCELLED = "cancelled"


class Attendance(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Calculated daily attendance record per employee (unique on employee_id + attendance_date)."""

    __tablename__ = "attendances"
    __table_args__ = (
        UniqueConstraint(
            "employee_id",
            "attendance_date",
            name="uq_attendances_employee_date",
        ),
    )

    employee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    attendance_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    check_in_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    check_out_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    total_working_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    active_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    idle_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    break_duration_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    late_duration_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    early_departure_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    status: Mapped[AttendanceStatus] = mapped_column(
        Enum(AttendanceStatus, name="attendance_status", native_enum=False),
        default=AttendanceStatus.PRESENT,
        nullable=False,
    )
    schedule_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    shift_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    is_overnight: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_regularized: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    employee = relationship("Employee")


class Holiday(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Organization, department, or employee-scoped holiday definition."""

    __tablename__ = "holidays"

    name: Mapped[str] = mapped_column(String(150), nullable=False)
    holiday_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    holiday_type: Mapped[HolidayType] = mapped_column(
        Enum(HolidayType, name="holiday_type", native_enum=False),
        default=HolidayType.PUBLIC,
        nullable=False,
    )
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("departments.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    applicable_employee_ids: Mapped[list[str] | None] = mapped_column(
        JSON, nullable=True
    )

    department = relationship("Department")


class LeaveRequest(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Employee leave request with admin approval workflow."""

    __tablename__ = "leave_requests"

    employee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    leave_type: Mapped[LeaveType] = mapped_column(
        Enum(LeaveType, name="leave_type", native_enum=False),
        nullable=False,
    )
    leave_type_config_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("leave_types.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    start_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    number_of_days: Mapped[float] = mapped_column(Float, nullable=False)
    is_half_day: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    half_day_session: Mapped[str | None] = mapped_column(String(20), nullable=True)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    attachment_key: Mapped[str | None] = mapped_column(String(500), nullable=True)
    attachment_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    request_date: Mapped[date] = mapped_column(Date, nullable=False)
    approval_status: Mapped[LeaveApprovalStatus] = mapped_column(
        Enum(LeaveApprovalStatus, name="leave_approval_status", native_enum=False),
        default=LeaveApprovalStatus.PENDING,
        index=True,
        nullable=False,
    )
    admin_comments: Mapped[str | None] = mapped_column(Text, nullable=True)
    info_requested_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    employee = relationship("Employee")
    reviewed_by = relationship("User")
    leave_type_config = relationship("LeaveTypeConfig")
    approvals = relationship(
        "LeaveApproval",
        back_populates="leave_request",
        cascade="all, delete-orphan",
    )
