import enum
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class EmployeeDeviceConnectionStatus(str, enum.Enum):
    CONNECTED = "connected"
    IDLE = "idle"
    OFFLINE = "offline"


class EmployeeDeviceRegistrationStatus(str, enum.Enum):
    ACTIVE = "active"
    PENDING = "pending"
    REVOKED = "revoked"
    DISABLED = "disabled"
    REJECTED = "rejected"


class EmployeeDevice(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Registered workstation/device assigned to an employee."""

    __tablename__ = "employee_devices"

    employee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    device_name: Mapped[str] = mapped_column(String(150), nullable=False)
    device_identifier: Mapped[str] = mapped_column(
        String(128), unique=True, index=True, nullable=False
    )
    os_name: Mapped[str] = mapped_column(String(80), nullable=False)
    os_version: Mapped[str | None] = mapped_column(String(80), nullable=True)
    agent_version: Mapped[str] = mapped_column(
        String(40), default="0.1.0", nullable=False
    )
    last_seen_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_sync_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    registered_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    update_required: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    approved_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    approved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    rejected_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    connection_status: Mapped[EmployeeDeviceConnectionStatus] = mapped_column(
        Enum(
            EmployeeDeviceConnectionStatus,
            name="employee_device_connection_status",
            native_enum=False,
        ),
        default=EmployeeDeviceConnectionStatus.OFFLINE,
        nullable=False,
    )
    registration_status: Mapped[EmployeeDeviceRegistrationStatus] = mapped_column(
        Enum(
            EmployeeDeviceRegistrationStatus,
            name="employee_device_registration_status",
            native_enum=False,
        ),
        default=EmployeeDeviceRegistrationStatus.ACTIVE,
        nullable=False,
    )
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    employee = relationship("Employee", back_populates="devices")
