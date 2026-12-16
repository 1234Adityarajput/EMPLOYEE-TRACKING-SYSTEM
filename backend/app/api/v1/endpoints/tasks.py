import csv
import io
import uuid
from datetime import UTC, date, datetime

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user, require_roles
from app.core.exceptions import AuthorizationError, NotFoundError
from app.db.session import get_db
from app.models.task_management import (
    AppNotification,
    Project,
    ProjectStatus,
    Task,
    TaskAttachment,
    TaskPriority,
    TaskStatus,
    TaskStatusHistory,
    TaskTimeEntry,
)
from app.models.user import User, UserRole
from app.schemas.task_management import (
    AppNotificationRead,
    EmployeeWorkloadItem,
    MyTasksResponse,
    NotificationListResponse,
    ProjectAnalyticsResponse,
    ProjectCreateRequest,
    ProjectDetailResponse,
    ProjectListResponse,
    ProjectMilestoneCreateRequest,
    ProjectMilestoneRead,
    ProjectRead,
    ProjectUpdateRequest,
    TaskAnalyticsResponse,
    TaskAttachmentRead,
    TaskCalendarItem,
    TaskCommentCreateRequest,
    TaskCommentRead,
    TaskCreateRequest,
    TaskDateRangeFilter,
    TaskDetailResponse,
    TaskListResponse,
    TaskReviewRequest,
    TaskStatusHistoryRead,
    TaskStatusUpdateRequest,
    TaskSubmitRequest,
    TaskSummaryRead,
    TaskTimeEntryRead,
    TaskUpdateRequest,
)
from app.services.monitoring_service import ensure_utc
from app.services.task_service import (
    _load_task_full,
    _task_to_summary,
    add_task_comment,
    assert_task_access,
    build_task_analytics,
    check_and_emit_deadline_notifications,
    create_project,
    create_project_milestone,
    create_task,
    get_employee_workload,
    get_my_tasks,
    get_project_analytics,
    get_project_detail,
    get_task_calendar_items,
    list_projects,
    list_tasks,
    pause_task_timer,
    resume_task_timer,
    review_task_submission,
    safe_resolve_attachment_path,
    start_task_timer,
    stop_task_timer,
    submit_task_for_review,
    transition_task_status,
    update_project,
    update_task,
    upload_task_attachment,
)

projects_router = APIRouter(prefix="/projects", tags=["Project Management"])
tasks_router = APIRouter(prefix="/tasks", tags=["Task Management"])
notifications_router = APIRouter(prefix="/notifications", tags=["Notifications"])


# ==================== PROJECTS ====================


@projects_router.get("", response_model=ProjectListResponse, summary="List Projects")
def api_list_projects(
    search: str | None = Query(default=None),
    status_filter: ProjectStatus | None = Query(default=None, alias="status"),
    department_id: uuid.UUID | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=1, le=100),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectListResponse:
    return list_projects(
        db,
        search=search,
        status_filter=status_filter,
        department_id=department_id,
        page=page,
        page_size=page_size,
    )


