import enum

from sqlalchemy import Enum, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class DepartmentStatus(str, enum.Enum):
    ACTIVE = "active"
    INACTIVE = "inactive"


class Department(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Organizational department model."""

    __tablename__ = "departments"

    name: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    head_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    status: Mapped[DepartmentStatus] = mapped_column(
        Enum(DepartmentStatus, name="department_status", native_enum=False),
        default=DepartmentStatus.ACTIVE,
        nullable=False,
    )

    employees = relationship("Employee", back_populates="department")
