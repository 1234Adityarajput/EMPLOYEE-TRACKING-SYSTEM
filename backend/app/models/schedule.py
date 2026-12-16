import enum
import uuid
from datetime import date, time

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    Enum,
    Float,
    ForeignKey,
    Integer,
    String,
    Time,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class ShiftType(str, enum.Enum):
    GENERAL = "general"
    MORNING = "morning"
    EVENING = "evening"
    NIGHT = "night"
    FLEXIBLE = "flexible"
    CUSTOM = "custom"


class WorkSchedule(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Configurable work schedule assignable to departments or employees."""

    __tablename__ = "work_schedules"

    name: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    working_days: Mapped[list[str]] = mapped_column(
        JSON,
        default=lambda: ["mon", "tue", "wed", "thu", "fri"],
        nullable=False,
    )
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    end_time: Mapped[time] = mapped_column(Time, nullable=False)
    daily_working_hours: Mapped[float] = mapped_column(Float, default=8.0, nullable=False)
    break_duration_minutes: Mapped[int] = mapped_column(Integer, default=45, nullable=False)
    grace_period_minutes: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), default="UTC", nullable=False)
    effective_from: Mapped[date] = mapped_column(Date, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("departments.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )

    department = relationship("Department")
    employee_assignments = relationship(
        "EmployeeScheduleAssignment",
        back_populates="work_schedule",
        cascade="all, delete-orphan",
    )


class EmployeeScheduleAssignment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Links an employee to a WorkSchedule with effective date bounds."""

    __tablename__ = "employee_schedule_assignments"

    employee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    work_schedule_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("work_schedules.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    effective_from: Mapped[date] = mapped_column(Date, nullable=False)
    effective_to: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    employee = relationship("Employee")
    work_schedule = relationship("WorkSchedule", back_populates="employee_assignments")


class Shift(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Shift definition supporting daytime and overnight (cross-midnight) shifts."""

    __tablename__ = "shifts"

    name: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    shift_code: Mapped[str | None] = mapped_column(String(32), unique=True, index=True, nullable=True)
    shift_type: Mapped[ShiftType] = mapped_column(
        Enum(ShiftType, name="shift_type", native_enum=False),
        default=ShiftType.GENERAL,
        nullable=False,
    )
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    end_time: Mapped[time] = mapped_column(Time, nullable=False)
    is_overnight: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_flexible: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    break_duration_minutes: Mapped[int] = mapped_column(Integer, default=45, nullable=False)
    grace_period_minutes: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    weekly_off_days: Mapped[list[str]] = mapped_column(
        JSON,
        default=lambda: ["sat", "sun"],
        nullable=False,
    )
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("departments.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    timezone: Mapped[str] = mapped_column(String(64), default="UTC", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    department = relationship("Department")
    employee_assignments = relationship(
        "EmployeeShiftAssignment",
        back_populates="shift",
        cascade="all, delete-orphan",
    )


class EmployeeShiftAssignment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Links an employee to an assigned Shift."""

    __tablename__ = "employee_shift_assignments"

    employee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    shift_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("shifts.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    effective_from: Mapped[date] = mapped_column(Date, nullable=False)
    effective_to: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    assigned_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    notes: Mapped[str | None] = mapped_column(String(250), nullable=True)

    employee = relationship("Employee")
    shift = relationship("Shift", back_populates="employee_assignments")
    assigned_by = relationship("User")
