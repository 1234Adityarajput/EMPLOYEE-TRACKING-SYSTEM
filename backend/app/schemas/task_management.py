import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.task_management import (
    NotificationCategory,
    ProjectStatus,
    TaskPriority,
    TaskStatus,
)

TaskDateRangeFilter = Literal["today", "week", "month", "custom"]


# --- Projects ---


class ProjectMemberRead(BaseModel):
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    designation: str
    role: str
    assigned_at: datetime


class ProjectMilestoneCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=1000)
    due_date: date


class ProjectMilestoneRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    title: str
    description: str | None
    due_date: date
    is_completed: bool
    completed_at: datetime | None


class ProjectCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    code: str = Field(min_length=2, max_length=40)
    description: str | None = Field(default=None, max_length=3000)
    client_name: str | None = Field(default=None, max_length=150)
    start_date: date
    end_date: date | None = None
    project_manager_id: uuid.UUID | None = None
    department_id: uuid.UUID | None = None
    assigned_employee_ids: list[uuid.UUID] = Field(default_factory=list)
    priority: TaskPriority = TaskPriority.MEDIUM
    status: ProjectStatus = ProjectStatus.ACTIVE

    @model_validator(mode="after")
    def _validate_dates(self) -> "ProjectCreateRequest":
        if self.end_date is not None and self.end_date < self.start_date:
            raise ValueError("Project end_date cannot precede start_date.")
        return self


class ProjectUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=3000)
    client_name: str | None = Field(default=None, max_length=150)
    start_date: date | None = None
    end_date: date | None = None
    project_manager_id: uuid.UUID | None = None
    department_id: uuid.UUID | None = None
    assigned_employee_ids: list[uuid.UUID] | None = None
    priority: TaskPriority | None = None
    status: ProjectStatus | None = None


class ProjectRead(BaseModel):
    id: uuid.UUID
    name: str
    code: str
    description: str | None
    client_name: str | None
    start_date: date
    end_date: date | None
    project_manager_id: uuid.UUID | None
    project_manager_name: str | None
    department_id: uuid.UUID | None
    department_name: str | None
    priority: TaskPriority
    status: ProjectStatus
    member_count: int
    total_tasks: int
    completed_tasks: int
    pending_tasks: int
    overdue_tasks: int
    progress_percent: float
    created_at: datetime


class ProjectListResponse(BaseModel):
    items: list[ProjectRead]
    total: int
    page: int
    page_size: int
    total_pages: int


class ProjectDetailResponse(BaseModel):
    project: ProjectRead
    members: list[ProjectMemberRead]
    milestones: list[ProjectMilestoneRead]
    recent_tasks: list["TaskSummaryRead"]
    recent_activity: list["TaskStatusHistoryRead"]


class ProjectAnalyticsResponse(BaseModel):
    project_id: uuid.UUID
    project_name: str
    total_tasks: int
    completed_tasks: int
    pending_tasks: int
    overdue_tasks: int
    awaiting_review_tasks: int
    progress_percent: float
    estimated_hours_total: float
    actual_hours_total: float
    status_breakdown: dict[str, int]


# --- Tasks ---


class TaskCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    additional_instructions: str | None = Field(default=None, max_length=2000)
    category: str = Field(default="General", min_length=1, max_length=80)
    project_id: uuid.UUID
    assigned_employee_id: uuid.UUID | None = None
    department_id: uuid.UUID | None = None
    priority: TaskPriority = TaskPriority.MEDIUM
    status: TaskStatus = TaskStatus.TO_DO
    start_date: date
    due_date: date
    estimated_hours: float = Field(default=0.0, ge=0.0, le=2000.0)

    @model_validator(mode="after")
    def _validate_deadlines(self) -> "TaskCreateRequest":
        if self.due_date < self.start_date:
            raise ValueError("Task due_date cannot be earlier than start_date.")
        return self


class TaskUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    additional_instructions: str | None = Field(default=None, max_length=2000)
    category: str | None = Field(default=None, min_length=1, max_length=80)
    project_id: uuid.UUID | None = None
    assigned_employee_id: uuid.UUID | None = None
    department_id: uuid.UUID | None = None
    priority: TaskPriority | None = None
    start_date: date | None = None
    due_date: date | None = None
    estimated_hours: float | None = Field(default=None, ge=0.0, le=2000.0)
    progress_percent: int | None = Field(default=None, ge=0, le=100)
    work_notes: str | None = Field(default=None, max_length=3000)
    is_archived: bool | None = None


class TaskStatusUpdateRequest(BaseModel):
    status: TaskStatus
    progress_percent: int | None = Field(default=None, ge=0, le=100)
    work_notes: str | None = Field(default=None, max_length=3000)
    comment: str | None = Field(default=None, max_length=1000)


class TaskSubmitRequest(BaseModel):
    work_notes: str | None = Field(default=None, max_length=3000)
    comment: str | None = Field(default=None, max_length=1000)


class TaskReviewRequest(BaseModel):
    decision: Literal["approve", "reject"]
    review_comments: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def _validate_reject_comment(self) -> "TaskReviewRequest":
        if self.decision == "reject" and (
            not self.review_comments or not self.review_comments.strip()
        ):
            raise ValueError("Review comments are required when rejecting a submission.")
        return self


