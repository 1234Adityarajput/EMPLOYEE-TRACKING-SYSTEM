import enum
import uuid

from sqlalchemy import Enum, Float, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class TrackingPolicy(str, enum.Enum):
    STANDARD = "standard"
    STRICT_WFH = "strict_wfh"
    FLEXIBLE = "flexible"
    DISABLED = "disabled"


class EmployeeWorkConfiguration(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Per-employee work schedule, timezone, and monitoring policy."""

    __tablename__ = "employee_work_configurations"

    employee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )
    work_schedule: Mapped[str] = mapped_column(
        String(100), default="Mon-Fri · 09:00 - 18:00", nullable=False
    )
    daily_working_hours: Mapped[float] = mapped_column(
        Float, default=8.0, nullable=False
    )
    timezone: Mapped[str] = mapped_column(String(64), default="UTC", nullable=False)
    tracking_policy: Mapped[TrackingPolicy] = mapped_column(
        Enum(TrackingPolicy, name="tracking_policy", native_enum=False),
        default=TrackingPolicy.STANDARD,
        nullable=False,
    )

    employee = relationship("Employee", back_populates="work_configuration")
