import uuid
from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.models.analytics_reporting import (
    DeliveryStatus,
    ReportCategory,
    ReportFormat,
    ReportStatus,
    ScheduleFrequency,
)

AnalyticsDatePreset = Literal[
    "today",
    "yesterday",
    "7d",
    "30d",
    "this_month",
    "previous_month",
    "custom",
]

TrendDirection = Literal["up", "down", "flat"]


class KpiDeltaCard(BaseModel):
    key: str
    label: str
    value: float
    formatted_value: str
    previous_value: float | None = None
    formatted_previous: str | None = None
    change_percent: float | None = None
    trend_direction: TrendDirection = "flat"
    trend_is_positive: bool = True
    comparison_label: str = "vs previous period"
    has_data: bool = True
    unit: str = ""


class ProductivityRuleConfigRead(BaseModel):
    id: uuid.UUID | None = None
    name: str
    is_active: bool
    include_unclassified_in_denominator: bool
    exclude_idle_from_working_time: bool
    exclude_breaks_from_working_time: bool
    min_session_seconds_for_validity: int
    default_daily_target_hours: float
    formulas: dict[str, str] = Field(default_factory=dict)


class ProductivityRuleConfigUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    include_unclassified_in_denominator: bool | None = None
    exclude_idle_from_working_time: bool | None = None
    exclude_breaks_from_working_time: bool | None = None
    min_session_seconds_for_validity: int | None = Field(default=None, ge=0, le=3600)
    default_daily_target_hours: float | None = Field(default=None, gt=0, le=24)


class DailyProductivityTrendPoint(BaseModel):
    date: date
    label: str
    working_hours: float
    active_hours: float
    idle_hours: float
    break_hours: float
    productive_app_hours: float
    neutral_app_hours: float
    unproductive_app_hours: float
    productivity_percentage: float | None = None
    tasks_completed: int = 0
    tasks_due: int = 0


class PeriodSummaryBucket(BaseModel):
    period_label: str
    start_date: date
    end_date: date
    working_hours: float
    active_hours: float
    idle_hours: float
    break_hours: float
    productivity_percentage: float | None = None
    tasks_completed: int = 0


class DepartmentComparisonPoint(BaseModel):
    department_id: uuid.UUID
    department_name: str
    employee_count: int
    total_working_hours: float
    avg_working_hours: float
    active_hours: float
    idle_hours: float
    break_hours: float
    productive_app_hours: float
    neutral_app_hours: float
    unproductive_app_hours: float
    productivity_percentage: float | None = None
    task_completion_rate: float | None = None
    attendance_percentage: float | None = None
    tasks_completed: int = 0
    tasks_due: int = 0


class TimeDistributionSlice(BaseModel):
    key: str
    label: str
    seconds: int
    hours: float
    percentage: float


class AnalyticsOverviewResponse(BaseModel):
    date_range: AnalyticsDatePreset
    start_date: date
    end_date: date
    previous_start_date: date
    previous_end_date: date
    timezone: str
    scope_label: str
    data_availability_note: str
    kpis: list[KpiDeltaCard]
    time_distribution: list[TimeDistributionSlice]
    app_usage_distribution: list[TimeDistributionSlice]
    daily_trends: list[DailyProductivityTrendPoint]
    weekly_trends: list[PeriodSummaryBucket]
    monthly_trends: list[PeriodSummaryBucket]
    department_comparisons: list[DepartmentComparisonPoint]
    rules: ProductivityRuleConfigRead


class EmployeeAnalyticsItem(BaseModel):
    employee_id: uuid.UUID
    employee_code: str
    employee_name: str
    department_id: uuid.UUID
    department_name: str
    designation: str
    total_working_hours: float
    active_hours: float
    idle_hours: float
    break_hours: float
    productive_app_hours: float
    neutral_app_hours: float
    unproductive_app_hours: float
    productivity_percentage: float | None = None
    tasks_completed: int
    tasks_pending: int
    tasks_overdue: int
    task_completion_rate: float | None = None
    attendance_percentage: float | None = None
    present_days: int
    scheduled_days: int
    has_tracking_data: bool = False


class EmployeeAnalyticsListResponse(BaseModel):
    start_date: date
    end_date: date
    timezone: str
    items: list[EmployeeAnalyticsItem]
    total: int
    page: int
    page_size: int
    total_pages: int


class ActiveIdleTimelineInterval(BaseModel):
    occurred_at: datetime
    event_type: str
    duration_seconds: int
    idle_seconds: int
    application_name: str | None = None


class EmployeeBreakHistoryItem(BaseModel):
    id: uuid.UUID
    break_type: str
    reason: str | None = None
    started_at: datetime
    ended_at: datetime | None = None
    duration_minutes: float


class EmployeeAttendanceHistoryEntry(BaseModel):
    attendance_date: date
    status: str
    check_in_at: datetime | None = None
    check_out_at: datetime | None = None
    total_working_minutes: int
    late_duration_minutes: int
    notes: str | None = None


