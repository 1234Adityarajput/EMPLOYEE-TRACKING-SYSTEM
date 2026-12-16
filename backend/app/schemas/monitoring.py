import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.models.employee_device import (
    EmployeeDeviceConnectionStatus,
    EmployeeDeviceRegistrationStatus,
)
from app.models.monitoring import ActivityEventType, LiveWorkStatus
from app.models.work_session import SessionStatus


class MonitoringKpiOverview(BaseModel):
    total_employees: int
    currently_active: int
    currently_idle: int
    on_break: int
    offline_employees: int
    not_started_employees: int
    active_work_sessions: int
    active_pct: float
    idle_pct: float
    break_pct: float
    offline_pct: float
    heartbeat_timeout_seconds: int
    default_idle_threshold_seconds: int
    last_synced_at: datetime


class LiveEmployeeDeviceInfo(BaseModel):
    id: uuid.UUID
    device_name: str
    device_identifier: str
    os_name: str
    os_version: str | None
    agent_version: str
    connection_status: EmployeeDeviceConnectionStatus
    registration_status: EmployeeDeviceRegistrationStatus
    last_seen_at: datetime | None
    is_demo: bool


class LiveEmployeeBoardItem(BaseModel):
    employee_id: uuid.UUID
    employee_code: str
    full_name: str
    email: str
    profile_photo_url: str | None
    department_id: uuid.UUID
    department_name: str
    designation: str
    status: LiveWorkStatus
    current_session_id: uuid.UUID | None
    session_status: SessionStatus | None
    session_started_at: datetime | None
    total_session_seconds: int
    active_seconds: int
    idle_seconds: int
    break_seconds: int
    device: LiveEmployeeDeviceInfo | None
    last_activity_at: datetime | None
    last_heartbeat_at: datetime | None
    current_application: str | None
    idle_threshold_seconds: int


class LiveEmployeeBoardResponse(BaseModel):
    items: list[LiveEmployeeBoardItem]
    overview: MonitoringKpiOverview
    total: int
    page: int
    page_size: int
    total_pages: int


class ActivityEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    employee_id: uuid.UUID
    work_session_id: uuid.UUID | None
    employee_device_id: uuid.UUID | None
    event_type: ActivityEventType
    occurred_at: datetime
    duration_seconds: int
    idle_seconds: int
    application_name: str | None
    metadata_json: dict[str, Any] | None


class RecentApplicationActivityRead(BaseModel):
    application_name: str
    usage_duration_seconds: int
    last_activity_at: datetime
    events_count: int


class WorkSessionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    employee_id: uuid.UUID | None
    employee_name: str | None = None
    employee_code: str | None = None
    employee_device_id: uuid.UUID | None
    device_name: str | None = None
    status: SessionStatus
    started_at: datetime
    ended_at: datetime | None
    last_activity_at: datetime | None
    break_started_at: datetime | None
    active_seconds: int
    idle_seconds: int
    break_seconds: int
    total_duration_seconds: int = 0


class LiveEmployeeDetailResponse(BaseModel):
    employee: LiveEmployeeBoardItem
    current_session: WorkSessionRead | None
    timeline: list[ActivityEventRead]
    recent_applications: list[RecentApplicationActivityRead]


class SessionHistoryResponse(BaseModel):
    items: list[WorkSessionRead]
    total: int
    page: int
    page_size: int
    total_pages: int


class SessionStartRequest(BaseModel):
    device_id: uuid.UUID | None = None
    device_identifier: str | None = Field(default=None, max_length=128)
    application_name: str | None = Field(default=None, max_length=150)


class SessionActionRequest(BaseModel):
    session_id: uuid.UUID | None = None
    device_identifier: str | None = Field(default=None, max_length=128)
    break_type: str | None = Field(default="lunch", max_length=32)
    reason: str | None = Field(default=None, max_length=250)
    client_event_id: str | None = Field(default=None, max_length=80)


class AgentHeartbeatRequest(BaseModel):
    device_id: uuid.UUID | None = None
    device_identifier: str | None = Field(default=None, max_length=128)
    employee_id: uuid.UUID | None = None
    agent_version: str = Field(default="0.1.0", min_length=1, max_length=40)
    timestamp: datetime | None = None
    current_session_id: uuid.UUID | None = None
    connection_status: EmployeeDeviceConnectionStatus = (
        EmployeeDeviceConnectionStatus.CONNECTED
    )
    current_application: str | None = Field(default=None, max_length=150)


class AgentHeartbeatResponse(BaseModel):
    ok: bool
    employee_id: uuid.UUID
    device_id: uuid.UUID
    live_status: LiveWorkStatus
    connection_status: EmployeeDeviceConnectionStatus
    heartbeat_at: datetime


class AgentActivityEventRequest(BaseModel):
    device_id: uuid.UUID | None = None
    device_identifier: str | None = Field(default=None, max_length=128)
    employee_id: uuid.UUID | None = None
    session_id: uuid.UUID | None = None
    event_type: ActivityEventType
    occurred_at: datetime | None = None
    duration_seconds: int = Field(default=0, ge=0, le=86400)
    idle_seconds: int = Field(default=0, ge=0, le=86400)
    application_name: str | None = Field(default=None, max_length=150)
    metadata: dict[str, Any] | None = None
    client_event_id: str | None = Field(default=None, max_length=80)


class AgentActivityEventResponse(BaseModel):
    event: ActivityEventRead
    live_status: LiveWorkStatus
    session_status: SessionStatus | None
