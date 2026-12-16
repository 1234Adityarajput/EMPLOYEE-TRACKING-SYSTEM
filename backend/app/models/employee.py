import enum
import uuid
from datetime import date

from sqlalchemy import Boolean, Date, Enum, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class EmploymentType(str, enum.Enum):
    FULL_TIME = "full_time"
    PART_TIME = "part_time"
    CONTRACT = "contract"
    INTERN = "intern"


class WorkLocation(str, enum.Enum):
    REMOTE = "remote"
    HYBRID = "hybrid"
    ONSITE = "onsite"


class EmploymentStatus(str, enum.Enum):
    ACTIVE = "active"
    PROBATION = "probation"
    ON_LEAVE = "on_leave"
    INACTIVE = "inactive"


class Employee(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Employee profile, employment metadata, and account linkage."""

    __tablename__ = "employees"

    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        unique=True,
        nullable=True,
    )
    department_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("departments.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )

    # Personal Information
    employee_code: Mapped[str] = mapped_column(
        String(40), unique=True, index=True, nullable=False
    )
    first_name: Mapped[str] = mapped_column(String(80), nullable=False)
    last_name: Mapped[str] = mapped_column(String(80), nullable=False)
    profile_photo_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    email: Mapped[str] = mapped_column(
        String(255), unique=True, index=True, nullable=False
    )
    phone_number: Mapped[str | None] = mapped_column(String(40), nullable=True)

    # Employment Information
    designation: Mapped[str] = mapped_column(String(120), nullable=False)
    employment_type: Mapped[EmploymentType] = mapped_column(
        Enum(EmploymentType, name="employment_type", native_enum=False),
        default=EmploymentType.FULL_TIME,
        nullable=False,
    )
    reporting_manager_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("employees.id", ondelete="SET NULL"),
        nullable=True,
    )
    reporting_manager_name: Mapped[str | None] = mapped_column(
        String(150), nullable=True
    )
    joining_date: Mapped[date] = mapped_column(Date, nullable=False)
    work_location: Mapped[WorkLocation] = mapped_column(
        Enum(WorkLocation, name="work_location", native_enum=False),
        default=WorkLocation.REMOTE,
        nullable=False,
    )
    employment_status: Mapped[EmploymentStatus] = mapped_column(
        Enum(EmploymentStatus, name="employment_status", native_enum=False),
        default=EmploymentStatus.ACTIVE,
        nullable=False,
    )

    # Account Information (never stores or returns passwords)
    login_email: Mapped[str] = mapped_column(
        String(255), unique=True, index=True, nullable=False
    )
    is_account_active: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )

    department = relationship("Department", back_populates="employees")
    user = relationship("User")
    reporting_manager = relationship("Employee", remote_side="Employee.id")
    work_configuration = relationship(
        "EmployeeWorkConfiguration",
        back_populates="employee",
        uselist=False,
        cascade="all, delete-orphan",
    )
    devices = relationship(
        "EmployeeDevice",
        back_populates="employee",
        cascade="all, delete-orphan",
    )