class EmployeeTaskHistoryEntry(BaseModel):
    task_id: uuid.UUID
    task_code: str
    title: str
    project_name: str
    status: str
    priority: str
    due_date: date
    estimated_hours: float
    actual_hours: float
    is_overdue: bool


class ProjectContributionItem(BaseModel):
    project_id: uuid.UUID
    project_name: str
    project_code: str
    tasks_assigned: int
    tasks_completed: int
    logged_hours: float
    estimated_hours: float


class EmployeeAppUsageItem(BaseModel):
    application_name: str
    executable_name: str
    category: str
    duration_seconds: int
    duration_hours: float
    percentage: float


class EmployeeDetailAnalyticsResponse(BaseModel):
    employee: EmployeeAnalyticsItem
    start_date: date
    end_date: date
    timezone: str
    daily_trends: list[DailyProductivityTrendPoint]
    weekly_summaries: list[PeriodSummaryBucket]
    monthly_summaries: list[PeriodSummaryBucket]
    activity_timeline: list[ActiveIdleTimelineInterval]
    application_distribution: list[EmployeeAppUsageItem]
    break_history: list[EmployeeBreakHistoryItem]
    attendance_history: list[EmployeeAttendanceHistoryEntry]
    task_history: list[EmployeeTaskHistoryEntry]
    project_contributions: list[ProjectContributionItem]
    rules: ProductivityRuleConfigRead


class DepartmentAnalyticsListResponse(BaseModel):
    start_date: date
    end_date: date
    timezone: str
    items: list[DepartmentComparisonPoint]
    total: int


class DepartmentDetailAnalyticsResponse(BaseModel):
    department: DepartmentComparisonPoint
    start_date: date
    end_date: date
    timezone: str
    daily_trends: list[DailyProductivityTrendPoint]
    attendance_trends: list[dict[str, Any]]
    employees: list[EmployeeAnalyticsItem]


class WorkingHoursReportRow(BaseModel):
    employee_id: uuid.UUID
    employee_code: str
    employee_name: str
    department_name: str
    period_label: str
    first_login: datetime | None = None
    last_logout: datetime | None = None
    total_session_hours: float
    total_tracked_hours: float
    active_hours: float
    idle_hours: float
    break_hours: float
    overtime_hours: float
    work_sessions_count: int
    session_interruptions: int
    scheduled_hours: float
    has_tracking_data: bool


class WorkingHoursReportResponse(BaseModel):
    start_date: date
    end_date: date
    grouping: str
    timezone: str
    summary: dict[str, Any]
    items: list[WorkingHoursReportRow]
    total: int
    page: int
    page_size: int
    total_pages: int


class ActiveIdleReportResponse(BaseModel):
    start_date: date
    end_date: date
    timezone: str
    summary: dict[str, Any]
    daily_trends: list[DailyProductivityTrendPoint]
    items: list[EmployeeAnalyticsItem]
    total: int
    page: int
    page_size: int
    total_pages: int


