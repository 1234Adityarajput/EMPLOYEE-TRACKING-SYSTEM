import math
import os
import uuid
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

from fastapi import UploadFile, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.core.exceptions import (
    AppException,
    AuthorizationError,
    ConflictError,
    NotFoundError,
)
from app.models.department import Department
from app.models.employee import Employee
from app.models.task_management import (
    AppNotification,
    NotificationCategory,
    Project,
    ProjectMember,
    ProjectMilestone,
    ProjectStatus,
    Task,
    TaskAssignment,
    TaskAttachment,
    TaskComment,
    TaskPriority,
    TaskStatus,
    TaskStatusHistory,
    TaskTimeEntry,
)
from app.models.user import User, UserRole
from app.models.work_session import SessionStatus, WorkSession
from app.schemas.task_management import (
    DepartmentCompletionItem,
    EmployeeWorkloadItem,
    MyTasksResponse,
    ProjectAnalyticsResponse,
    ProjectCreateRequest,
    ProjectDetailResponse,
    ProjectListResponse,
    ProjectMemberRead,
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
    TaskTrendPoint,
    TaskUpdateRequest,
)
from app.services.monitoring_service import ensure_utc, resolve_employee_for_user

MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024
ALLOWED_ATTACHMENT_EXTS = {
    ".pdf", ".txt", ".md", ".csv", ".json", ".png", ".jpg", ".jpeg", ".zip", ".docx", ".xlsx"
}

VALID_TASK_TRANSITIONS: dict[TaskStatus, set[TaskStatus]] = {
    TaskStatus.TO_DO: {TaskStatus.IN_PROGRESS, TaskStatus.BLOCKED, TaskStatus.SUBMITTED},
    TaskStatus.IN_PROGRESS: {TaskStatus.TO_DO, TaskStatus.BLOCKED, TaskStatus.SUBMITTED},
    TaskStatus.BLOCKED: {TaskStatus.TO_DO, TaskStatus.IN_PROGRESS},
    TaskStatus.SUBMITTED: {TaskStatus.UNDER_REVIEW, TaskStatus.IN_PROGRESS, TaskStatus.COMPLETED, TaskStatus.REJECTED},
    TaskStatus.UNDER_REVIEW: {TaskStatus.COMPLETED, TaskStatus.REJECTED, TaskStatus.IN_PROGRESS},
    TaskStatus.REJECTED: {TaskStatus.IN_PROGRESS, TaskStatus.SUBMITTED},
    TaskStatus.COMPLETED: {TaskStatus.IN_PROGRESS},
}


def get_task_attachment_root() -> Path:
    configured = os.getenv("WORKFORCE360_UPLOAD_DIR")
    if configured:
        return Path(configured) / "task_attachments"
    return Path(__file__).resolve().parents[3] / "uploads" / "task_attachments"


def safe_resolve_attachment_path(storage_key: str) -> Path:
    root = get_task_attachment_root().resolve()
    target = (root / storage_key).resolve()
    if not target.is_relative_to(root):
        raise AuthorizationError("Invalid attachment storage key.")
    return target


def resolve_task_date_bounds(
    date_range: TaskDateRangeFilter,
    start_date: date | None,
    end_date: date | None,
) -> tuple[date, date]:
    today = datetime.now(UTC).date()
    if date_range == "today":
        return today, today
    if date_range == "week":
        return today - timedelta(days=6), today
    if date_range == "custom" and start_date and end_date:
        return min(start_date, end_date), max(start_date, end_date)
    return today - timedelta(days=29), today


def create_notification_once(
    db: Session,
    *,
    recipient_user_id: uuid.UUID | None,
    category: NotificationCategory,
    title: str,
    message: str,
    employee_id: uuid.UUID | None = None,
    task_id: uuid.UUID | None = None,
    dedup_key: str | None = None,
) -> None:
    if recipient_user_id is None:
        return
    from app.services.phase12_service import (
        dispatch_notification,
        is_task_event_enabled_for_org,
    )

    if category.value.startswith(("task_", "project_", "deadline_")) and not is_task_event_enabled_for_org(
        db, category.value
    ):
        return

    dispatch_notification(
        db,
        recipient_user_id=recipient_user_id,
        category=category,
        title=title,
        message=message,
        employee_id=employee_id,
        task_id=task_id,
        related_entity_type="task" if task_id else None,
        related_entity_id=str(task_id) if task_id else None,
        dedup_key=dedup_key,
    )


def _employee_user_id(db: Session, employee: Employee | None) -> uuid.UUID | None:
    if employee is None:
        return None
    if employee.user_id is not None:
        return employee.user_id
    return db.scalar(
        select(User.id).where(func.lower(User.email) == employee.login_email.lower())
    )


def _manager_user_ids_for_task(db: Session, task: Task) -> list[uuid.UUID]:
    ids: set[uuid.UUID] = set()
    if task.project and task.project.project_manager:
        pm_uid = _employee_user_id(db, task.project.project_manager)
        if pm_uid:
            ids.add(pm_uid)
    admin_ids = db.scalars(
        select(User.id).where(User.role == UserRole.ADMIN, User.is_active.is_(True))
    ).all()
    ids.update(admin_ids)
    return list(ids)


def assert_task_access(db: Session, task: Task, user: User) -> Employee | None:
    if user.role in (UserRole.ADMIN, UserRole.MANAGER):
        return None
    emp = resolve_employee_for_user(db, user)
    if task.assigned_employee_id != emp.id:
        raise AuthorizationError("You may only access tasks assigned to your employee profile.")
    return emp


def _project_to_read(p: Project) -> ProjectRead:
    today = datetime.now(UTC).date()
    active_tasks = [t for t in p.tasks if not t.is_archived]
    completed = sum(1 for t in active_tasks if t.status == TaskStatus.COMPLETED)
    overdue = sum(
        1
        for t in active_tasks
        if t.due_date < today and t.status != TaskStatus.COMPLETED
    )
    pending = len(active_tasks) - completed
    progress = round((completed / len(active_tasks)) * 100.0, 1) if active_tasks else 0.0
    pm = p.project_manager
    return ProjectRead(
        id=p.id,
        name=p.name,
        code=p.code,
        description=p.description,
        client_name=p.client_name,
        start_date=p.start_date,
        end_date=p.end_date,
        project_manager_id=p.project_manager_id,
        project_manager_name=f"{pm.first_name} {pm.last_name}".strip() if pm else None,
        department_id=p.department_id,
        department_name=p.department.name if p.department else None,
        priority=p.priority,
        status=p.status,
        member_count=len(p.members),
        total_tasks=len(active_tasks),
        completed_tasks=completed,
        pending_tasks=pending,
        overdue_tasks=overdue,
        progress_percent=progress,
        created_at=ensure_utc(p.created_at) or datetime.now(UTC),
    )