@projects_router.post(
    "",
    response_model=ProjectRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create Project",
)
def api_create_project(
    payload: ProjectCreateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ProjectRead:
    return create_project(db, payload, actor=current_user)


@projects_router.get(
    "/{project_id}", response_model=ProjectDetailResponse, summary="Get Project Details"
)
def api_get_project(
    project_id: uuid.UUID,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectDetailResponse:
    return get_project_detail(db, project_id)


@projects_router.put("/{project_id}", response_model=ProjectRead, summary="Update Project")
def api_update_project(
    project_id: uuid.UUID,
    payload: ProjectUpdateRequest,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ProjectRead:
    return update_project(db, project_id, payload)


@projects_router.delete(
    "/{project_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Archive or Delete Project",
)
def api_delete_project(
    project_id: uuid.UUID,
    hard_delete: bool = Query(default=False),
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> Response:
    proj = db.scalar(select(Project).where(Project.id == project_id))
    if proj is None:
        raise NotFoundError("Project not found.")
    if hard_delete:
        db.delete(proj)
    else:
        proj.status = ProjectStatus.ARCHIVED
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@projects_router.get(
    "/{project_id}/analytics",
    response_model=ProjectAnalyticsResponse,
    summary="Get Project Analytics",
)
def api_project_analytics(
    project_id: uuid.UUID,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProjectAnalyticsResponse:
    return get_project_analytics(db, project_id)


@projects_router.post(
    "/{project_id}/milestones",
    response_model=ProjectMilestoneRead,
    status_code=status.HTTP_201_CREATED,
    summary="Add Project Milestone",
)
def api_add_milestone(
    project_id: uuid.UUID,
    payload: ProjectMilestoneCreateRequest,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ProjectMilestoneRead:
    return create_project_milestone(db, project_id, payload)


# ==================== TASKS STATIC & ANALYTICS ROUTES ====================


@tasks_router.get("/my-tasks", response_model=MyTasksResponse, summary="Employee My Tasks")
def api_my_tasks(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MyTasksResponse:
    return get_my_tasks(db, actor=current_user)


@tasks_router.get(
    "/analytics", response_model=TaskAnalyticsResponse, summary="Task Dashboard Analytics"
)
def api_task_analytics(
    date_range: TaskDateRangeFilter = Query(default="month"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    project_id: uuid.UUID | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> TaskAnalyticsResponse:
    return build_task_analytics(
        db,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        project_id=project_id,
    )


@tasks_router.get(
    "/calendar", response_model=list[TaskCalendarItem], summary="Interactive Task Calendar"
)
def api_task_calendar(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    project_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TaskCalendarItem]:
    return get_task_calendar_items(
        db,
        actor=current_user,
        start_date=start_date,
        end_date=end_date,
        project_id=project_id,
        employee_id=employee_id,
    )


@tasks_router.get(
    "/workload",
    response_model=list[EmployeeWorkloadItem],
    summary="Employee Workload Analytics",
)
def api_task_workload(
    department_id: uuid.UUID | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[EmployeeWorkloadItem]:
    return get_employee_workload(db, department_id=department_id)


@tasks_router.get("/export", summary="Export Filtered Tasks as CSV")
def api_export_tasks(
    search: str | None = Query(default=None),
    project_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    priority: TaskPriority | None = Query(default=None),
    status_filter: TaskStatus | None = Query(default=None, alias="status"),
    overdue_only: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    res = list_tasks(
        db,
        actor=current_user,
        search=search,
        project_id=project_id,
        employee_id=employee_id,
        department_id=department_id,
        priority=priority,
        status_filter=status_filter,
        overdue_only=overdue_only,
        include_archived=False,
        sort_by="due_date",
        sort_order="asc",
        page=1,
        page_size=1000,
    )
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(
        [
            "Task Code",
            "Title",
            "Project",
            "Assigned Employee",
            "Department",
            "Priority",
            "Status",
            "Start Date",
            "Due Date",
            "Estimated Hours",
            "Actual Hours",
            "Progress %",
        ]
    )
    for item in res.items:
        w.writerow(
            [
                item.task_code,
                item.title,
                item.project_name,
                item.assigned_employee_name or "Unassigned",
                item.department_name or "Unassigned",
                item.priority.value,
                item.status.value,
                item.start_date.isoformat(),
                item.due_date.isoformat(),
                item.estimated_hours,
                round(item.actual_seconds / 3600.0, 2),
                item.progress_percent,
            ]
        )
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="workforce360_tasks.csv"'},
    )


# ==================== TASKS CRUD & WORKFLOW ====================


@tasks_router.get("", response_model=TaskListResponse, summary="List Tasks")
def api_list_tasks(
    search: str | None = Query(default=None),
    project_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    priority: TaskPriority | None = Query(default=None),
    status_filter: TaskStatus | None = Query(default=None, alias="status"),
    overdue_only: bool = Query(default=False),
    include_archived: bool = Query(default=False),
    sort_by: str = Query(default="due_date", pattern="^(due_date|priority|created_at)$"),
    sort_order: str = Query(default="asc", pattern="^(asc|desc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskListResponse:
    return list_tasks(
        db,
        actor=current_user,
        search=search,
        project_id=project_id,
        employee_id=employee_id,
        department_id=department_id,
        priority=priority,
        status_filter=status_filter,
        overdue_only=overdue_only,
        include_archived=include_archived,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@tasks_router.post(
    "",
    response_model=TaskSummaryRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create Task",
)
def api_create_task(
    payload: TaskCreateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> TaskSummaryRead:
    return create_task(db, payload, actor=current_user)


@tasks_router.get("/{task_id}", response_model=TaskDetailResponse, summary="Get Task Detail")
def api_get_task_detail(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskDetailResponse:
    task = _load_task_full(db, task_id)
    assert_task_access(db, task, current_user)
    is_privileged = current_user.role in (UserRole.ADMIN, UserRole.MANAGER)
    visible_comments = [
        TaskCommentRead.model_validate(c)
        for c in sorted(task.comments, key=lambda x: ensure_utc(x.created_at) or datetime.now(UTC))
        if is_privileged or not c.is_internal
    ]
    return TaskDetailResponse(
        task=_task_to_summary(task),
        description=task.description,
        additional_instructions=task.additional_instructions,
        work_notes=task.work_notes,
        submitted_at=ensure_utc(task.submitted_at),
        reviewed_at=ensure_utc(task.reviewed_at),
        review_comments=task.review_comments,
        comments=visible_comments,
        attachments=[
            TaskAttachmentRead.model_validate(a)
            for a in sorted(task.attachments, key=lambda x: ensure_utc(x.uploaded_at) or datetime.now(UTC), reverse=True)
        ],
        time_entries=[
            TaskTimeEntryRead.model_validate(te)
            for te in sorted(task.time_entries, key=lambda x: ensure_utc(x.started_at) or datetime.now(UTC), reverse=True)
        ],
        status_history=[
            TaskStatusHistoryRead.model_validate(h)
            for h in sorted(task.status_history, key=lambda x: ensure_utc(x.changed_at) or datetime.now(UTC), reverse=True)
        ],
    )


@tasks_router.put("/{task_id}", response_model=TaskSummaryRead, summary="Update or Reassign Task")
def api_update_task(
    task_id: uuid.UUID,
    payload: TaskUpdateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> TaskSummaryRead:
    return update_task(db, task_id, payload, actor=current_user)


@tasks_router.delete(
    "/{task_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Archive or Delete Task"
)
def api_delete_task(
    task_id: uuid.UUID,
    hard_delete: bool = Query(default=False),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> Response:
    task = db.scalar(select(Task).where(Task.id == task_id))
    if task is None:
        raise NotFoundError("Task not found.")
    if hard_delete:
        db.delete(task)
    else:
        task.is_archived = True
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@tasks_router.put(
    "/{task_id}/status", response_model=TaskSummaryRead, summary="Transition Task Status"
)
def api_update_task_status(
    task_id: uuid.UUID,
    payload: TaskStatusUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskSummaryRead:
    return transition_task_status(db, task_id, payload, actor=current_user)


@tasks_router.post(
    "/{task_id}/submit", response_model=TaskSummaryRead, summary="Submit Task for Review"
)
def api_submit_task(
    task_id: uuid.UUID,
    payload: TaskSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskSummaryRead:
    return submit_task_for_review(db, task_id, payload, actor=current_user)


@tasks_router.post(
    "/{task_id}/review",
    response_model=TaskSummaryRead,
    summary="Manager/Admin Approve or Reject Submitted Task",
)
def api_review_task(
    task_id: uuid.UUID,
    payload: TaskReviewRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> TaskSummaryRead:
    return review_task_submission(db, task_id, payload, actor=current_user)


@tasks_router.get(
    "/{task_id}/history",
    response_model=list[TaskStatusHistoryRead],
    summary="Get Task Status Transition History",
)
def api_task_history(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TaskStatusHistoryRead]:
    task = _load_task_full(db, task_id)
    assert_task_access(db, task, current_user)
    rows = db.scalars(
        select(TaskStatusHistory)
        .where(TaskStatusHistory.task_id == task_id)
        .order_by(TaskStatusHistory.changed_at.desc())
    ).all()
    return [TaskStatusHistoryRead.model_validate(r) for r in rows]


@tasks_router.get(
    "/{task_id}/comments",
    response_model=list[TaskCommentRead],
    summary="List Task Comments",
)
def api_list_comments(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TaskCommentRead]:
    task = _load_task_full(db, task_id)
    assert_task_access(db, task, current_user)
    is_privileged = current_user.role in (UserRole.ADMIN, UserRole.MANAGER)
    return [
        TaskCommentRead.model_validate(c)
        for c in sorted(task.comments, key=lambda x: ensure_utc(x.created_at) or datetime.now(UTC))
        if is_privileged or not c.is_internal
    ]


@tasks_router.post(
    "/{task_id}/comments",
    response_model=TaskCommentRead,
    status_code=status.HTTP_201_CREATED,
    summary="Add Task Comment or Reply",
)
def api_add_comment(
    task_id: uuid.UUID,
    payload: TaskCommentCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskCommentRead:
    return add_task_comment(db, task_id, payload, actor=current_user)


@tasks_router.post(
    "/{task_id}/attachments",
    response_model=TaskAttachmentRead,
    status_code=status.HTTP_201_CREATED,
    summary="Upload Task Attachment or Deliverable",
)
async def api_upload_attachment(
    task_id: uuid.UUID,
    file: UploadFile = File(...),
    is_deliverable: bool = Form(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskAttachmentRead:
    return await upload_task_attachment(
        db, task_id, file=file, is_deliverable=is_deliverable, actor=current_user
    )


@tasks_router.get(
    "/{task_id}/attachments/{attachment_id}/download",
    summary="Download Authorized Task Attachment",
)
def api_download_attachment(
    task_id: uuid.UUID,
    attachment_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    task = _load_task_full(db, task_id)
    assert_task_access(db, task, current_user)
    att = db.scalar(
        select(TaskAttachment).where(
            TaskAttachment.id == attachment_id, TaskAttachment.task_id == task_id
        )
    )
    if att is None:
        raise NotFoundError("Attachment not found.")
    file_path = safe_resolve_attachment_path(att.storage_key)
    if not file_path.exists():
        raise NotFoundError("Attachment file missing from secure storage.")
    return Response(
        content=file_path.read_bytes(),
        media_type=att.content_type,
        headers={
            "Content-Disposition": f'attachment; filename="{att.original_filename}"'
        },
    )


# ==================== TASK TIMERS ====================


@tasks_router.post(
    "/{task_id}/timer/start",
    response_model=TaskTimeEntryRead,
    status_code=status.HTTP_201_CREATED,
    summary="Start Task Timer",
)
def api_start_timer(
    task_id: uuid.UUID,
    work_session_id: uuid.UUID | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskTimeEntryRead:
    return start_task_timer(
        db, task_id, actor=current_user, work_session_id=work_session_id
    )


@tasks_router.post(
    "/{task_id}/timer/pause", response_model=TaskTimeEntryRead, summary="Pause Task Timer"
)
def api_pause_timer(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskTimeEntryRead:
    return pause_task_timer(db, task_id, actor=current_user)


@tasks_router.post(
    "/{task_id}/timer/resume", response_model=TaskTimeEntryRead, summary="Resume Task Timer"
)
def api_resume_timer(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskTimeEntryRead:
    return resume_task_timer(db, task_id, actor=current_user)


@tasks_router.post(
    "/{task_id}/timer/stop", response_model=TaskTimeEntryRead, summary="Stop Task Timer"
)
def api_stop_timer(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskTimeEntryRead:
    return stop_task_timer(db, task_id, actor=current_user)


@tasks_router.get(
    "/{task_id}/time-entries",
    response_model=list[TaskTimeEntryRead],
    summary="List Task Time Entries",
)
def api_task_time_entries(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TaskTimeEntryRead]:
    task = _load_task_full(db, task_id)
    assert_task_access(db, task, current_user)
    rows = db.scalars(
        select(TaskTimeEntry)
        .where(TaskTimeEntry.task_id == task_id)
        .order_by(TaskTimeEntry.started_at.desc())
    ).all()
    return [TaskTimeEntryRead.model_validate(r) for r in rows]


# ==================== NOTIFICATIONS ====================


@notifications_router.get(
    "", response_model=NotificationListResponse, summary="List User Notifications"
)
def api_list_notifications(
    limit: int = Query(default=30, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationListResponse:
    rows = list(
        db.scalars(
            select(AppNotification)
            .where(AppNotification.recipient_user_id == current_user.id)
            .order_by(AppNotification.created_at.desc())
            .limit(limit)
        ).all()
    )
    unread = sum(1 for r in rows if not r.is_read)
    return NotificationListResponse(
        items=[AppNotificationRead.model_validate(r) for r in rows],
        unread_count=unread,
    )


@notifications_router.post(
    "/check-deadlines", summary="Scan and Generate Upcoming/Overdue Task Notifications"
)
def api_check_deadlines(
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    created = check_and_emit_deadline_notifications(db)
    return {"created_count": created}


@notifications_router.post(
    "/{notification_id}/read",
    response_model=AppNotificationRead,
    summary="Mark Notification Read",
)
def api_mark_notification_read(
    notification_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AppNotificationRead:
    notif = db.scalar(select(AppNotification).where(AppNotification.id == notification_id))
    if notif is None:
        raise NotFoundError("Notification not found.")
    if notif.recipient_user_id != current_user.id:
        raise AuthorizationError("Cannot mark another user's notification read.")
    notif.is_read = True
    notif.read_at = datetime.now(UTC)
    db.commit()
    db.refresh(notif)
    return AppNotificationRead.model_validate(notif)


@notifications_router.post(
    "/read-all", summary="Mark All Notifications Read"
)
def api_mark_all_notifications_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    rows = list(
        db.scalars(
            select(AppNotification).where(
                AppNotification.recipient_user_id == current_user.id,
                AppNotification.is_read.is_(False),
            )
        ).all()
    )
    now = datetime.now(UTC)
    for r in rows:
        r.is_read = True
        r.read_at = now
    db.commit()
    return {"marked_read": len(rows)}
