import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.models.agent_tracking import ApplicationCategory, BreakType
from app.models.employee_device import (
    EmployeeDeviceConnectionStatus,
    EmployeeDeviceRegistrationStatus,
)
from app.models.employee_work_config import TrackingPolicy
from app.models.monitoring import ActivityEventType, LiveWorkStatus
from app.models.screenshot_management import ScreenshotUploadStatus
from app.models.work_session import SessionStatus


class AgentDeviceRegisterRequest(BaseModel):
    device_identifier: str = Field(min_length=3, max_length=128)
    device_name: str = Field(min_length=1, max_length=120)
    os_name: str = Field(default="Windows", min_length=1, max_length=60)
    os_version: str | None = Field(default=None, max_length=80)
    agent_version: str = Field(default="0.1.0", min_length=1, max_length=40)


class AgentDeviceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    employee_id: uuid.UUID
    device_name: str
    device_identifier: str
    os_name: str
    os_version: str | None
    agent_version: str
    connection_status: EmployeeDeviceConnectionStatus
    registration_status: EmployeeDeviceRegistrationStatus
    last_seen_at: datetime | None


class AgentTrackingPolicyResponse(BaseModel):
    employee_id: uuid.UUID
    employee_code: str
    full_name: str
    email: str
    department_name: str
    tracking_policy: TrackingPolicy
    work_schedule: str
    assigned_shift: str = "General Shift"
    daily_working_hours: float
    break_allowance_minutes: int = 60
    session_timeout_minutes: int = 600
    missed_logout_handling: str = "flag_and_cap_shift"
    timezone: str
    idle_threshold_seconds: int
    heartbeat_interval_seconds: int
    heartbeat_timeout_seconds: int
    screenshots_enabled: bool
    screenshot_interval_seconds: int
    screenshot_image_format: str = "jpeg"
    screenshot_image_quality: int = 75
    screenshot_policy_id: uuid.UUID | None = None
    allow_privacy_pause: bool
    excluded_app_keywords: list[str]
    app_classifications: dict[str, str]
    website_classifications: dict[str, str] = Field(default_factory=dict)
    track_websites: bool = True


class WorkBreakRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    employee_id: uuid.UUID
    work_session_id: uuid.UUID
    break_type: BreakType
    reason: str | None
    started_at: datetime
    ended_at: datetime | None
    duration_seconds: int


class ApplicationUsageItem(BaseModel):
    application_name: str = Field(min_length=1, max_length=150)
    executable_name: str = Field(min_length=1, max_length=150)
    process_id: int | None = Field(default=None, ge=0)
    is_idle_excluded: bool = False
    started_at: datetime
    ended_at: datetime
    duration_seconds: int = Field(ge=0, le=86400)
    client_event_id: str | None = Field(default=None, max_length=80)


class ApplicationUsageBatchRequest(BaseModel):
    device_id: uuid.UUID | None = None
    device_identifier: str | None = Field(default=None, max_length=128)
    session_id: uuid.UUID | None = None
    items: list[ApplicationUsageItem] = Field(min_length=1, max_length=200)


class ApplicationUsageBatchResponse(BaseModel):
    saved_count: int
    deduplicated_count: int
    classifications: dict[str, ApplicationCategory]


class WebsiteUsageItem(BaseModel):
    domain: str = Field(min_length=1, max_length=255)
    browser_name: str = Field(min_length=1, max_length=100)
    browser_executable: str = Field(min_length=1, max_length=150)
    started_at: datetime
    ended_at: datetime
    duration_seconds: int = Field(ge=0, le=86400)
    client_event_id: str | None = Field(default=None, max_length=80)


class WebsiteUsageBatchRequest(BaseModel):
    device_id: uuid.UUID | None = None
    device_identifier: str | None = Field(default=None, max_length=128)
    session_id: uuid.UUID | None = None
    items: list[WebsiteUsageItem] = Field(min_length=1, max_length=200)


class WebsiteUsageBatchResponse(BaseModel):
    saved_count: int
    deduplicated_count: int
    classifications: dict[str, ApplicationCategory]


class AgentSyncEventItem(BaseModel):
    client_event_id: str = Field(min_length=4, max_length=80)
    event_type: ActivityEventType
    occurred_at: datetime
    session_id: uuid.UUID | None = None
    duration_seconds: int = Field(default=0, ge=0, le=86400)
    idle_seconds: int = Field(default=0, ge=0, le=86400)
    application_name: str | None = Field(default=None, max_length=150)
    metadata: dict[str, Any] | None = None


class AgentSyncEventsRequest(BaseModel):
    device_id: uuid.UUID | None = None
    device_identifier: str | None = Field(default=None, max_length=128)
    events: list[AgentSyncEventItem] = Field(min_length=1, max_length=250)


class AgentSyncEventsResponse(BaseModel):
    accepted: int
    deduplicated: int
    synced_event_ids: list[str]
    live_status: LiveWorkStatus
    session_status: SessionStatus | None


class ScreenshotUploadResponse(BaseModel):
    id: uuid.UUID
    work_session_id: uuid.UUID
    captured_at: datetime
    file_size_bytes: int
    content_type: str
    image_format: str = "png"
    image_width: int = 0
    image_height: int = 0
    upload_status: ScreenshotUploadStatus = ScreenshotUploadStatus.UPLOADED
    retention_expires_at: datetime | None = None
    deduplicated: bool = False