def _task_to_summary(t: Task) -> TaskSummaryRead:
    today = datetime.now(UTC).date()
    emp = t.assigned_employee
    return TaskSummaryRead(
        id=t.id,
        task_code=t.task_code,
        title=t.title,
        category=t.category,
        project_id=t.project_id,
        project_name=t.project.name if t.project else "Project",
        project_code=t.project.code if t.project else "PRJ",
        assigned_employee_id=t.assigned_employee_id,
        assigned_employee_name=f"{emp.first_name} {emp.last_name}".strip() if emp else None,
        assigned_employee_code=emp.employee_code if emp else None,
        department_id=t.department_id,
        department_name=t.department.name if t.department else None,
        priority=t.priority,
        status=t.status,
        start_date=t.start_date,
        due_date=t.due_date,
        is_overdue=(not t.is_archived and t.due_date < today and t.status != TaskStatus.COMPLETED),
        estimated_hours=float(t.estimated_hours),
        actual_seconds=int(t.actual_seconds),
        progress_percent=int(t.progress_percent),
        is_archived=bool(t.is_archived),
        created_at=ensure_utc(t.created_at) or datetime.now(UTC),
    )


# --- Project Services ---


def list_projects(
    db: Session,
    *,
    search: str | None,
    status_filter: ProjectStatus | None,
    department_id: uuid.UUID | None,
    page: int,
    page_size: int,
) -> ProjectListResponse:
    stmt = select(Project).options(
        selectinload(Project.project_manager),
        selectinload(Project.department),
        selectinload(Project.members),
        selectinload(Project.tasks),
    )
    if status_filter is not None:
        stmt = stmt.where(Project.status == status_filter)
    if department_id is not None:
        stmt = stmt.where(Project.department_id == department_id)
    if search and search.strip():
        pat = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Project.name).like(pat),
                func.lower(Project.code).like(pat),
                func.lower(func.coalesce(Project.client_name, "")).like(pat),
            )
        )
    all_rows = list(db.scalars(stmt.order_by(Project.created_at.desc())).all())
    total = len(all_rows)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    return ProjectListResponse(
        items=[_project_to_read(p) for p in all_rows[offset : offset + page_size]],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def create_project(
    db: Session, payload: ProjectCreateRequest, *, actor: User
) -> ProjectRead:
    code_up = payload.code.strip().upper()
    if db.scalar(select(Project.id).where(func.upper(Project.code) == code_up)):
        raise ConflictError(f"Project code '{code_up}' already exists.")

    p = Project(
        name=payload.name.strip(),
        code=code_up,
        description=payload.description.strip() if payload.description else None,
        client_name=payload.client_name.strip() if payload.client_name else None,
        start_date=payload.start_date,
        end_date=payload.end_date,
        project_manager_id=payload.project_manager_id,
        department_id=payload.department_id,
        priority=payload.priority,
        status=payload.status,
        created_by_user_id=actor.id,
    )
    db.add(p)
    db.flush()

    now = datetime.now(UTC)
    member_ids = set(payload.assigned_employee_ids)
    if payload.project_manager_id:
        member_ids.add(payload.project_manager_id)
    for eid in member_ids:
        db.add(
            ProjectMember(
                project_id=p.id,
                employee_id=eid,
                role="Manager" if eid == payload.project_manager_id else "Contributor",
                assigned_at=now,
            )
        )
        mem_emp = db.scalar(select(Employee).where(Employee.id == eid))
        mem_uid = _employee_user_id(db, mem_emp)
        create_notification_once(
            db,
            recipient_user_id=mem_uid,
            employee_id=eid,
            category=NotificationCategory.PROJECT_ASSIGNED,
            title=f"Project Assigned: {p.code}",
            message=f"You were added to project '{p.name}'.",
            dedup_key=f"proj_assign:{p.id}:{eid}:{int(now.timestamp())}",
        )
    db.commit()
    return get_project_detail(db, p.id).project


def update_project(
    db: Session, project_id: uuid.UUID, payload: ProjectUpdateRequest
) -> ProjectRead:
    p = db.scalar(
        select(Project)
        .where(Project.id == project_id)
        .options(selectinload(Project.members))
    )
    if p is None:
        raise NotFoundError("Project not found.")

    eff_start = payload.start_date or p.start_date
    eff_end = payload.end_date if payload.end_date is not None else p.end_date
    if eff_end is not None and eff_end < eff_start:
        raise AppException(
            "Project end_date cannot precede start_date.",
            code="INVALID_PROJECT_DATES",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    prev_status = p.status
    for field in (
        "name",
        "description",
        "client_name",
        "start_date",
        "end_date",
        "project_manager_id",
        "department_id",
        "priority",
        "status",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(p, field, val.strip() if isinstance(val, str) else val)

    if payload.status is not None and payload.status != prev_status:
        now = datetime.now(UTC)
        for m in p.members:
            mem_emp = db.scalar(select(Employee).where(Employee.id == m.employee_id))
            mem_uid = _employee_user_id(db, mem_emp)
            create_notification_once(
                db,
                recipient_user_id=mem_uid,
                employee_id=m.employee_id,
                category=NotificationCategory.PROJECT_STATUS_CHANGED,
                title=f"Project Status Changed: {p.code}",
                message=f"Project '{p.name}' moved from {prev_status.value} to {p.status.value}.",
                dedup_key=f"proj_status:{p.id}:{p.status.value}:{m.employee_id}:{int(now.timestamp())}",
            )

    if payload.assigned_employee_ids is not None:
        existing_map = {m.employee_id: m for m in p.members}
        desired = set(payload.assigned_employee_ids)
        if p.project_manager_id:
            desired.add(p.project_manager_id)
        for eid, member in list(existing_map.items()):
            if eid not in desired:
                db.delete(member)
        now = datetime.now(UTC)
        for eid in desired:
            if eid not in existing_map:
                db.add(
                    ProjectMember(
                        project_id=p.id,
                        employee_id=eid,
                        role="Manager" if eid == p.project_manager_id else "Contributor",
                        assigned_at=now,
                    )
                )

    db.commit()
    return get_project_detail(db, p.id).project


def get_project_detail(db: Session, project_id: uuid.UUID) -> ProjectDetailResponse:
    p = db.scalar(
        select(Project)
        .where(Project.id == project_id)
        .options(
            selectinload(Project.project_manager),
            selectinload(Project.department),
            selectinload(Project.members).selectinload(ProjectMember.employee),
            selectinload(Project.milestones),
            selectinload(Project.tasks).selectinload(Task.assigned_employee),
            selectinload(Project.tasks).selectinload(Task.department),
        )
    )
    if p is None:
        raise NotFoundError("Project not found.")

    task_ids = [t.id for t in p.tasks]
    recent_hist: list[TaskStatusHistory] = []
    if task_ids:
        recent_hist = list(
            db.scalars(
                select(TaskStatusHistory)
                .where(TaskStatusHistory.task_id.in_(task_ids))
                .order_by(TaskStatusHistory.changed_at.desc())
                .limit(20)
            ).all()
        )

    members = [
        ProjectMemberRead(
            employee_id=m.employee_id,
            employee_name=f"{m.employee.first_name} {m.employee.last_name}".strip(),
            employee_code=m.employee.employee_code,
            designation=m.employee.designation,
            role=m.role,
            assigned_at=ensure_utc(m.assigned_at) or datetime.now(UTC),
        )
        for m in p.members
        if m.employee is not None
    ]
    milestones = [
        ProjectMilestoneRead.model_validate(ms)
        for ms in sorted(p.milestones, key=lambda x: x.due_date)
    ]
    recent_tasks = [
        _task_to_summary(t)
        for t in sorted(
            [t for t in p.tasks if not t.is_archived],
            key=lambda x: x.due_date,
        )[:25]
    ]
    return ProjectDetailResponse(
        project=_project_to_read(p),
        members=members,
        milestones=milestones,
        recent_tasks=recent_tasks,
        recent_activity=[TaskStatusHistoryRead.model_validate(h) for h in recent_hist],
    )


def get_project_analytics(
    db: Session, project_id: uuid.UUID
) -> ProjectAnalyticsResponse:
    p = db.scalar(
        select(Project)
        .where(Project.id == project_id)
        .options(selectinload(Project.tasks))
    )
    if p is None:
        raise NotFoundError("Project not found.")

    today = datetime.now(UTC).date()
    active = [t for t in p.tasks if not t.is_archived]
    breakdown: dict[str, int] = defaultdict(int)
    for t in active:
        breakdown[t.status.value] += 1
    completed = breakdown[TaskStatus.COMPLETED.value]
    awaiting = breakdown[TaskStatus.SUBMITTED.value] + breakdown[TaskStatus.UNDER_REVIEW.value]
    overdue = sum(1 for t in active if t.due_date < today and t.status != TaskStatus.COMPLETED)
    return ProjectAnalyticsResponse(
        project_id=p.id,
        project_name=p.name,
        total_tasks=len(active),
        completed_tasks=completed,
        pending_tasks=len(active) - completed,
        overdue_tasks=overdue,
        awaiting_review_tasks=awaiting,
        progress_percent=round((completed / len(active)) * 100.0, 1) if active else 0.0,
        estimated_hours_total=round(sum(t.estimated_hours for t in active), 2),
        actual_hours_total=round(sum(t.actual_seconds for t in active) / 3600.0, 2),
        status_breakdown=dict(breakdown),
    )


def create_project_milestone(
    db: Session, project_id: uuid.UUID, payload: ProjectMilestoneCreateRequest
) -> ProjectMilestoneRead:
    p = db.scalar(select(Project.id).where(Project.id == project_id))
    if p is None:
        raise NotFoundError("Project not found.")
    ms = ProjectMilestone(
        project_id=project_id,
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        due_date=payload.due_date,
    )
    db.add(ms)
    db.commit()
    db.refresh(ms)
    return ProjectMilestoneRead.model_validate(ms)


# --- Task Services ---


def _next_task_code(db: Session) -> str:
    cnt = int(db.scalar(select(func.count()).select_from(Task)) or 0) + 1
    while True:
        code = f"TSK-{1000 + cnt}"
        if db.scalar(select(Task.id).where(Task.task_code == code)) is None:
            return code
        cnt += 1


def _load_task_full(db: Session, task_id: uuid.UUID) -> Task:
    t = db.scalar(
        select(Task)
        .where(Task.id == task_id)
        .options(
            selectinload(Task.project).selectinload(Project.project_manager),
            selectinload(Task.assigned_employee),
            selectinload(Task.department),
            selectinload(Task.comments),
            selectinload(Task.attachments),
            selectinload(Task.time_entries),
            selectinload(Task.status_history),
        )
    )
    if t is None:
        raise NotFoundError("Task not found.")
    return t


def create_task(db: Session, payload: TaskCreateRequest, *, actor: User) -> TaskSummaryRead:
    proj = db.scalar(select(Project).where(Project.id == payload.project_id))
    if proj is None:
        raise NotFoundError("Referenced project not found.")

    emp: Employee | None = None
    if payload.assigned_employee_id is not None:
        emp = db.scalar(select(Employee).where(Employee.id == payload.assigned_employee_id))
        if emp is None:
            raise NotFoundError("Assigned employee not found.")

    dept_id = payload.department_id or (emp.department_id if emp else proj.department_id)
    now = datetime.now(UTC)

    task = Task(
        task_code=_next_task_code(db),
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        additional_instructions=(
            payload.additional_instructions.strip()
            if payload.additional_instructions
            else None
        ),
        category=payload.category.strip(),
        project_id=proj.id,
        assigned_employee_id=emp.id if emp else None,
        department_id=dept_id,
        priority=payload.priority,
        status=payload.status,
        start_date=payload.start_date,
        due_date=payload.due_date,
        estimated_hours=payload.estimated_hours,
        created_by_user_id=actor.id,
    )
    db.add(task)
    db.flush()

    db.add(
        TaskStatusHistory(
            task_id=task.id,
            from_status=None,
            to_status=task.status,
            changed_by_user_id=actor.id,
            changed_by_name=actor.full_name,
            comment="Task created",
            changed_at=now,
        )
    )

    if emp is not None:
        db.add(
            TaskAssignment(
                task_id=task.id,
                employee_id=emp.id,
                assigned_by_user_id=actor.id,
                assigned_at=now,
                is_active=True,
            )
        )
        emp_uid = _employee_user_id(db, emp)
        create_notification_once(
            db,
            recipient_user_id=emp_uid,
            employee_id=emp.id,
            task_id=task.id,
            category=NotificationCategory.TASK_ASSIGNED,
            title=f"New Task Assigned: {task.task_code}",
            message=f"{task.title} (Due {task.due_date.isoformat()})",
            dedup_key=f"task_assigned:{task.id}:{emp.id}",
        )

    db.commit()
    loaded = _load_task_full(db, task.id)
    return _task_to_summary(loaded)


def update_task(
    db: Session, task_id: uuid.UUID, payload: TaskUpdateRequest, *, actor: User
) -> TaskSummaryRead:
    task = _load_task_full(db, task_id)
    eff_start = payload.start_date or task.start_date
    eff_due = payload.due_date or task.due_date
    if eff_due < eff_start:
        raise AppException(
            "Task due_date cannot precede start_date.",
            code="INVALID_DEADLINE",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    prev_emp_id = task.assigned_employee_id
    prev_priority = task.priority
    for field in (
        "title",
        "description",
        "additional_instructions",
        "category",
        "project_id",
        "department_id",
        "priority",
        "start_date",
        "due_date",
        "estimated_hours",
        "progress_percent",
        "work_notes",
        "is_archived",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(task, field, val.strip() if isinstance(val, str) else val)

    if payload.priority is not None and payload.priority != prev_priority and task.assigned_employee:
        emp_uid = _employee_user_id(db, task.assigned_employee)
        create_notification_once(
            db,
            recipient_user_id=emp_uid,
            employee_id=task.assigned_employee_id,
            task_id=task.id,
            category=NotificationCategory.TASK_PRIORITY_CHANGED,
            title=f"Priority Updated: {task.task_code}",
            message=f"'{task.title}' priority changed from {prev_priority.value} to {task.priority.value}.",
            dedup_key=f"task_prio:{task.id}:{task.priority.value}:{int(datetime.now(UTC).timestamp())}",
        )

    if (
        payload.assigned_employee_id is not None
        and payload.assigned_employee_id != prev_emp_id
    ):
        new_emp = db.scalar(
            select(Employee).where(Employee.id == payload.assigned_employee_id)
        )
        if new_emp is None:
            raise NotFoundError("Assigned employee not found.")
        for old_a in task.assignments:
            old_a.is_active = False
        now = datetime.now(UTC)
        task.assigned_employee_id = new_emp.id
        db.add(
            TaskAssignment(
                task_id=task.id,
                employee_id=new_emp.id,
                assigned_by_user_id=actor.id,
                assigned_at=now,
                is_active=True,
            )
        )
        emp_uid = _employee_user_id(db, new_emp)
        create_notification_once(
            db,
            recipient_user_id=emp_uid,
            employee_id=new_emp.id,
            task_id=task.id,
            category=NotificationCategory.TASK_REASSIGNED,
            title=f"Task Reassigned: {task.task_code}",
            message=f"You were assigned '{task.title}' (Due {task.due_date.isoformat()}).",
            dedup_key=f"task_reassigned:{task.id}:{new_emp.id}:{int(now.timestamp())}",
        )

    db.commit()
    return _task_to_summary(_load_task_full(db, task.id))


def transition_task_status(
    db: Session,
    task_id: uuid.UUID,
    payload: TaskStatusUpdateRequest,
    *,
    actor: User,
) -> TaskSummaryRead:
    task = _load_task_full(db, task_id)
    is_privileged = actor.role in (UserRole.ADMIN, UserRole.MANAGER)
    if not is_privileged:
        assert_task_access(db, task, actor)
        if payload.status in (TaskStatus.COMPLETED, TaskStatus.REJECTED, TaskStatus.UNDER_REVIEW):
            raise AuthorizationError(
                "Only Managers or Administrators can mark tasks Under Review, Completed, or Rejected."
            )

    prev = task.status
    target = payload.status
    if target != prev and target not in VALID_TASK_TRANSITIONS.get(prev, set()):
        raise ConflictError(
            message=f"Invalid task status transition from '{prev.value}' to '{target.value}'.",
            code="INVALID_TASK_TRANSITION",
        )

    now = datetime.now(UTC)
    task.status = target
    if payload.progress_percent is not None:
        task.progress_percent = payload.progress_percent
    elif target == TaskStatus.COMPLETED:
        task.progress_percent = 100
    if payload.work_notes is not None:
        task.work_notes = payload.work_notes.strip() or None
    if target == TaskStatus.SUBMITTED:
        task.submitted_at = now

    db.add(
        TaskStatusHistory(
            task_id=task.id,
            from_status=prev,
            to_status=target,
            changed_by_user_id=actor.id,
            changed_by_name=actor.full_name,
            comment=payload.comment.strip() if payload.comment else None,
            changed_at=now,
        )
    )
    db.commit()
    return _task_to_summary(_load_task_full(db, task.id))


def submit_task_for_review(
    db: Session, task_id: uuid.UUID, payload: TaskSubmitRequest, *, actor: User
) -> TaskSummaryRead:
    task = _load_task_full(db, task_id)
    assert_task_access(db, task, actor)
    if task.status not in (
        TaskStatus.TO_DO,
        TaskStatus.IN_PROGRESS,
        TaskStatus.REJECTED,
    ):
        raise ConflictError(
            message=f"Cannot submit task from status '{task.status.value}'.",
            code="INVALID_TASK_SUBMISSION",
        )

    now = datetime.now(UTC)
    prev = task.status
    task.status = TaskStatus.SUBMITTED
    task.progress_percent = 100
    task.submitted_at = now
    if payload.work_notes:
        task.work_notes = payload.work_notes.strip()

    db.add(
        TaskStatusHistory(
            task_id=task.id,
            from_status=prev,
            to_status=TaskStatus.SUBMITTED,
            changed_by_user_id=actor.id,
            changed_by_name=actor.full_name,
            comment=payload.comment.strip() if payload.comment else "Submitted for review",
            changed_at=now,
        )
    )

    for mgr_uid in _manager_user_ids_for_task(db, task):
        create_notification_once(
            db,
            recipient_user_id=mgr_uid,
            task_id=task.id,
            category=NotificationCategory.TASK_SUBMITTED,
            title=f"Task Submitted for Review: {task.task_code}",
            message=f"{actor.full_name} submitted '{task.title}'.",
            dedup_key=f"task_submitted:{task.id}:{mgr_uid}:{int(now.timestamp())}",
        )

    db.commit()
    return _task_to_summary(_load_task_full(db, task.id))


def review_task_submission(
    db: Session, task_id: uuid.UUID, payload: TaskReviewRequest, *, actor: User
) -> TaskSummaryRead:
    task = _load_task_full(db, task_id)
    if task.status not in (TaskStatus.SUBMITTED, TaskStatus.UNDER_REVIEW):
        raise ConflictError(
            message=f"Only submitted or under-review tasks can be reviewed (current: '{task.status.value}').",
            code="INVALID_REVIEW_STATE",
        )

    now = datetime.now(UTC)
    prev = task.status
    if payload.decision == "approve":
        next_status = TaskStatus.COMPLETED
        notif_cat = NotificationCategory.TASK_APPROVED
        notif_title = f"Task Approved: {task.task_code}"
        notif_msg = f"'{task.title}' was approved by {actor.full_name}."
        task.progress_percent = 100
    else:
        # Workflow rule: rejected task returns to In Progress with review comments
        next_status = TaskStatus.IN_PROGRESS
        notif_cat = NotificationCategory.TASK_REJECTED
        notif_title = f"Changes Requested: {task.task_code}"
        notif_msg = f"'{task.title}' returned to In Progress: {payload.review_comments}"

    task.status = next_status
    task.reviewed_at = now
    task.reviewed_by_user_id = actor.id
    task.review_comments = payload.review_comments.strip() if payload.review_comments else None

    db.add(
        TaskStatusHistory(
            task_id=task.id,
            from_status=prev,
            to_status=next_status,
            changed_by_user_id=actor.id,
            changed_by_name=actor.full_name,
            comment=task.review_comments or ("Approved" if payload.decision == "approve" else "Rejected"),
            changed_at=now,
        )
    )

    if task.assigned_employee is not None:
        emp_uid = _employee_user_id(db, task.assigned_employee)
        create_notification_once(
            db,
            recipient_user_id=emp_uid,
            employee_id=task.assigned_employee_id,
            task_id=task.id,
            category=notif_cat,
            title=notif_title,
            message=notif_msg,
            dedup_key=f"task_review:{task.id}:{payload.decision}:{int(now.timestamp())}",
        )

    db.commit()
    return _task_to_summary(_load_task_full(db, task.id))


# --- Comments & Attachments ---


def add_task_comment(
    db: Session, task_id: uuid.UUID, payload: TaskCommentCreateRequest, *, actor: User
) -> TaskCommentRead:
    task = _load_task_full(db, task_id)
    assert_task_access(db, task, actor)
    if payload.is_internal and actor.role not in (UserRole.ADMIN, UserRole.MANAGER):
        raise AuthorizationError("Only managers/admins can post internal comments.")

    c = TaskComment(
        task_id=task.id,
        author_user_id=actor.id,
        author_name=actor.full_name,
        parent_comment_id=payload.parent_comment_id,
        body=payload.body.strip(),
        is_internal=payload.is_internal,
    )
    db.add(c)
    db.flush()

    if not payload.is_internal:
        now_ts = int(datetime.now(UTC).timestamp())
        if actor.role in (UserRole.ADMIN, UserRole.MANAGER) and task.assigned_employee:
            emp_uid = _employee_user_id(db, task.assigned_employee)
            if emp_uid and emp_uid != actor.id:
                create_notification_once(
                    db,
                    recipient_user_id=emp_uid,
                    employee_id=task.assigned_employee_id,
                    task_id=task.id,
                    category=NotificationCategory.TASK_COMMENT,
                    title=f"New Comment on {task.task_code}",
                    message=f"{actor.full_name}: {c.body[:120]}",
                    dedup_key=f"task_comment:{c.id}:{emp_uid}",
                )
        else:
            for mgr_uid in _manager_user_ids_for_task(db, task):
                if mgr_uid != actor.id:
                    create_notification_once(
                        db,
                        recipient_user_id=mgr_uid,
                        task_id=task.id,
                        category=NotificationCategory.TASK_COMMENT,
                        title=f"Employee Comment on {task.task_code}",
                        message=f"{actor.full_name}: {c.body[:120]}",
                        dedup_key=f"task_comment:{c.id}:{mgr_uid}:{now_ts}",
                    )

    db.commit()
    db.refresh(c)
    return TaskCommentRead.model_validate(c)


async def upload_task_attachment(
    db: Session,
    task_id: uuid.UUID,
    *,
    file: UploadFile,
    is_deliverable: bool,
    actor: User,
) -> TaskAttachmentRead:
    task = _load_task_full(db, task_id)
    assert_task_access(db, task, actor)

    orig_name = Path(file.filename or "attachment.bin").name
    ext = Path(orig_name).suffix.lower()
    if ext not in ALLOWED_ATTACHMENT_EXTS:
        raise AppException(
            f"Unsupported attachment extension '{ext}'.",
            code="INVALID_ATTACHMENT_TYPE",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )
    raw = await file.read()
    if not raw:
        raise AppException(
            "Uploaded attachment is empty.",
            code="EMPTY_ATTACHMENT",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )
    if len(raw) > MAX_ATTACHMENT_BYTES:
        raise AppException(
            "Attachment exceeds 15 MB limit.",
            code="ATTACHMENT_TOO_LARGE",
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        )

    storage_dir = get_task_attachment_root() / str(task.id)
    storage_dir.mkdir(parents=True, exist_ok=True)
    stored_name = f"{uuid.uuid4()}{ext}"
    (storage_dir / stored_name).write_bytes(raw)

    att = TaskAttachment(
        task_id=task.id,
        uploaded_by_user_id=actor.id,
        uploaded_by_name=actor.full_name,
        original_filename=orig_name[:255],
        storage_key=str(Path(str(task.id)) / stored_name),
        content_type=file.content_type or "application/octet-stream",
        file_size_bytes=len(raw),
        is_deliverable=is_deliverable,
        uploaded_at=datetime.now(UTC),
    )
    db.add(att)
    db.commit()
    db.refresh(att)
    return TaskAttachmentRead.model_validate(att)


# --- Task Timers ---


def _recompute_task_actual_seconds(db: Session, task: Task) -> None:
    total = int(
        db.scalar(
            select(func.coalesce(func.sum(TaskTimeEntry.duration_seconds), 0)).where(
                TaskTimeEntry.task_id == task.id
            )
        )
        or 0
    )
    task.actual_seconds = total


def start_task_timer(
    db: Session,
    task_id: uuid.UUID,
    *,
    actor: User,
    work_session_id: uuid.UUID | None = None,
    notes: str | None = None,
) -> TaskTimeEntryRead:
    task = _load_task_full(db, task_id)
    emp = assert_task_access(db, task, actor)
    if emp is None:
        emp = resolve_employee_for_user(db, actor)

    # Prevent multiple conflicting active/unpaused task timers for this employee
    existing_running = db.scalar(
        select(TaskTimeEntry).where(
            TaskTimeEntry.employee_id == emp.id,
            TaskTimeEntry.ended_at.is_(None),
            TaskTimeEntry.is_paused.is_(False),
        )
    )
    if existing_running is not None:
        raise ConflictError(
            message="Another task timer is already active. Pause or stop it before starting a new timer.",
            code="ACTIVE_TASK_TIMER_EXISTS",
        )

    ws: WorkSession | None = None
    if work_session_id is not None:
        ws = db.scalar(
            select(WorkSession).where(
                WorkSession.id == work_session_id,
                WorkSession.employee_id == emp.id,
            )
        )
    else:
        ws = db.scalar(
            select(WorkSession)
            .where(
                WorkSession.employee_id == emp.id,
                WorkSession.status == SessionStatus.ACTIVE,
            )
            .order_by(WorkSession.started_at.desc())
        )

    now = datetime.now(UTC)
    if task.status == TaskStatus.TO_DO:
        task.status = TaskStatus.IN_PROGRESS
        db.add(
            TaskStatusHistory(
                task_id=task.id,
                from_status=TaskStatus.TO_DO,
                to_status=TaskStatus.IN_PROGRESS,
                changed_by_user_id=actor.id,
                changed_by_name=actor.full_name,
                comment="Started task timer",
                changed_at=now,
            )
        )

    entry = TaskTimeEntry(
        task_id=task.id,
        project_id=task.project_id,
        employee_id=emp.id,
        work_session_id=ws.id if ws else None,
        started_at=now,
        last_resumed_at=now,
        duration_seconds=0,
        is_paused=False,
        notes=notes.strip() if notes else None,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return TaskTimeEntryRead.model_validate(entry)


def pause_task_timer(db: Session, task_id: uuid.UUID, *, actor: User) -> TaskTimeEntryRead:
    emp = resolve_employee_for_user(db, actor)
    entry = db.scalar(
        select(TaskTimeEntry)
        .where(
            TaskTimeEntry.task_id == task_id,
            TaskTimeEntry.employee_id == emp.id,
            TaskTimeEntry.ended_at.is_(None),
            TaskTimeEntry.is_paused.is_(False),
        )
        .order_by(TaskTimeEntry.started_at.desc())
    )
    if entry is None:
        raise NotFoundError("No active unpaused timer found for this task.")

    now = datetime.now(UTC)
    resumed = ensure_utc(entry.last_resumed_at or entry.started_at) or now
    delta = max(0, int((now - resumed).total_seconds()))
    entry.duration_seconds += delta
    entry.is_paused = True
    entry.last_resumed_at = None

    task = _load_task_full(db, task_id)
    _recompute_task_actual_seconds(db, task)
    db.commit()
    db.refresh(entry)
    return TaskTimeEntryRead.model_validate(entry)


def resume_task_timer(db: Session, task_id: uuid.UUID, *, actor: User) -> TaskTimeEntryRead:
    emp = resolve_employee_for_user(db, actor)
    running_other = db.scalar(
        select(TaskTimeEntry).where(
            TaskTimeEntry.employee_id == emp.id,
            TaskTimeEntry.ended_at.is_(None),
            TaskTimeEntry.is_paused.is_(False),
        )
    )
    if running_other is not None:
        raise ConflictError(
            message="Another active task timer is already running.",
            code="ACTIVE_TASK_TIMER_EXISTS",
        )

    entry = db.scalar(
        select(TaskTimeEntry)
        .where(
            TaskTimeEntry.task_id == task_id,
            TaskTimeEntry.employee_id == emp.id,
            TaskTimeEntry.ended_at.is_(None),
            TaskTimeEntry.is_paused.is_(True),
        )
        .order_by(TaskTimeEntry.started_at.desc())
    )
    if entry is None:
        raise NotFoundError("No paused timer found to resume for this task.")

    now = datetime.now(UTC)
    entry.is_paused = False
    entry.last_resumed_at = now
    db.commit()
    db.refresh(entry)
    return TaskTimeEntryRead.model_validate(entry)


def stop_task_timer(db: Session, task_id: uuid.UUID, *, actor: User) -> TaskTimeEntryRead:
    emp = resolve_employee_for_user(db, actor)
    entry = db.scalar(
        select(TaskTimeEntry)
        .where(
            TaskTimeEntry.task_id == task_id,
            TaskTimeEntry.employee_id == emp.id,
            TaskTimeEntry.ended_at.is_(None),
        )
        .order_by(TaskTimeEntry.started_at.desc())
    )
    if entry is None:
        raise NotFoundError("No open timer found for this task.")

    now = datetime.now(UTC)
    if not entry.is_paused:
        resumed = ensure_utc(entry.last_resumed_at or entry.started_at) or now
        entry.duration_seconds += max(0, int((now - resumed).total_seconds()))
    entry.is_paused = False
    entry.ended_at = now
    entry.last_resumed_at = None

    task = _load_task_full(db, task_id)
    _recompute_task_actual_seconds(db, task)
    db.commit()
    db.refresh(entry)
    return TaskTimeEntryRead.model_validate(entry)


# --- Listing, My Tasks, Analytics, Calendar, Workload ---


def list_tasks(
    db: Session,
    *,
    actor: User,
    search: str | None,
    project_id: uuid.UUID | None,
    employee_id: uuid.UUID | None,
    department_id: uuid.UUID | None,
    priority: TaskPriority | None,
    status_filter: TaskStatus | None,
    overdue_only: bool,
    include_archived: bool,
    sort_by: str,
    sort_order: str,
    page: int,
    page_size: int,
) -> TaskListResponse:
    stmt = select(Task).options(
        selectinload(Task.project),
        selectinload(Task.assigned_employee),
        selectinload(Task.department),
    )
    if actor.role not in (UserRole.ADMIN, UserRole.MANAGER):
        own_emp = resolve_employee_for_user(db, actor)
        stmt = stmt.where(Task.assigned_employee_id == own_emp.id)
    elif employee_id is not None:
        stmt = stmt.where(Task.assigned_employee_id == employee_id)

    if not include_archived:
        stmt = stmt.where(Task.is_archived.is_(False))
    if project_id is not None:
        stmt = stmt.where(Task.project_id == project_id)
    if department_id is not None:
        stmt = stmt.where(Task.department_id == department_id)
    if priority is not None:
        stmt = stmt.where(Task.priority == priority)
    if status_filter is not None:
        stmt = stmt.where(Task.status == status_filter)
    if overdue_only:
        today = datetime.now(UTC).date()
        stmt = stmt.where(Task.due_date < today, Task.status != TaskStatus.COMPLETED)
    if search and search.strip():
        pat = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Task.title).like(pat),
                func.lower(Task.task_code).like(pat),
            )
        )

    rows = list(db.scalars(stmt).all())
    reverse = sort_order != "asc"
    if sort_by == "due_date":
        rows.sort(key=lambda t: t.due_date, reverse=reverse)
    elif sort_by == "priority":
        order = {
            TaskPriority.LOW: 1,
            TaskPriority.MEDIUM: 2,
            TaskPriority.HIGH: 3,
            TaskPriority.CRITICAL: 4,
        }
        rows.sort(key=lambda t: order[t.priority], reverse=reverse)
    else:
        rows.sort(key=lambda t: ensure_utc(t.created_at) or datetime.now(UTC), reverse=reverse)

    total = len(rows)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    return TaskListResponse(
        items=[_task_to_summary(r) for r in rows[offset : offset + page_size]],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def get_my_tasks(db: Session, *, actor: User) -> MyTasksResponse:
    emp = resolve_employee_for_user(db, actor)
    rows = list(
        db.scalars(
            select(Task)
            .where(Task.assigned_employee_id == emp.id, Task.is_archived.is_(False))
            .options(
                selectinload(Task.project),
                selectinload(Task.assigned_employee),
                selectinload(Task.department),
            )
            .order_by(Task.due_date.asc())
        ).all()
    )
    today = datetime.now(UTC).date()
    pending = sum(
        1
        for r in rows
        if r.status in (TaskStatus.TO_DO, TaskStatus.BLOCKED, TaskStatus.REJECTED)
    )
    in_prog = sum(1 for r in rows if r.status == TaskStatus.IN_PROGRESS)
    due_today = sum(
        1 for r in rows if r.due_date == today and r.status != TaskStatus.COMPLETED
    )
    overdue = sum(
        1 for r in rows if r.due_date < today and r.status != TaskStatus.COMPLETED
    )
    completed = sum(1 for r in rows if r.status == TaskStatus.COMPLETED)
    return MyTasksResponse(
        total_assigned=len(rows),
        pending_count=pending,
        in_progress_count=in_prog,
        due_today_count=due_today,
        overdue_count=overdue,
        completed_count=completed,
        items=[_task_to_summary(r) for r in rows],
    )


def build_task_analytics(
    db: Session,
    *,
    date_range: TaskDateRangeFilter,
    start_date: date | None,
    end_date: date | None,
    department_id: uuid.UUID | None,
    project_id: uuid.UUID | None,
) -> TaskAnalyticsResponse:
    s_day, e_day = resolve_task_date_bounds(date_range, start_date, end_date)
    today = datetime.now(UTC).date()

    stmt = (
        select(Task)
        .where(Task.is_archived.is_(False))
        .options(selectinload(Task.department))
    )
    if department_id is not None:
        stmt = stmt.where(Task.department_id == department_id)
    if project_id is not None:
        stmt = stmt.where(Task.project_id == project_id)

    all_tasks = list(db.scalars(stmt).all())
    in_window = [
        t
        for t in all_tasks
        if s_day <= (ensure_utc(t.created_at) or datetime.now(UTC)).date() <= e_day
        or s_day <= t.due_date <= e_day
    ]

    dist: dict[str, int] = {st.value: 0 for st in TaskStatus}
    for t in in_window:
        dist[t.status.value] += 1

    pending = (
        dist[TaskStatus.TO_DO.value]
        + dist[TaskStatus.BLOCKED.value]
        + dist[TaskStatus.REJECTED.value]
    )
    in_prog = dist[TaskStatus.IN_PROGRESS.value]
    completed = dist[TaskStatus.COMPLETED.value]
    awaiting = (
        dist[TaskStatus.SUBMITTED.value] + dist[TaskStatus.UNDER_REVIEW.value]
    )
    overdue = sum(
        1 for t in in_window if t.due_date < today and t.status != TaskStatus.COMPLETED
    )

    # Trend across [s_day, e_day] (cap 35 days for chart readability)
    created_by_day: dict[str, int] = defaultdict(int)
    completed_by_day: dict[str, int] = defaultdict(int)
    for t in all_tasks:
        c_day = (ensure_utc(t.created_at) or datetime.now(UTC)).date().isoformat()
        created_by_day[c_day] += 1
        if t.status == TaskStatus.COMPLETED:
            u_day = (ensure_utc(t.updated_at) or datetime.now(UTC)).date().isoformat()
            completed_by_day[u_day] += 1

    span = min(35, max(0, (e_day - s_day).days) + 1)
    trend = []
    for i in range(span):
        d_iso = (s_day + timedelta(days=i)).isoformat()
        trend.append(
            TaskTrendPoint(
                date=d_iso,
                created_count=created_by_day.get(d_iso, 0),
                completed_count=completed_by_day.get(d_iso, 0),
            )
        )

    by_dept: dict[tuple[uuid.UUID | None, str], list[Task]] = defaultdict(list)
    for t in in_window:
        by_dept[(t.department_id, t.department.name if t.department else "Unassigned")].append(t)

    dept_items = []
    for (did, dname), grp in by_dept.items():
        comp = sum(1 for t in grp if t.status == TaskStatus.COMPLETED)
        dept_items.append(
            DepartmentCompletionItem(
                department_id=did,
                department_name=dname,
                total_tasks=len(grp),
                completed_tasks=comp,
                completion_rate=round((comp / len(grp)) * 100.0, 1) if grp else 0.0,
            )
        )
    dept_items.sort(key=lambda x: x.total_tasks, reverse=True)

    return TaskAnalyticsResponse(
        total_tasks=len(in_window),
        pending_tasks=pending,
        in_progress_tasks=in_prog,
        completed_tasks=completed,
        overdue_tasks=overdue,
        awaiting_review_tasks=awaiting,
        status_distribution=dist,
        daily_trend=trend,
        department_completion=dept_items,
    )


def get_task_calendar_items(
    db: Session,
    *,
    actor: User,
    start_date: date | None,
    end_date: date | None,
    project_id: uuid.UUID | None,
    employee_id: uuid.UUID | None,
) -> list[TaskCalendarItem]:
    today = datetime.now(UTC).date()
    s_day = start_date or (today - timedelta(days=15))
    e_day = end_date or (today + timedelta(days=30))

    stmt = (
        select(Task)
        .where(
            Task.is_archived.is_(False),
            Task.due_date >= s_day,
            Task.start_date <= e_day,
        )
        .options(selectinload(Task.project), selectinload(Task.assigned_employee))
    )
    if actor.role not in (UserRole.ADMIN, UserRole.MANAGER):
        own_emp = resolve_employee_for_user(db, actor)
        stmt = stmt.where(Task.assigned_employee_id == own_emp.id)
    elif employee_id is not None:
        stmt = stmt.where(Task.assigned_employee_id == employee_id)
    if project_id is not None:
        stmt = stmt.where(Task.project_id == project_id)

    items: list[TaskCalendarItem] = []
    for t in db.scalars(stmt).all():
        emp = t.assigned_employee
        items.append(
            TaskCalendarItem(
                id=t.id,
                item_type="task",
                task_code=t.task_code,
                title=t.title,
                project_id=t.project_id,
                project_name=t.project.name if t.project else "Project",
                assigned_employee_id=t.assigned_employee_id,
                assigned_employee_name=(
                    f"{emp.first_name} {emp.last_name}".strip() if emp else None
                ),
                start_date=t.start_date,
                due_date=t.due_date,
                status=t.status.value,
                priority=t.priority.value,
                is_overdue=t.due_date < today and t.status != TaskStatus.COMPLETED,
            )
        )

    ms_stmt = (
        select(ProjectMilestone)
        .where(ProjectMilestone.due_date >= s_day, ProjectMilestone.due_date <= e_day)
        .options(selectinload(ProjectMilestone.project))
    )
    if project_id is not None:
        ms_stmt = ms_stmt.where(ProjectMilestone.project_id == project_id)
    for m in db.scalars(ms_stmt).all():
        items.append(
            TaskCalendarItem(
                id=m.id,
                item_type="milestone",
                task_code=None,
                title=f"Milestone: {m.title}",
                project_id=m.project_id,
                project_name=m.project.name if m.project else "Project",
                assigned_employee_id=None,
                assigned_employee_name=None,
                start_date=m.due_date,
                due_date=m.due_date,
                status="completed" if m.is_completed else "milestone",
                priority=None,
                is_overdue=(not m.is_completed and m.due_date < today),
            )
        )

    items.sort(key=lambda i: i.due_date)
    return items


def get_employee_workload(
    db: Session, *, department_id: uuid.UUID | None = None
) -> list[EmployeeWorkloadItem]:
    today = datetime.now(UTC).date()
    emp_stmt = select(Employee).options(selectinload(Employee.department))
    if department_id is not None:
        emp_stmt = emp_stmt.where(Employee.department_id == department_id)
    employees = list(db.scalars(emp_stmt).all())

    tasks = list(
        db.scalars(select(Task).where(Task.is_archived.is_(False))).all()
    )
    by_emp: dict[uuid.UUID, list[Task]] = defaultdict(list)
    for t in tasks:
        if t.assigned_employee_id:
            by_emp[t.assigned_employee_id].append(t)

    out: list[EmployeeWorkloadItem] = []
    for emp in employees:
        etasks = by_emp.get(emp.id, [])
        active = sum(
            1
            for t in etasks
            if t.status in (TaskStatus.IN_PROGRESS, TaskStatus.SUBMITTED, TaskStatus.UNDER_REVIEW)
        )
        pending = sum(
            1
            for t in etasks
            if t.status in (TaskStatus.TO_DO, TaskStatus.BLOCKED, TaskStatus.REJECTED)
        )
        overdue = sum(
            1 for t in etasks if t.due_date < today and t.status != TaskStatus.COMPLETED
        )
        completed = sum(1 for t in etasks if t.status == TaskStatus.COMPLETED)
        est_hrs = round(
            sum(t.estimated_hours for t in etasks if t.status != TaskStatus.COMPLETED),
            1,
        )
        actual_hrs = round(sum(t.actual_seconds for t in etasks) / 3600.0, 1)
        out.append(
            EmployeeWorkloadItem(
                employee_id=emp.id,
                employee_name=f"{emp.first_name} {emp.last_name}".strip(),
                employee_code=emp.employee_code,
                department_name=emp.department.name if emp.department else "Unassigned",
                active_tasks=active,
                pending_tasks=pending,
                overdue_tasks=overdue,
                completed_tasks=completed,
                estimated_hours=est_hrs,
                actual_hours=actual_hrs,
                is_high_workload=(active + pending >= 5 or est_hrs >= 40.0),
            )
        )
    out.sort(key=lambda x: (x.overdue_tasks, x.estimated_hours), reverse=True)
    return out


def check_and_emit_deadline_notifications(db: Session) -> int:
    today = datetime.now(UTC).date()
    tomorrow = today + timedelta(days=1)
    open_tasks = list(
        db.scalars(
            select(Task)
            .where(
                Task.is_archived.is_(False),
                Task.status != TaskStatus.COMPLETED,
                Task.assigned_employee_id.is_not(None),
            )
            .options(selectinload(Task.assigned_employee))
        ).all()
    )
    created = 0
    before = int(db.scalar(select(func.count()).select_from(AppNotification)) or 0)
    for t in open_tasks:
        emp = t.assigned_employee
        emp_uid = _employee_user_id(db, emp)
        if emp_uid is None:
            continue
        if t.due_date < today:
            create_notification_once(
                db,
                recipient_user_id=emp_uid,
                employee_id=t.assigned_employee_id,
                task_id=t.id,
                category=NotificationCategory.TASK_OVERDUE,
                title=f"Overdue Task: {t.task_code}",
                message=f"'{t.title}' was due on {t.due_date.isoformat()}.",
                dedup_key=f"overdue:{t.id}:{today.isoformat()}:{emp_uid}",
            )
        elif t.due_date <= tomorrow:
            create_notification_once(
                db,
                recipient_user_id=emp_uid,
                employee_id=t.assigned_employee_id,
                task_id=t.id,
                category=NotificationCategory.DEADLINE_UPCOMING,
                title=f"Upcoming Deadline: {t.task_code}",
                message=f"'{t.title}' is due on {t.due_date.isoformat()}.",
                dedup_key=f"upcoming:{t.id}:{t.due_date.isoformat()}:{emp_uid}",
            )
    db.flush()
    after = int(db.scalar(select(func.count()).select_from(AppNotification)) or 0)
    created = max(0, after - before)
    db.commit()
    return created
