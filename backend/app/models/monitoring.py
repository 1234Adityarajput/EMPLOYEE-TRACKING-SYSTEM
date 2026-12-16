import enum
import uuid
from datetime import datetime

from sqlalchemy import JSON, DateTime, Enum, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.models.employee_device import EmployeeDeviceConnectionStatus


class LiveWorkStatus(str, enum.Enum):
    ACTIVE = "active"
    IDLE = "idle"
    ON_BREAK = "on_break"
    OFFLINE = "offline"
    NOT_STARTED = "not_started"


class ActivityEventType(str, enum.Enum):
    USER_ACTIVE = "USER_ACTIVE"
    USER_IDLE = "USER_IDLE"
    BREAK_STARTED = "BREAK_STARTED"
    BREAK_ENDED = "BREAK_ENDED"
    HEARTBEAT = "HEARTBEAT"
    SESSION_STARTED = "SESSION_STARTED"
    SESSION_ENDED = "SESSION_ENDED"
    DEVICE_CONNECTED = "DEVICE_CONNECTED"
    DEVICE_DISCONNECTED = "DEVICE_DISCONNECTED"


class ActivityEvent(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Auditable activity and session lifecycle signal from registered desktop agents."""

    __tablename__ = "activity_events"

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
        index=True,
        nullable=True,
    )
    event_type: Mapped[ActivityEventType] = mapped_column(
        Enum(ActivityEventType, name="activity_event_type", native_enum=False),
        index=True,
        nullable=False,
    )
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        index=True,
        nullable=False,
    )
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    idle_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    application_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    metadata_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    client_event_id: Mapped[str | None] = mapped_column(
        String(80), unique=True, index=True, nullable=True
    )

    employee = relationship("Employee")
    work_session = relationship("WorkSession")
    employee_device = relationship("EmployeeDevice")


class DeviceHeartbeat(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Periodic desktop agent heartbeat log."""

    __tablename__ = "device_heartbeats"

    employee_device_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employee_devices.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    work_session_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("work_sessions.id", ondelete="SET NULL"),
        nullable=True,
    )
    agent_version: Mapped[str] = mapped_column(String(40), nullable=False)
    connection_status: Mapped[EmployeeDeviceConnectionStatus] = mapped_column(
        Enum(
            EmployeeDeviceConnectionStatus,
            name="heartbeat_connection_status",
            native_enum=False,
        ),
        default=EmployeeDeviceConnectionStatus.CONNECTED,
        nullable=False,
    )
    heartbeat_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        index=True,
        nullable=False,
    )

    employee_device = relationship("EmployeeDevice")
    employee = relationship("Employee")


class EmployeeLiveStatus(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Materialized live monitoring status per employee."""

    __tablename__ = "employee_live_statuses"

    employee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )
    current_session_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("work_sessions.id", ondelete="SET NULL"),
        nullable=True,
    )
    current_device_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("employee_devices.id", ondelete="SET NULL"),
        nullable=True,
    )
    status: Mapped[LiveWorkStatus] = mapped_column(
        Enum(LiveWorkStatus, name="live_work_status", native_enum=False),
        default=LiveWorkStatus.NOT_STARTED,
        index=True,
        nullable=False,
    )
    session_started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_activity_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_heartbeat_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    active_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    idle_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    break_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    current_application: Mapped[str | None] = mapped_column(
        String(150), nullable=True
    )

    employee = relationship("Employee")
    current_session = relationship("WorkSession")
    current_device = relationship("EmployeeDevice")