class TaskSummaryRead(BaseModel):
    id: uuid.UUID
    task_code: str
    title: str
    category: str
    project_id: uuid.UUID
    project_name: str
    project_code: str
    assigned_employee_id: uuid.UUID | None
    assigned_employee_name: str | None
    assigned_employee_code: str | None
    department_id: uuid.UUID | None
    department_name: str | None
    priority: TaskPriority
    status: TaskStatus
    start_date: date
    due_date: date
    is_overdue: bool
    estimated_hours: float
    actual_seconds: int
    progress_percent: int
    is_archived: bool
    created_at: datetime


class TaskListResponse(BaseModel):
    items: list[TaskSummaryRead]
    total: int
    page: int
    page_size: int
    total_pages: int


class TaskCommentCreateRequest(BaseModel):
    body: str = Field(min_length=1, max_length=3000)
    parent_comment_id: uuid.UUID | None = None
    is_internal: bool = False


class TaskCommentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    task_id: uuid.UUID
    author_user_id: uuid.UUID | None
    author_name: str
    parent_comment_id: uuid.UUID | None
    body: str
    is_internal: bool
    created_at: datetime


class TaskAttachmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    task_id: uuid.UUID
    uploaded_by_name: str
    original_filename: str
    content_type: str
    file_size_bytes: int
    is_deliverable: bool
    uploaded_at: datetime


class TaskTimeEntryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    task_id: uuid.UUID
    project_id: uuid.UUID
    employee_id: uuid.UUID
    work_session_id: uuid.UUID | None
    started_at: datetime
    ended_at: datetime | None
    duration_seconds: int
    is_paused: bool
    notes: str | None


class TaskStatusHistoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    task_id: uuid.UUID
    from_status: TaskStatus | None
    to_status: TaskStatus
    changed_by_name: str
    comment: str | None
    changed_at: datetime


class TaskDetailResponse(BaseModel):
    task: TaskSummaryRead
    description: str | None
    additional_instructions: str | None
    work_notes: str | None
    submitted_at: datetime | None
    reviewed_at: datetime | None
    review_comments: str | None
    comments: list[TaskCommentRead]
    attachments: list[TaskAttachmentRead]
    time_entries: list[TaskTimeEntryRead]
    status_history: list[TaskStatusHistoryRead]


class MyTasksResponse(BaseModel):
    total_assigned: int
    pending_count: int
    in_progress_count: int
    due_today_count: int
    overdue_count: int
    completed_count: int
    items: list[TaskSummaryRead]


# --- Analytics, Calendar, Workload ---


class TaskTrendPoint(BaseModel):
    date: str
    created_count: int
    completed_count: int


class DepartmentCompletionItem(BaseModel):
    department_id: uuid.UUID | None
    department_name: str
    total_tasks: int
    completed_tasks: int
    completion_rate: float


class TaskAnalyticsResponse(BaseModel):
    total_tasks: int
    pending_tasks: int
    in_progress_tasks: int
    completed_tasks: int
    overdue_tasks: int
    awaiting_review_tasks: int
    status_distribution: dict[str, int]
    daily_trend: list[TaskTrendPoint]
    department_completion: list[DepartmentCompletionItem]


class TaskCalendarItem(BaseModel):
    id: uuid.UUID
    item_type: Literal["task", "milestone"]
    task_code: str | None
    title: str
    project_id: uuid.UUID
    project_name: str
    assigned_employee_id: uuid.UUID | None
    assigned_employee_name: str | None
    start_date: date
    due_date: date
    status: str
    priority: str | None
    is_overdue: bool


class EmployeeWorkloadItem(BaseModel):
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_name: str
    active_tasks: int
    pending_tasks: int
    overdue_tasks: int
    completed_tasks: int
    estimated_hours: float
    actual_hours: float
    is_high_workload: bool


# --- Desktop Agent Task Time Sync ---


class AgentTaskItem(BaseModel):
    id: uuid.UUID
    task_code: str
    title: str
    project_id: uuid.UUID
    project_name: str
    status: TaskStatus
    priority: TaskPriority
    due_date: date
    estimated_hours: float
    actual_seconds: int


class AgentTaskTimeSyncItem(BaseModel):
    client_event_id: str = Field(min_length=4, max_length=80)
    task_id: uuid.UUID
    work_session_id: uuid.UUID | None = None
    started_at: datetime
    ended_at: datetime
    duration_seconds: int = Field(ge=1, le=86400)
    notes: str | None = Field(default=None, max_length=400)


class AgentTaskTimeSyncRequest(BaseModel):
    device_identifier: str | None = Field(default=None, max_length=128)
    entries: list[AgentTaskTimeSyncItem] = Field(min_length=1, max_length=100)


class AgentTaskTimeSyncResponse(BaseModel):
    accepted: int
    deduplicated: int
    synced_event_ids: list[str]


# --- Notifications ---


class AppNotificationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    category: NotificationCategory
    task_id: uuid.UUID | None
    title: str
    message: str
    is_read: bool
    read_at: datetime | None
    created_at: datetime


class NotificationListResponse(BaseModel):
    items: list[AppNotificationRead]
    unread_count: int