class BreakReportRow(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_code: str
    employee_name: str
    department_name: str
    break_type: str
    reason: str | None = None
    started_at: datetime
    ended_at: datetime | None = None
    duration_minutes: float


class BreakReportResponse(BaseModel):
    start_date: date
    end_date: date
    timezone: str
    summary: dict[str, Any]
    by_type: list[dict[str, Any]]
    items: list[BreakReportRow]
    total: int
    page: int
    page_size: int
    total_pages: int


class AttendanceEmployeeReportRow(BaseModel):
    employee_id: uuid.UUID
    employee_code: str
    employee_name: str
    department_name: str
    scheduled_working_days: int
    present_days: int
    absent_days: int
    half_days: int
    late_logins: int
    early_logouts: int
    approved_leave_days: float
    attendance_percentage: float | None = None
    total_working_hours: float


class AttendanceReportResponse(BaseModel):
    start_date: date
    end_date: date
    timezone: str
    summary: dict[str, Any]
    department_comparison: list[dict[str, Any]]
    late_arrival_trends: list[dict[str, Any]]
    monthly_calendar: list[dict[str, Any]]
    items: list[AttendanceEmployeeReportRow]
    history: list[dict[str, Any]]
    total: int
    page: int
    page_size: int
    total_pages: int


class AppUsageReportResponse(BaseModel):
    start_date: date
    end_date: date
    timezone: str
    summary: dict[str, Any]
    most_used_applications: list[dict[str, Any]]
    employee_usage: list[dict[str, Any]]
    department_usage: list[dict[str, Any]]
    total: int
    page: int
    page_size: int
    total_pages: int


class WebsiteUsageReportResponse(BaseModel):
    start_date: date
    end_date: date
    timezone: str
    summary: dict[str, Any]
    most_used_domains: list[dict[str, Any]]
    employee_usage: list[dict[str, Any]]
    department_usage: list[dict[str, Any]]
    total: int
    page: int
    page_size: int
    total_pages: int


class TaskPerformanceReportResponse(BaseModel):
    start_date: date
    end_date: date
    timezone: str
    summary: dict[str, Any]
    employee_tasks: list[dict[str, Any]]
    department_tasks: list[dict[str, Any]]
    deadline_compliance: list[dict[str, Any]]
    total: int
    page: int
    page_size: int
    total_pages: int


class ProjectPerformanceReportResponse(BaseModel):
    start_date: date
    end_date: date
    timezone: str
    summary: dict[str, Any]
    projects: list[dict[str, Any]]
    total: int
    page: int
    page_size: int
    total_pages: int


class ReportBuilderRequest(BaseModel):
    report_name: str = Field(min_length=2, max_length=180)
    report_category: ReportCategory
    file_format: ReportFormat = ReportFormat.PDF
    date_range: AnalyticsDatePreset = "30d"
    start_date: date | None = None
    end_date: date | None = None
    employee_ids: list[uuid.UUID] = Field(default_factory=list)
    department_ids: list[uuid.UUID] = Field(default_factory=list)
    project_ids: list[uuid.UUID] = Field(default_factory=list)
    selected_metrics: list[str] = Field(default_factory=list)
    grouping: str = Field(default="employee", max_length=40)
    sort_by: str = Field(default="default", max_length=60)
    sort_order: Literal["asc", "desc"] = "desc"
    timezone: str = Field(default="UTC", max_length=64)


class ReportPreviewResponse(BaseModel):
    report_name: str
    report_category: ReportCategory
    start_date: date
    end_date: date
    timezone: str
    applied_filters: dict[str, Any]
    summary_kpis: dict[str, Any]
    columns: list[str]
    rows: list[dict[str, Any]]
    total_rows: int


class GeneratedReportRead(BaseModel):
    id: uuid.UUID
    report_name: str
    report_category: ReportCategory
    file_format: ReportFormat
    date_range_preset: str
    start_date: date
    end_date: date
    filters_json: dict[str, Any] | None = None
    summary_json: dict[str, Any] | None = None
    file_size_bytes: int
    status: ReportStatus
    error_message: str | None = None
    generated_by_user_id: uuid.UUID | None = None
    generated_by_name: str
    generated_at: datetime
    scheduled_report_id: uuid.UUID | None = None


class GeneratedReportListResponse(BaseModel):
    items: list[GeneratedReportRead]
    total: int
    page: int
    page_size: int
    total_pages: int


class ScheduledReportCreateRequest(BaseModel):
    report_name: str = Field(min_length=2, max_length=180)
    report_category: ReportCategory
    date_range_rule: str = Field(
        default="last_7_days",
        pattern="^(yesterday|last_7_days|last_30_days|this_month|previous_month)$",
    )
    frequency: ScheduleFrequency
    export_format: ReportFormat = ReportFormat.PDF
    recipients: list[str] = Field(default_factory=list)
    filters_json: dict[str, Any] | None = None
    is_enabled: bool = True


class ScheduledReportUpdateRequest(BaseModel):
    report_name: str | None = Field(default=None, min_length=2, max_length=180)
    report_category: ReportCategory | None = None
    date_range_rule: str | None = Field(
        default=None,
        pattern="^(yesterday|last_7_days|last_30_days|this_month|previous_month)$",
    )
    frequency: ScheduleFrequency | None = None
    export_format: ReportFormat | None = None
    recipients: list[str] | None = None
    filters_json: dict[str, Any] | None = None
    is_enabled: bool | None = None


class ReportDeliveryRead(BaseModel):
    id: uuid.UUID
    scheduled_report_id: uuid.UUID
    generated_report_id: uuid.UUID | None = None
    recipients: list[str]
    status: DeliveryStatus
    error_message: str | None = None
    attempted_at: datetime
    delivered_at: datetime | None = None


class ScheduledReportRead(BaseModel):
    id: uuid.UUID
    report_name: str
    report_category: ReportCategory
    date_range_rule: str
    frequency: ScheduleFrequency
    export_format: ReportFormat
    recipients: list[str]
    filters_json: dict[str, Any] | None = None
    is_enabled: bool
    next_run_at: datetime
    last_run_at: datetime | None = None
    last_delivery_status: str | None = None
    last_report_id: uuid.UUID | None = None
    recent_deliveries: list[ReportDeliveryRead] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class ScheduledReportListResponse(BaseModel):
    items: list[ScheduledReportRead]
    total: int
    smtp_configured: bool


class ReportAuditLogRead(BaseModel):
    id: uuid.UUID
    report_id: uuid.UUID | None = None
    scheduled_report_id: uuid.UUID | None = None
    actor_user_id: uuid.UUID | None = None
    actor_email: str | None = None
    action: str
    details: str | None = None
    occurred_at: datetime
