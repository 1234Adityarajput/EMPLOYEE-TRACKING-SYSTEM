import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models.agent_tracking import ApplicationCategory
from app.models.usage_monitoring import ClassificationTargetType


DateRangeFilter = Literal["today", "yesterday", "7d", "30d", "custom"]


class UsageTrendPoint(BaseModel):
    date: str
    productive_seconds: int
    neutral_seconds: int
    unproductive_seconds: int
    unclassified_seconds: int
    total_seconds: int


class CategoryBreakdownItem(BaseModel):
    category: ApplicationCategory
    duration_seconds: int
    percentage: float


class ApplicationSummaryResponse(BaseModel):
    total_applications_detected: int
    productive_seconds: int
    neutral_seconds: int
    unproductive_seconds: int
    unclassified_seconds: int
    total_usage_seconds: int
    productivity_percentage: float
    most_used_application: str | None
    most_used_duration_seconds: int
    distribution: list[CategoryBreakdownItem]
    daily_trend: list[UsageTrendPoint]
    methodology_note: str


class ApplicationItemSummary(BaseModel):
    application_id: uuid.UUID | None
    application_name: str
    executable_name: str
    category_label: str
    classification: ApplicationCategory
    total_duration_seconds: int
    employee_count: int
    last_used_at: datetime
    usage_percentage: float


class ApplicationListResponse(BaseModel):
    items: list[ApplicationItemSummary]
    total: int
    page: int
    page_size: int
    total_pages: int


class ApplicationUsageTimelineRecord(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_name: str
    work_session_id: uuid.UUID | None
    application_id: uuid.UUID | None
    application_name: str
    executable_name: str
    process_id: int | None
    category: ApplicationCategory
    started_at: datetime
    ended_at: datetime
    duration_seconds: int


class ApplicationUsageListResponse(BaseModel):
    items: list[ApplicationUsageTimelineRecord]
    total: int
    page: int
    page_size: int
    total_pages: int


class ApplicationEmployeeBreakdown(BaseModel):
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_name: str
    duration_seconds: int
    percentage: float
    last_used_at: datetime


class ApplicationDetailResponse(BaseModel):
    application_id: uuid.UUID
    application_name: str
    executable_name: str
    category_label: str
    classification: ApplicationCategory
    description: str | None
    total_duration_seconds: int
    employee_count: int
    daily_trend: list[UsageTrendPoint]
    employees: list[ApplicationEmployeeBreakdown]


class ApplicationClassificationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    application_id: uuid.UUID
    executable_name: str
    application_name: str
    department_id: uuid.UUID | None
    department_name: str | None = None
    category_label: str
    productivity: ApplicationCategory
    description: str | None
    is_active: bool
    updated_at: datetime


class ApplicationClassificationCreateRequest(BaseModel):
    application_name: str = Field(min_length=1, max_length=150)
    executable_name: str = Field(min_length=1, max_length=150)
    department_id: uuid.UUID | None = None
    category_label: str = Field(default="General", min_length=1, max_length=80)
    productivity: ApplicationCategory
    description: str | None = Field(default=None, max_length=500)
    reason: str | None = Field(default=None, max_length=250)


class ApplicationClassificationUpdateRequest(BaseModel):
    application_name: str | None = Field(default=None, min_length=1, max_length=150)
    category_label: str | None = Field(default=None, min_length=1, max_length=80)
    productivity: ApplicationCategory | None = None
    description: str | None = Field(default=None, max_length=500)
    reason: str | None = Field(default=None, max_length=250)
    is_active: bool | None = None


class ClassificationHistoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    target_type: ClassificationTargetType
    target_key: str
    department_id: uuid.UUID | None
    department_name: str | None = None
    previous_category: ApplicationCategory | None
    new_category: ApplicationCategory
    reason: str | None
    changed_at: datetime


class EmployeeApplicationUsageResponse(BaseModel):
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_name: str
    start_date: str
    end_date: str
    total_usage_seconds: int
    productive_seconds: int
    neutral_seconds: int
    unproductive_seconds: int
    unclassified_seconds: int
    productivity_percentage: float
    timeline: list[ApplicationUsageTimelineRecord]


class DepartmentUsageAnalyticsItem(BaseModel):
    department_id: uuid.UUID
    department_name: str
    employee_count: int
    productive_seconds: int
    neutral_seconds: int
    unproductive_seconds: int
    unclassified_seconds: int
    total_usage_seconds: int
    productivity_percentage: float


class DepartmentUsageAnalyticsResponse(BaseModel):
    items: list[DepartmentUsageAnalyticsItem]
    total_usage_seconds: int
    overall_productivity_percentage: float


# --- Websites ---


class WebsiteSummaryResponse(BaseModel):
    total_domains_detected: int
    total_website_seconds: int
    productive_seconds: int
    neutral_seconds: int
    unproductive_seconds: int
    unclassified_seconds: int
    productivity_percentage: float
    most_visited_domain: str | None
    most_visited_duration_seconds: int
    distribution: list[CategoryBreakdownItem]
    daily_trend: list[UsageTrendPoint]


class WebsiteItemSummary(BaseModel):
    website_domain_id: uuid.UUID | None
    domain: str
    browser_names: list[str]
    category_label: str
    classification: ApplicationCategory
    total_duration_seconds: int
    employee_count: int
    last_used_at: datetime
    usage_percentage: float


class WebsiteListResponse(BaseModel):
    items: list[WebsiteItemSummary]
    total: int
    page: int
    page_size: int
    total_pages: int


class WebsiteUsageTimelineRecord(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_name: str
    work_session_id: uuid.UUID | None
    domain: str
    browser_name: str
    browser_executable: str
    category: ApplicationCategory
    started_at: datetime
    ended_at: datetime
    duration_seconds: int


class WebsiteUsageListResponse(BaseModel):
    items: list[WebsiteUsageTimelineRecord]
    total: int
    page: int
    page_size: int
    total_pages: int


class WebsiteClassificationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    website_domain_id: uuid.UUID
    domain: str
    department_id: uuid.UUID | None
    department_name: str | None = None
    category_label: str
    productivity: ApplicationCategory
    description: str | None
    is_active: bool
    updated_at: datetime


class WebsiteClassificationCreateRequest(BaseModel):
    domain: str = Field(min_length=3, max_length=255)
    department_id: uuid.UUID | None = None
    category_label: str = Field(default="Web", min_length=1, max_length=80)
    productivity: ApplicationCategory
    description: str | None = Field(default=None, max_length=500)
    reason: str | None = Field(default=None, max_length=250)


class WebsiteClassificationUpdateRequest(BaseModel):
    category_label: str | None = Field(default=None, min_length=1, max_length=80)
    productivity: ApplicationCategory | None = None
    description: str | None = Field(default=None, max_length=500)
    reason: str | None = Field(default=None, max_length=250)
    is_active: bool | None = None


class EmployeeWebsiteUsageResponse(BaseModel):
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_name: str
    start_date: str
    end_date: str
    total_website_seconds: int
    productive_seconds: int
    neutral_seconds: int
    unproductive_seconds: int
    productivity_percentage: float
    timeline: list[WebsiteUsageTimelineRecord]
