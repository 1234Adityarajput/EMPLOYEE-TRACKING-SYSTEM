import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models.screenshot_management import ScreenshotAuditAction, ScreenshotUploadStatus
from app.models.work_session import SessionStatus


DateRangeFilter = Literal["today", "yesterday", "7d", "30d", "custom"]


class ScreenshotSummaryResponse(BaseModel):
    total_screenshots: int
    captured_today: int
    employees_monitored: int
    pending_uploads: int
    failed_uploads: int
    total_storage_bytes: int
    average_size_bytes: int
    expiring_soon_count: int


class ScreenshotItemRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_id: uuid.UUID | None
    department_name: str
    device_id: uuid.UUID | None
    device_name: str
    work_session_id: uuid.UUID
    captured_at: datetime
    active_application: str | None
    image_format: str
    image_width: int
    image_height: int
    file_size_bytes: int
    content_type: str
    upload_status: ScreenshotUploadStatus
    retention_expires_at: datetime | None
    is_privacy_paused: bool
    created_at: datetime


class ScreenshotListResponse(BaseModel):
    items: list[ScreenshotItemRead]
    summary: ScreenshotSummaryResponse
    total: int
    page: int
    page_size: int
    total_pages: int


class SignedScreenshotUrlResponse(BaseModel):
    screenshot_id: uuid.UUID
    signed_path: str
    expires_in_seconds: int


class ScreenshotSessionGroup(BaseModel):
    work_session_id: uuid.UUID
    session_date: str
    started_at: datetime
    ended_at: datetime | None
    session_status: SessionStatus
    device_name: str
    screenshots: list[ScreenshotItemRead]


class EmployeeScreenshotTimelineResponse(BaseModel):
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_name: str
    start_date: str
    end_date: str
    total_screenshots: int
    total_storage_bytes: int
    session_groups: list[ScreenshotSessionGroup]


class ScreenshotPolicyRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    is_enabled: bool
    is_default: bool
    capture_interval_seconds: int
    image_format: str
    image_quality: int
    retention_days: int
    allow_privacy_pause: bool
    department_id: uuid.UUID | None
    department_name: str | None = None
    employee_id: uuid.UUID | None
    employee_name: str | None = None
    work_schedule_id: uuid.UUID | None
    work_schedule_name: str | None = None
    viewer_roles: list[str]
    effective_start_date: date | None
    effective_end_date: date | None
    updated_at: datetime


class ScreenshotPolicyCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    is_enabled: bool = True
    is_default: bool = False
    capture_interval_seconds: int = Field(default=300, ge=60, le=3600)
    image_format: Literal["jpeg", "png"] = "jpeg"
    image_quality: int = Field(default=75, ge=30, le=95)
    retention_days: int = Field(default=30, ge=1, le=365)
    allow_privacy_pause: bool = True
    department_id: uuid.UUID | None = None
    employee_id: uuid.UUID | None = None
    work_schedule_id: uuid.UUID | None = None
    viewer_roles: list[Literal["admin", "manager"]] = Field(
        default_factory=lambda: ["admin"], min_length=1
    )
    effective_start_date: date | None = None
    effective_end_date: date | None = None


class ScreenshotPolicyUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    is_enabled: bool | None = None
    is_default: bool | None = None
    capture_interval_seconds: int | None = Field(default=None, ge=60, le=3600)
    image_format: Literal["jpeg", "png"] | None = None
    image_quality: int | None = Field(default=None, ge=30, le=95)
    retention_days: int | None = Field(default=None, ge=1, le=365)
    allow_privacy_pause: bool | None = None
    viewer_roles: list[Literal["admin", "manager"]] | None = Field(
        default=None, min_length=1
    )
    effective_start_date: date | None = None
    effective_end_date: date | None = None


class DepartmentStorageStat(BaseModel):
    department_id: uuid.UUID | None
    department_name: str
    screenshot_count: int
    storage_bytes: int
    share_percentage: float


class EmployeeStorageStat(BaseModel):
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_name: str
    screenshot_count: int
    storage_bytes: int
    average_size_bytes: int
    latest_capture_at: datetime | None


class ScreenshotStorageAnalyticsResponse(BaseModel):
    total_storage_bytes: int
    screenshot_count: int
    average_size_bytes: int
    expiring_within_7d_count: int
    by_department: list[DepartmentStorageStat]
    by_employee: list[EmployeeStorageStat]


class RetentionPurgeResponse(BaseModel):
    purged_count: int
    freed_bytes: int


class ScreenshotAuditLogRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    screenshot_id: uuid.UUID | None
    policy_id: uuid.UUID | None
    employee_id: uuid.UUID | None
    actor_email: str | None
    action: ScreenshotAuditAction
    details: str | None
    occurred_at: datetime


class AgentScreenshotUploadStatusItem(BaseModel):
    screenshot_id: uuid.UUID
    client_event_id: str | None
    work_session_id: uuid.UUID
    captured_at: datetime
    upload_status: ScreenshotUploadStatus
    file_size_bytes: int
    image_format: str


class AgentScreenshotUploadStatusResponse(BaseModel):
    uploaded_count: int
    pending_count: int
    failed_count: int
    recent: list[AgentScreenshotUploadStatusItem]
