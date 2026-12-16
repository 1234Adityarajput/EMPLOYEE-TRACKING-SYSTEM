import calendar
import math
import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.exceptions import AuthorizationError, NotFoundError
from app.models.agent_tracking import (
    ApplicationCategory,
    ApplicationUsageLog,
    WorkBreak,
)
from app.models.analytics_reporting import ProductivityRuleConfig
from app.models.attendance import (
    Attendance,
    AttendanceStatus,
    Holiday,
    LeaveApprovalStatus,
    LeaveRequest,
)
from app.models.department import Department
from app.models.employee import Employee
from app.models.monitoring import (
    ActivityEvent,
    ActivityEventType,
    EmployeeLiveStatus,
    LiveWorkStatus,
)
from app.models.task_management import (
    Project,
    Task,
    TaskStatus,
    TaskTimeEntry,
)
from app.models.usage_monitoring import (
    ApplicationClassification,
    WebsiteClassification,
    WebsiteUsageLog,
)
from app.models.user import User, UserRole
from app.models.work_session import SessionStatus, WorkSession
from app.schemas.analytics_reporting import (
    ActiveIdleReportResponse,
    ActiveIdleTimelineInterval,
    AnalyticsDatePreset,
    AnalyticsOverviewResponse,
    AppUsageReportResponse,
    AttendanceEmployeeReportRow,
    AttendanceReportResponse,
    BreakReportResponse,
    BreakReportRow,
    DailyProductivityTrendPoint,
    DepartmentAnalyticsListResponse,
    DepartmentComparisonPoint,
    DepartmentDetailAnalyticsResponse,
    EmployeeAnalyticsItem,
    EmployeeAnalyticsListResponse,
    EmployeeAppUsageItem,
    EmployeeAttendanceHistoryEntry,
    EmployeeBreakHistoryItem,
    EmployeeDetailAnalyticsResponse,
    EmployeeTaskHistoryEntry,
    KpiDeltaCard,
    PeriodSummaryBucket,
    ProductivityRuleConfigRead,
    ProductivityRuleConfigUpdate,
    ProjectContributionItem,
    ProjectPerformanceReportResponse,
    TaskPerformanceReportResponse,
    TimeDistributionSlice,
    WebsiteUsageReportResponse,
    WorkingHoursReportResponse,
    WorkingHoursReportRow,
)
from app.services.attendance_calculator import resolve_effective_rule
from app.services.monitoring_service import ensure_utc
from app.services.usage_analytics_service import merge_non_overlapping_seconds

DOCUMENTED_FORMULAS = {
    "tracked_working_time": "Eligible non-overlapping WorkSession span excluding configured break/excluded periods",
    "active_time": "Eligible recorded USER_ACTIVE intervals / active session duration (never includes idle or break time)",
    "idle_time": "Eligible recorded USER_IDLE intervals / idle session duration (never counted as active)",
    "break_time": "Merged non-overlapping declared WorkBreak durations",
    "productive_application_time": "Non-overlapping duration of applications classified as Productive (idle excluded)",
    "productivity_percentage": "Productive Application Time / Total Classified Application Time * 100",
    "task_completion_rate": "Completed Tasks / Total Tasks Due in Selected Period * 100",
    "attendance_percentage": "Present Scheduled Days (Present + Late + 0.5*HalfDay) / Total Applicable Scheduled Days * 100",
}


def safe_zone(tz_name: str | None) -> ZoneInfo:
    if not tz_name:
        return ZoneInfo("UTC")
    try:
        return ZoneInfo(tz_name)
    except ZoneInfoNotFoundError:
        return ZoneInfo("UTC")


def resolve_analytics_date_bounds(
    preset: AnalyticsDatePreset,
    start_date: date | None,
    end_date: date | None,
    timezone_name: str = "UTC",
    now_utc: datetime | None = None,
) -> tuple[datetime, datetime, date, date, date, date]:
    """Resolve current and previous period bounds in the target timezone, returned as UTC datetimes."""
    tz = safe_zone(timezone_name)
    now = now_utc or datetime.now(UTC)
    today = now.astimezone(tz).date()

    if preset == "today":
        s_day, e_day = today, today
    elif preset == "yesterday":
        s_day = today - timedelta(days=1)
        e_day = s_day
    elif preset == "7d":
        s_day = today - timedelta(days=6)
        e_day = today
    elif preset == "30d":
        s_day = today - timedelta(days=29)
        e_day = today
    elif preset == "this_month":
        s_day = today.replace(day=1)
        e_day = today
    elif preset == "previous_month":
        first_this = today.replace(day=1)
        last_prev = first_this - timedelta(days=1)
        s_day = last_prev.replace(day=1)
        e_day = last_prev
    elif preset == "custom" and start_date and end_date:
        s_day = min(start_date, end_date)
        e_day = max(start_date, end_date)
    else:
        s_day = today - timedelta(days=29)
        e_day = today

    span_days = (e_day - s_day).days
    prev_e_day = s_day - timedelta(days=1)
    prev_s_day = prev_e_day - timedelta(days=span_days)

    local_start = datetime.combine(s_day, time.min, tzinfo=tz)
    local_end = datetime.combine(e_day, time.max, tzinfo=tz)
    return (
        local_start.astimezone(UTC),
        local_end.astimezone(UTC),
        s_day,
        e_day,
        prev_s_day,
        prev_e_day,
    )


@dataclass
class AccessScope:
    user: User
    is_org_wide: bool
    allowed_department_ids: set[uuid.UUID] | None
    allowed_employee_ids: set[uuid.UUID] | None
    self_employee_id: uuid.UUID | None
    scope_label: str


def resolve_access_scope(db: Session, current_user: User) -> AccessScope:
    """Resolve organization, department/team, or self access scope for RBAC."""
    if current_user.role == UserRole.ADMIN:
        return AccessScope(
            user=current_user,
            is_org_wide=True,
            allowed_department_ids=None,
            allowed_employee_ids=None,
            self_employee_id=None,
            scope_label="Organization-Wide (Administrator)",
        )

    self_emp = db.scalar(
        select(Employee).where(
            or_(
                Employee.user_id == current_user.id,
                func.lower(Employee.login_email) == current_user.email.lower(),
            )
        )
    )

    if current_user.role == UserRole.MANAGER:
        dept_ids: set[uuid.UUID] = set()
        emp_ids: set[uuid.UUID] = set()

        if self_emp is not None:
            dept_ids.add(self_emp.department_id)
            emp_ids.add(self_emp.id)
            managed_emps = db.scalars(
                select(Employee).where(Employee.reporting_manager_id == self_emp.id)
            ).all()
            for me in managed_emps:
                emp_ids.add(me.id)
                dept_ids.add(me.department_id)

        if current_user.department and current_user.department.strip():
            matched_depts = db.scalars(
                select(Department).where(
                    func.lower(Department.name) == current_user.department.strip().lower()
                )
            ).all()
            for d in matched_depts:
                dept_ids.add(d.id)

        headed_depts = db.scalars(
            select(Department).where(
                func.lower(Department.head_name) == current_user.full_name.strip().lower()
            )
        ).all()
        for d in headed_depts:
            dept_ids.add(d.id)

        if dept_ids:
            dept_emps = db.scalars(
                select(Employee.id).where(Employee.department_id.in_(dept_ids))
            ).all()
            emp_ids.update(dept_emps)

        return AccessScope(
            user=current_user,
            is_org_wide=False,
            allowed_department_ids=dept_ids,
            allowed_employee_ids=emp_ids,
            self_employee_id=self_emp.id if self_emp else None,
            scope_label="Permitted Departments & Team (Manager)",
        )

    # Employee role: strictly self-only
    emp_ids = {self_emp.id} if self_emp is not None else set()
    return AccessScope(
        user=current_user,
        is_org_wide=False,
        allowed_department_ids=set(),
        allowed_employee_ids=emp_ids,
        self_employee_id=self_emp.id if self_emp else None,
        scope_label="Personal Analytics (Employee)",
    )


def assert_org_or_manager_access(scope: AccessScope) -> None:
    if scope.user.role == UserRole.EMPLOYEE:
        raise AuthorizationError(
            "Organization and department analytics are restricted to administrators and authorized managers."
        )


def assert_department_access(scope: AccessScope, department_id: uuid.UUID) -> None:
    assert_org_or_manager_access(scope)
    if scope.is_org_wide:
        return
    if scope.allowed_department_ids is None or department_id not in scope.allowed_department_ids:
        raise AuthorizationError(
            "You are not authorized to access analytics for this department."
        )


def assert_employee_access(scope: AccessScope, employee_id: uuid.UUID) -> None:
    if scope.is_org_wide:
        return
    if scope.allowed_employee_ids is None or employee_id not in scope.allowed_employee_ids:
        raise AuthorizationError(
            "You are not authorized to access analytics for this employee."
        )


def get_active_rules(db: Session) -> ProductivityRuleConfigRead:
    cfg = db.scalar(
        select(ProductivityRuleConfig)
        .where(ProductivityRuleConfig.is_active.is_(True))
        .order_by(ProductivityRuleConfig.updated_at.desc())
    )
    if cfg is None:
        return ProductivityRuleConfigRead(
            id=None,
            name="Organization Default",
            is_active=True,
            include_unclassified_in_denominator=False,
            exclude_idle_from_working_time=False,
            exclude_breaks_from_working_time=True,
            min_session_seconds_for_validity=60,
            default_daily_target_hours=8.0,
            formulas=DOCUMENTED_FORMULAS,
        )
    return ProductivityRuleConfigRead(
        id=cfg.id,
        name=cfg.name,
        is_active=cfg.is_active,
        include_unclassified_in_denominator=cfg.include_unclassified_in_denominator,
        exclude_idle_from_working_time=cfg.exclude_idle_from_working_time,
        exclude_breaks_from_working_time=cfg.exclude_breaks_from_working_time,
        min_session_seconds_for_validity=cfg.min_session_seconds_for_validity,
        default_daily_target_hours=cfg.default_daily_target_hours,
        formulas=DOCUMENTED_FORMULAS,
    )


def update_active_rules(
    db: Session, payload: ProductivityRuleConfigUpdate, actor: User
) -> ProductivityRuleConfigRead:
    cfg = db.scalar(
        select(ProductivityRuleConfig)
        .where(ProductivityRuleConfig.is_active.is_(True))
        .order_by(ProductivityRuleConfig.updated_at.desc())
    )
    if cfg is None:
        cfg = ProductivityRuleConfig(
            name=payload.name or "Organization Default",
            is_active=True,
            updated_by_user_id=actor.id,
        )
        db.add(cfg)
    if payload.name is not None:
        cfg.name = payload.name.strip()
    if payload.include_unclassified_in_denominator is not None:
        cfg.include_unclassified_in_denominator = payload.include_unclassified_in_denominator
    if payload.exclude_idle_from_working_time is not None:
        cfg.exclude_idle_from_working_time = payload.exclude_idle_from_working_time
    if payload.exclude_breaks_from_working_time is not None:
        cfg.exclude_breaks_from_working_time = payload.exclude_breaks_from_working_time
    if payload.min_session_seconds_for_validity is not None:
        cfg.min_session_seconds_for_validity = payload.min_session_seconds_for_validity
    if payload.default_daily_target_hours is not None:
        cfg.default_daily_target_hours = payload.default_daily_target_hours
    cfg.updated_by_user_id = actor.id
    db.commit()
    db.refresh(cfg)
    return get_active_rules(db)


def _load_scoped_employees(
    db: Session,
    scope: AccessScope,
    *,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    department_ids: list[uuid.UUID] | None = None,
    employee_ids: list[uuid.UUID] | None = None,
    search: str | None = None,
) -> list[Employee]:
    stmt = (
        select(Employee)
        .where(Employee.is_account_active.is_(True))
        .options(
            selectinload(Employee.department),
            selectinload(Employee.work_configuration),
        )
    )
    if not scope.is_org_wide:
        if not scope.allowed_employee_ids:
            return []
        stmt = stmt.where(Employee.id.in_(scope.allowed_employee_ids))

    if department_id is not None:
        if not scope.is_org_wide and scope.allowed_department_ids is not None:
            if department_id not in scope.allowed_department_ids:
                raise AuthorizationError("Access denied for requested department.")
        stmt = stmt.where(Employee.department_id == department_id)
    if department_ids:
        if not scope.is_org_wide and scope.allowed_department_ids is not None:
            invalid = set(department_ids) - scope.allowed_department_ids
            if invalid:
                raise AuthorizationError("Access denied for one or more requested departments.")
        stmt = stmt.where(Employee.department_id.in_(department_ids))

    if employee_id is not None:
        assert_employee_access(scope, employee_id)
        stmt = stmt.where(Employee.id == employee_id)
    if employee_ids:
        for eid in employee_ids:
            assert_employee_access(scope, eid)
        stmt = stmt.where(Employee.id.in_(employee_ids))

    if search and search.strip():
        pat = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Employee.first_name.ilike(pat),
                Employee.last_name.ilike(pat),
                (Employee.first_name + " " + Employee.last_name).ilike(pat),
                Employee.employee_code.ilike(pat),
                Employee.designation.ilike(pat),
            )
        )

    return list(db.scalars(stmt.order_by(Employee.first_name.asc(), Employee.last_name.asc())).all())


def _load_classification_maps(db: Session):
    app_policies = db.scalars(
        select(ApplicationClassification).where(ApplicationClassification.is_active.is_(True))
    ).all()
    web_policies = db.scalars(
        select(WebsiteClassification).where(WebsiteClassification.is_active.is_(True))
    ).all()

    app_dept_map: dict[tuple[str, uuid.UUID | None], ApplicationCategory] = {}
    for p in app_policies:
        app_dept_map[(p.executable_name.lower(), p.department_id)] = p.productivity

    web_dept_map: dict[tuple[str, uuid.UUID | None], ApplicationCategory] = {}
    for p in web_policies:
        web_dept_map[(p.domain.lower(), p.department_id)] = p.productivity

    return app_dept_map, web_dept_map


def _resolve_app_cat(
    exe_name: str,
    dept_id: uuid.UUID | None,
    fallback: ApplicationCategory,
    app_map: dict[tuple[str, uuid.UUID | None], ApplicationCategory],
) -> ApplicationCategory:
    key = exe_name.strip().lower()
    if dept_id is not None and (key, dept_id) in app_map:
        return app_map[(key, dept_id)]
    if (key, None) in app_map:
        return app_map[(key, None)]
    return fallback


def _resolve_web_cat(
    domain: str,
    dept_id: uuid.UUID | None,
    fallback: ApplicationCategory,
    web_map: dict[tuple[str, uuid.UUID | None], ApplicationCategory],
) -> ApplicationCategory:
    key = domain.strip().lower()
    if dept_id is not None and (key, dept_id) in web_map:
        return web_map[(key, dept_id)]
    if (key, None) in web_map:
        return web_map[(key, None)]
    return fallback


def _clip_interval(
    s: datetime,
    e: datetime | None,
    win_start: datetime,
    win_end: datetime,
    now_utc: datetime,
    fallback_end: datetime | None = None,
) -> tuple[datetime, datetime] | None:
    su = ensure_utc(s)
    if su is None:
        return None
    eu = ensure_utc(e) if e is not None else (ensure_utc(fallback_end) or now_utc)
    if eu > now_utc and e is None:
        eu = now_utc
    cs = max(su, win_start)
    ce = min(eu, win_end)
    if ce <= cs:
        return None
    return cs, ce


def _merge_dt_intervals(intervals: list[tuple[datetime, datetime]]) -> list[tuple[datetime, datetime]]:
    if not intervals:
        return []
    ordered = sorted(intervals, key=lambda x: x[0])
    merged: list[tuple[datetime, datetime]] = [ordered[0]]
    for s, e in ordered[1:]:
        ps, pe = merged[-1]
        if s <= pe:
            if e > pe:
                merged[-1] = (ps, e)
        else:
            merged.append((s, e))
    return merged


def _split_interval_by_local_day(
    s: datetime, e: datetime, tz: ZoneInfo
) -> dict[date, list[tuple[datetime, datetime]]]:
    out: dict[date, list[tuple[datetime, datetime]]] = defaultdict(list)
    cur = s
    while cur < e:
        local_cur = cur.astimezone(tz)
        next_midnight_local = datetime.combine(
            local_cur.date() + timedelta(days=1), time.min, tzinfo=tz
        )
        next_midnight_utc = next_midnight_local.astimezone(UTC)
        seg_end = min(e, next_midnight_utc)
        out[local_cur.date()].append((cur, seg_end))
        cur = seg_end
    return out


@dataclass
class _ComputedEmployeeWindow:
    employee: Employee
    session_seconds: int
    working_seconds: int
    active_seconds: int
    idle_seconds: int
    break_seconds: int
    productive_app_seconds: int
    neutral_app_seconds: int
    unproductive_app_seconds: int
    unclassified_app_seconds: int
    productivity_pct: float | None
    tasks_completed: int
    tasks_pending: int
    tasks_overdue: int
    tasks_due_in_period: int
    task_completion_rate: float | None
    present_days: int
    present_units: float
    absent_days: int
    half_days: int
    late_logins: int
    early_logouts: int
    scheduled_days: int
    approved_leave_days: float
    attendance_pct: float | None
    first_login: datetime | None
    last_logout: datetime | None
    sessions_count: int
    interruptions: int
    overtime_seconds: int
    scheduled_hours: float
    has_tracking_data: bool
    daily_buckets: dict[date, dict[str, Any]]


def _compute_window_metrics(
    db: Session,
    employees: list[Employee],
    win_start: datetime,
    win_end: datetime,
    s_day: date,
    e_day: date,
    timezone_name: str,
    rules: ProductivityRuleConfigRead,
    project_ids: list[uuid.UUID] | None = None,
) -> tuple[dict[uuid.UUID, _ComputedEmployeeWindow], dict[date, dict[str, Any]]]:
    """Compute non-overlapping, deduplicated metrics for a set of employees over [win_start, win_end]."""
    tz = safe_zone(timezone_name)
    now_utc = min(datetime.now(UTC), win_end)
    emp_ids = [e.id for e in employees]
    emp_map = {e.id: e for e in employees}

    if not emp_ids:
        return {}, {}

    # 1. WorkSessions intersecting window
    sessions = db.scalars(
        select(WorkSession).where(
            WorkSession.employee_id.in_(emp_ids),
            WorkSession.started_at <= win_end,
            or_(WorkSession.ended_at.is_(None), WorkSession.ended_at >= win_start),
        )
    ).all()

    # 2. ActivityEvents inside window
    events = db.scalars(
        select(ActivityEvent).where(
            ActivityEvent.employee_id.in_(emp_ids),
            ActivityEvent.occurred_at >= win_start,
            ActivityEvent.occurred_at <= win_end,
        )
    ).all()

    # 3. WorkBreaks intersecting window
    breaks = db.scalars(
        select(WorkBreak).where(
            WorkBreak.employee_id.in_(emp_ids),
            WorkBreak.started_at <= win_end,
            or_(WorkBreak.ended_at.is_(None), WorkBreak.ended_at >= win_start),
        )
    ).all()

    # 4. ApplicationUsageLogs intersecting window
    app_logs = db.scalars(
        select(ApplicationUsageLog).where(
            ApplicationUsageLog.employee_id.in_(emp_ids),
            ApplicationUsageLog.started_at <= win_end,
            ApplicationUsageLog.ended_at >= win_start,
        )
    ).all()
    app_cls_map, _ = _load_classification_maps(db)

    # 5. Attendance, Leaves, Holidays
    attendances = db.scalars(
        select(Attendance).where(
            Attendance.employee_id.in_(emp_ids),
            Attendance.attendance_date >= s_day,
            Attendance.attendance_date <= e_day,
        )
    ).all()
    leaves = db.scalars(
        select(LeaveRequest).where(
            LeaveRequest.employee_id.in_(emp_ids),
            LeaveRequest.approval_status == LeaveApprovalStatus.APPROVED,
            LeaveRequest.start_date <= e_day,
            LeaveRequest.end_date >= s_day,
        )
    ).all()
    holidays = db.scalars(
        select(Holiday).where(
            Holiday.holiday_date >= s_day,
            Holiday.holiday_date <= e_day,
        )
    ).all()

    # 6. Tasks (filtered by project if given)
    task_stmt = select(Task).where(
        Task.assigned_employee_id.in_(emp_ids),
        Task.is_archived.is_(False),
    )
    if project_ids:
        task_stmt = task_stmt.where(Task.project_id.in_(project_ids))
    tasks = db.scalars(task_stmt).all()

    # Group raw rows by employee
    sess_by_emp: dict[uuid.UUID, list[WorkSession]] = defaultdict(list)
    for s in sessions:
        if s.employee_id:
            sess_by_emp[s.employee_id].append(s)

    events_by_emp: dict[uuid.UUID, list[ActivityEvent]] = defaultdict(list)
    for ev in events:
        events_by_emp[ev.employee_id].append(ev)

    breaks_by_emp: dict[uuid.UUID, list[WorkBreak]] = defaultdict(list)
    for br in breaks:
        breaks_by_emp[br.employee_id].append(br)

    apps_by_emp: dict[uuid.UUID, list[ApplicationUsageLog]] = defaultdict(list)
    for lg in app_logs:
        apps_by_emp[lg.employee_id].append(lg)

    att_by_emp: dict[uuid.UUID, list[Attendance]] = defaultdict(list)
    for a in attendances:
        att_by_emp[a.employee_id].append(a)

    leaves_by_emp: dict[uuid.UUID, list[LeaveRequest]] = defaultdict(list)
    for lv in leaves:
        leaves_by_emp[lv.employee_id].append(lv)

    tasks_by_emp: dict[uuid.UUID, list[Task]] = defaultdict(list)
    for t in tasks:
        if t.assigned_employee_id:
            tasks_by_emp[t.assigned_employee_id].append(t)

    org_daily: dict[date, dict[str, Any]] = {}
    day_count = (e_day - s_day).days + 1
    for offset in range(day_count):
        d = s_day + timedelta(days=offset)
        org_daily[d] = {
            "working_seconds": 0,
            "active_seconds": 0,
            "idle_seconds": 0,
            "break_seconds": 0,
            "productive_app_seconds": 0,
            "neutral_app_seconds": 0,
            "unproductive_app_seconds": 0,
            "unclassified_app_seconds": 0,
            "tasks_completed": 0,
            "tasks_due": 0,
        }

    results: dict[uuid.UUID, _ComputedEmployeeWindow] = {}
    today_local = datetime.now(UTC).astimezone(tz).date()

    for emp_id, emp in emp_map.items():
        emp_sess = sess_by_emp[emp_id]
        emp_events = events_by_emp[emp_id]
        emp_breaks = breaks_by_emp[emp_id]
        emp_apps = apps_by_emp[emp_id]
        emp_att = att_by_emp[emp_id]
        emp_leaves = leaves_by_emp[emp_id]
        emp_tasks = tasks_by_emp[emp_id]

        # Initialize per-employee daily buckets
        emp_daily: dict[date, dict[str, Any]] = {
            d: {
                "working_seconds": 0,
                "active_seconds": 0,
                "idle_seconds": 0,
                "break_seconds": 0,
                "productive_app_seconds": 0,
                "neutral_app_seconds": 0,
                "unproductive_app_seconds": 0,
                "unclassified_app_seconds": 0,
                "tasks_completed": 0,
                "tasks_due": 0,
            }
            for d in org_daily
        }

        # --- Sessions & Non-Overlapping Working Span ---
        sess_intervals: list[tuple[datetime, datetime]] = []
        valid_sessions: list[WorkSession] = []
        first_login: datetime | None = None
        last_logout: datetime | None = None
        session_ids_with_breaks = {br.work_session_id for br in emp_breaks}
        fallback_break_seconds = 0
        fallback_active_by_day: dict[date, int] = defaultdict(int)
        fallback_idle_by_day: dict[date, int] = defaultdict(int)
        worked_days: set[date] = set()

        for s in emp_sess:
            fallback_end = s.last_activity_at or now_utc
            clipped = _clip_interval(s.started_at, s.ended_at, win_start, win_end, now_utc, fallback_end=fallback_end)
            if clipped is None:
                continue
            cs, ce = clipped
            span_sec = int((ce - cs).total_seconds())
            # Allow open active sessions even if just started, or enforce validity threshold on ended sessions
            if s.ended_at is not None and span_sec < rules.min_session_seconds_for_validity:
                continue
            valid_sessions.append(s)
            sess_intervals.append((cs, ce))
            if first_login is None or cs < first_login:
                first_login = cs
            if last_logout is None or ce > last_logout:
                last_logout = ce

            if s.id not in session_ids_with_breaks and s.break_seconds > 0:
                fallback_break_seconds += min(s.break_seconds, span_sec)

            # Prorate session active/idle across clipped window when ActivityEvent logs are absent
            full_end = ensure_utc(s.ended_at) or ensure_utc(s.last_activity_at) or ce
            full_start = ensure_utc(s.started_at) or cs
            full_span = max(1, int((full_end - full_start).total_seconds()))
            ratio = min(1.0, span_sec / full_span)
            s_day_key = cs.astimezone(tz).date()
            if s_day_key in emp_daily:
                fallback_active_by_day[s_day_key] += int(round(s.active_seconds * ratio))
                fallback_idle_by_day[s_day_key] += int(round(s.idle_seconds * ratio))
            for d_key in _split_interval_by_local_day(cs, ce, tz):
                worked_days.add(d_key)

        merged_sess = _merge_dt_intervals(sess_intervals)
        session_seconds = sum(int((e - s).total_seconds()) for s, e in merged_sess)

        for ms, me in merged_sess:
            for d_key, segs in _split_interval_by_local_day(ms, me, tz).items():
                if d_key in emp_daily:
                    emp_daily[d_key]["working_seconds"] += sum(int((e - s).total_seconds()) for s, e in segs)

        # --- Breaks (non-overlapping WorkBreak intervals) ---
        break_intervals: list[tuple[datetime, datetime]] = []
        for br in emp_breaks:
            clipped = _clip_interval(br.started_at, br.ended_at, win_start, win_end, now_utc)
            if clipped is not None:
                break_intervals.append(clipped)
        merged_breaks = _merge_dt_intervals(break_intervals)
        break_seconds = sum(int((e - s).total_seconds()) for s, e in merged_breaks) + fallback_break_seconds
        for ms, me in merged_breaks:
            for d_key, segs in _split_interval_by_local_day(ms, me, tz).items():
                if d_key in emp_daily:
                    emp_daily[d_key]["break_seconds"] += sum(int((e - s).total_seconds()) for s, e in segs)

        # --- Active & Idle Time (deduplicated from ActivityEvents when present, else WorkSession counters) ---
        active_event_ivs: list[tuple[datetime, datetime]] = []
        idle_event_ivs: list[tuple[datetime, datetime]] = []
        active_dur_by_day: dict[date, int] = defaultdict(int)
        idle_dur_by_day: dict[date, int] = defaultdict(int)
        disconnect_interruptions = 0
        has_active_idle_events = False

        for ev in emp_events:
            occ = ensure_utc(ev.occurred_at)
            if occ is None:
                continue
            d_key = occ.astimezone(tz).date()
            if ev.event_type == ActivityEventType.USER_ACTIVE and ev.duration_seconds > 0:
                has_active_idle_events = True
                ev_s = max(win_start, occ - timedelta(seconds=ev.duration_seconds))
                if occ > ev_s:
                    active_event_ivs.append((ev_s, occ))
                active_dur_by_day[d_key] += ev.duration_seconds
            elif ev.event_type == ActivityEventType.USER_IDLE:
                dur = max(ev.idle_seconds, ev.duration_seconds)
                if dur > 0:
                    has_active_idle_events = True
                    ev_s = max(win_start, occ - timedelta(seconds=dur))
                    if occ > ev_s:
                        idle_event_ivs.append((ev_s, occ))
                    idle_dur_by_day[d_key] += dur
            elif ev.event_type == ActivityEventType.DEVICE_DISCONNECTED:
                disconnect_interruptions += 1

        if has_active_idle_events:
            merged_act = _merge_dt_intervals(active_event_ivs)
            merged_idl = _merge_dt_intervals(idle_event_ivs)
            active_seconds = sum(int((e - s).total_seconds()) for s, e in merged_act)
            idle_seconds = sum(int((e - s).total_seconds()) for s, e in merged_idl)
            for ms, me in merged_act:
                for d_key, segs in _split_interval_by_local_day(ms, me, tz).items():
                    if d_key in emp_daily:
                        emp_daily[d_key]["active_seconds"] += sum(int((e - s).total_seconds()) for s, e in segs)
            for ms, me in merged_idl:
                for d_key, segs in _split_interval_by_local_day(ms, me, tz).items():
                    if d_key in emp_daily:
                        emp_daily[d_key]["idle_seconds"] += sum(int((e - s).total_seconds()) for s, e in segs)
        else:
            active_seconds = sum(fallback_active_by_day.values())
            idle_seconds = sum(fallback_idle_by_day.values())
            for d_key, sec in fallback_active_by_day.items():
                if d_key in emp_daily:
                    emp_daily[d_key]["active_seconds"] += sec
            for d_key, sec in fallback_idle_by_day.items():
                if d_key in emp_daily:
                    emp_daily[d_key]["idle_seconds"] += sec

        # Enforce invariants: never count idle/breaks as active time, and cap active/idle to session span if session exists
        if session_seconds > 0:
            non_break_span = max(0, session_seconds - break_seconds) if rules.exclude_breaks_from_working_time else session_seconds
            idle_seconds = min(idle_seconds, non_break_span)
            active_seconds = min(active_seconds, max(0, non_break_span - idle_seconds))
            working_seconds = non_break_span
            if rules.exclude_idle_from_working_time:
                working_seconds = max(0, working_seconds - idle_seconds)
            for d_key, b in emp_daily.items():
                d_non_break = max(0, b["working_seconds"] - (b["break_seconds"] if rules.exclude_breaks_from_working_time else 0))
                b["idle_seconds"] = min(b["idle_seconds"], d_non_break)
                b["active_seconds"] = min(b["active_seconds"], max(0, d_non_break - b["idle_seconds"]))
                b["working_seconds"] = max(0, d_non_break - (b["idle_seconds"] if rules.exclude_idle_from_working_time else 0))
        else:
            working_seconds = active_seconds + (0 if rules.exclude_idle_from_working_time else idle_seconds)

        # --- Application Usage & Productivity Percentage ---
        cat_intervals: dict[ApplicationCategory, list[tuple[datetime, datetime, int]]] = defaultdict(list)
        cat_day_intervals: dict[tuple[date, ApplicationCategory], list[tuple[datetime, datetime, int]]] = defaultdict(list)
        for lg in emp_apps:
            if lg.is_idle_excluded or lg.duration_seconds <= 0:
                continue
            clipped = _clip_interval(lg.started_at, lg.ended_at, win_start, win_end, now_utc)
            if clipped is None:
                continue
            cs, ce = clipped
            dur = int((ce - cs).total_seconds())
            cat = _resolve_app_cat(lg.executable_name, emp.department_id, lg.category, app_cls_map)
            cat_intervals[cat].append((cs, ce, dur))
            for d_key, segs in _split_interval_by_local_day(cs, ce, tz).items():
                if d_key in emp_daily:
                    for ss, se in segs:
                        cat_day_intervals[(d_key, cat)].append((ss, se, int((se - ss).total_seconds())))

        prod_app_sec = merge_non_overlapping_seconds(cat_intervals[ApplicationCategory.PRODUCTIVE])
        neut_app_sec = merge_non_overlapping_seconds(cat_intervals[ApplicationCategory.NEUTRAL])
        unprod_app_sec = merge_non_overlapping_seconds(cat_intervals[ApplicationCategory.UNPRODUCTIVE])
        uncls_app_sec = merge_non_overlapping_seconds(cat_intervals[ApplicationCategory.UNCLASSIFIED])

        for (d_key, cat), ivs in cat_day_intervals.items():
            emp_daily[d_key][f"{cat.value}_app_seconds"] += merge_non_overlapping_seconds(ivs)

        classified_denom = prod_app_sec + neut_app_sec + unprod_app_sec + (
            uncls_app_sec if rules.include_unclassified_in_denominator else 0
        )
        productivity_pct = (
            round((prod_app_sec / classified_denom) * 100.0, 1)
            if classified_denom > 0
            else None
        )

        # --- Attendance & Schedule ---
        present_days = 0
        present_units = 0.0
        absent_days = 0
        half_days = 0
        late_logins = 0
        early_logouts = 0
        att_by_date: dict[date, Attendance] = {}

        for a in emp_att:
            att_by_date[a.attendance_date] = a
            if a.status == AttendanceStatus.PRESENT:
                present_days += 1
                present_units += 1.0
            elif a.status == AttendanceStatus.LATE:
                present_days += 1
                present_units += 1.0
                late_logins += 1
            elif a.status == AttendanceStatus.HALF_DAY:
                half_days += 1
                present_units += 0.5
            elif a.status == AttendanceStatus.ABSENT:
                absent_days += 1

            # Check early logout against effective schedule rule
            if a.check_out_at is not None:
                rule = resolve_effective_rule(db, emp, a.attendance_date)
                emp_tz = safe_zone(rule.timezone)
                co_local = ensure_utc(a.check_out_at).astimezone(emp_tz)  # type: ignore[union-attr]
                sched_end_dt = datetime.combine(a.attendance_date, rule.end_time, tzinfo=emp_tz)
                if rule.is_overnight and rule.end_time <= rule.start_time:
                    sched_end_dt += timedelta(days=1)
                if co_local < sched_end_dt - timedelta(minutes=rule.grace_period_minutes):
                    early_logouts += 1

        # Calculate applicable scheduled working days and approved leaves
        scheduled_days = 0
        scheduled_hours_total = 0.0
        approved_leave_days = 0.0
        emp_id_str = str(emp.id)
        for offset in range(day_count):
            d = s_day + timedelta(days=offset)
            # Holiday check
            is_holiday = any(
                h.holiday_date == d
                and (
                    (h.applicable_employee_ids and emp_id_str in h.applicable_employee_ids)
                    or (h.department_id == emp.department_id)
                    or (h.department_id is None and not h.applicable_employee_ids)
                )
                for h in holidays
            )
            on_leave = any(lv.start_date <= d <= lv.end_date for lv in emp_leaves)
            if on_leave:
                approved_leave_days += 1.0
            rule = resolve_effective_rule(db, emp, d)
            weekday_code = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")[d.weekday()]
            att_row = att_by_date.get(d)
            if (
                weekday_code in rule.working_days
                and not is_holiday
                and not on_leave
                and (att_row is None or att_row.status not in (AttendanceStatus.HOLIDAY, AttendanceStatus.ON_LEAVE))
            ):
                scheduled_days += 1
                if d in worked_days or att_row is not None:
                    scheduled_hours_total += rule.daily_working_hours

        # If attendance rows exist even on non-standard days, ensure scheduled_days covers them
        scheduled_days = max(scheduled_days, present_days + half_days + absent_days)
        attendance_pct = (
            min(100.0, round((present_units / scheduled_days) * 100.0, 1))
            if scheduled_days > 0 and (len(emp_att) > 0 or absent_days > 0)
            else None
        )

        # --- Tasks ---
        tasks_completed = 0
        tasks_pending = 0
        tasks_overdue = 0
        tasks_due_in_period = 0

        for t in emp_tasks:
            in_due_window = s_day <= t.due_date <= e_day
            completed_in_window = (
                t.status == TaskStatus.COMPLETED
                and (
                    (t.reviewed_at is not None and s_day <= ensure_utc(t.reviewed_at).astimezone(tz).date() <= e_day)  # type: ignore[union-attr]
                    or in_due_window
                )
            )
            if completed_in_window:
                tasks_completed += 1
            if in_due_window:
                tasks_due_in_period += 1
                if t.status == TaskStatus.COMPLETED:
                    emp_daily[t.due_date]["tasks_completed"] += 1
                emp_daily[t.due_date]["tasks_due"] += 1

            if t.status != TaskStatus.COMPLETED:
                tasks_pending += 1
                if t.due_date < today_local:
                    tasks_overdue += 1

        task_completion_rate = (
            round((tasks_completed / tasks_due_in_period) * 100.0, 1)
            if tasks_due_in_period > 0
            else None
        )

        # Overtime & Interruptions
        if scheduled_hours_total <= 0 and worked_days:
            default_daily = (
                emp.work_configuration.daily_working_hours
                if emp.work_configuration is not None
                else rules.default_daily_target_hours
            )
            scheduled_hours_total = len(worked_days) * default_daily
        overtime_seconds = max(0, working_seconds - int(round(scheduled_hours_total * 3600)))
        interruptions = max(0, len(valid_sessions) - len(worked_days)) + disconnect_interruptions

        has_tracking_data = (
            session_seconds > 0
            or active_seconds > 0
            or idle_seconds > 0
            or break_seconds > 0
            or (prod_app_sec + neut_app_sec + unprod_app_sec + uncls_app_sec) > 0
        )

        # Roll into org daily totals
        for d_key, b in emp_daily.items():
            od = org_daily[d_key]
            for k in (
                "working_seconds",
                "active_seconds",
                "idle_seconds",
                "break_seconds",
                "productive_app_seconds",
                "neutral_app_seconds",
                "unproductive_app_seconds",
                "unclassified_app_seconds",
                "tasks_completed",
                "tasks_due",
            ):
                od[k] += b[k]

        results[emp_id] = _ComputedEmployeeWindow(
            employee=emp,
            session_seconds=session_seconds,
            working_seconds=working_seconds,
            active_seconds=active_seconds,
            idle_seconds=idle_seconds,
            break_seconds=break_seconds,
            productive_app_seconds=prod_app_sec,
            neutral_app_seconds=neut_app_sec,
            unproductive_app_seconds=unprod_app_sec,
            unclassified_app_seconds=uncls_app_sec,
            productivity_pct=productivity_pct,
            tasks_completed=tasks_completed,
            tasks_pending=tasks_pending,
            tasks_overdue=tasks_overdue,
            tasks_due_in_period=tasks_due_in_period,
            task_completion_rate=task_completion_rate,
            present_days=present_days,
            present_units=present_units,
            absent_days=absent_days,
            half_days=half_days,
            late_logins=late_logins,
            early_logouts=early_logouts,
            scheduled_days=scheduled_days,
            approved_leave_days=approved_leave_days,
            attendance_pct=attendance_pct,
            first_login=first_login,
            last_logout=last_logout,
            sessions_count=len(valid_sessions),
            interruptions=interruptions,
            overtime_seconds=overtime_seconds,
            scheduled_hours=round(scheduled_hours_total, 2),
            has_tracking_data=has_tracking_data,
            daily_buckets=emp_daily,
        )

    return results, org_daily


def _pct_change(current: float, previous: float) -> float | None:
    if previous == 0:
        return None if current == 0 else 100.0
    return round(((current - previous) / abs(previous)) * 100.0, 1)


def _trend_dir(current: float, previous: float) -> str:
    if abs(current - previous) < 0.05:
        return "flat"
    return "up" if current > previous else "down"


def _build_daily_trend_points(
    org_daily: dict[date, dict[str, Any]], rules: ProductivityRuleConfigRead
) -> list[DailyProductivityTrendPoint]:
    points: list[DailyProductivityTrendPoint] = []
    for d in sorted(org_daily.keys()):
        b = org_daily[d]
        denom = (
            b["productive_app_seconds"]
            + b["neutral_app_seconds"]
            + b["unproductive_app_seconds"]
            + (b["unclassified_app_seconds"] if rules.include_unclassified_in_denominator else 0)
        )
        prod_pct = (
            round((b["productive_app_seconds"] / denom) * 100.0, 1)
            if denom > 0
            else None
        )
        points.append(
            DailyProductivityTrendPoint(
                date=d,
                label=d.strftime("%b %d"),
                working_hours=round(b["working_seconds"] / 3600.0, 2),
                active_hours=round(b["active_seconds"] / 3600.0, 2),
                idle_hours=round(b["idle_seconds"] / 3600.0, 2),
                break_hours=round(b["break_seconds"] / 3600.0, 2),
                productive_app_hours=round(b["productive_app_seconds"] / 3600.0, 2),
                neutral_app_hours=round(b["neutral_app_seconds"] / 3600.0, 2),
                unproductive_app_hours=round(b["unproductive_app_seconds"] / 3600.0, 2),
                productivity_percentage=prod_pct,
                tasks_completed=b["tasks_completed"],
                tasks_due=b["tasks_due"],
            )
        )
    return points


def _aggregate_period_buckets(
    org_daily: dict[date, dict[str, Any]],
    rules: ProductivityRuleConfigRead,
    mode: str,
) -> list[PeriodSummaryBucket]:
    grouped: dict[tuple[date, date, str], list[dict[str, Any]]] = defaultdict(list)
    for d in sorted(org_daily.keys()):
        if mode == "weekly":
            wk_start = d - timedelta(days=d.weekday())
            wk_end = wk_start + timedelta(days=6)
            label = f"{wk_start.strftime('%b %d')}–{wk_end.strftime('%b %d')}"
            key = (wk_start, wk_end, label)
        else:
            m_start = d.replace(day=1)
            last_day = calendar.monthrange(d.year, d.month)[1]
            m_end = d.replace(day=last_day)
            label = d.strftime("%b %Y")
            key = (m_start, m_end, label)
        grouped[key].append(org_daily[d])

    buckets: list[PeriodSummaryBucket] = []
    for (p_start, p_end, label), items in sorted(grouped.items(), key=lambda x: x[0][0]):
        work_s = sum(i["working_seconds"] for i in items)
        act_s = sum(i["active_seconds"] for i in items)
        idl_s = sum(i["idle_seconds"] for i in items)
        brk_s = sum(i["break_seconds"] for i in items)
        prod_s = sum(i["productive_app_seconds"] for i in items)
        neut_s = sum(i["neutral_app_seconds"] for i in items)
        unprod_s = sum(i["unproductive_app_seconds"] for i in items)
        uncls_s = sum(i["unclassified_app_seconds"] for i in items)
        denom = prod_s + neut_s + unprod_s + (uncls_s if rules.include_unclassified_in_denominator else 0)
        prod_pct = round((prod_s / denom) * 100.0, 1) if denom > 0 else None
        buckets.append(
            PeriodSummaryBucket(
                period_label=label,
                start_date=p_start,
                end_date=p_end,
                working_hours=round(work_s / 3600.0, 2),
                active_hours=round(act_s / 3600.0, 2),
                idle_hours=round(idl_s / 3600.0, 2),
                break_hours=round(brk_s / 3600.0, 2),
                productivity_percentage=prod_pct,
                tasks_completed=sum(i["tasks_completed"] for i in items),
            )
        )
    return buckets


def _to_employee_item(m: _ComputedEmployeeWindow) -> EmployeeAnalyticsItem:
    emp = m.employee
    return EmployeeAnalyticsItem(
        employee_id=emp.id,
        employee_code=emp.employee_code,
        employee_name=f"{emp.first_name} {emp.last_name}".strip(),
        department_id=emp.department_id,
        department_name=emp.department.name if emp.department else "Unassigned",
        designation=emp.designation,
        total_working_hours=round(m.working_seconds / 3600.0, 2),
        active_hours=round(m.active_seconds / 3600.0, 2),
        idle_hours=round(m.idle_seconds / 3600.0, 2),
        break_hours=round(m.break_seconds / 3600.0, 2),
        productive_app_hours=round(m.productive_app_seconds / 3600.0, 2),
        neutral_app_hours=round(m.neutral_app_seconds / 3600.0, 2),
        unproductive_app_hours=round(m.unproductive_app_seconds / 3600.0, 2),
        productivity_percentage=m.productivity_pct,
        tasks_completed=m.tasks_completed,
        tasks_pending=m.tasks_pending,
        tasks_overdue=m.tasks_overdue,
        task_completion_rate=m.task_completion_rate,
        attendance_percentage=m.attendance_pct,
        present_days=m.present_days,
        scheduled_days=m.scheduled_days,
        has_tracking_data=m.has_tracking_data,
    )


def _build_department_comparisons(
    db: Session,
    scope: AccessScope,
    metrics_by_emp: dict[uuid.UUID, _ComputedEmployeeWindow],
    rules: ProductivityRuleConfigRead,
    department_id: uuid.UUID | None = None,
) -> list[DepartmentComparisonPoint]:
    dept_stmt = select(Department).order_by(Department.name.asc())
    if not scope.is_org_wide:
        if not scope.allowed_department_ids:
            return []
        dept_stmt = dept_stmt.where(Department.id.in_(scope.allowed_department_ids))
    if department_id is not None:
        dept_stmt = dept_stmt.where(Department.id == department_id)

    departments = db.scalars(dept_stmt).all()
    by_dept: dict[uuid.UUID, list[_ComputedEmployeeWindow]] = defaultdict(list)
    for m in metrics_by_emp.values():
        by_dept[m.employee.department_id].append(m)

    out: list[DepartmentComparisonPoint] = []
    for dept in departments:
        rows = by_dept.get(dept.id, [])
        emp_count = len(rows)
        work_s = sum(r.working_seconds for r in rows)
        act_s = sum(r.active_seconds for r in rows)
        idl_s = sum(r.idle_seconds for r in rows)
        brk_s = sum(r.break_seconds for r in rows)
        prod_s = sum(r.productive_app_seconds for r in rows)
        neut_s = sum(r.neutral_app_seconds for r in rows)
        unprod_s = sum(r.unproductive_app_seconds for r in rows)
        uncls_s = sum(r.unclassified_app_seconds for r in rows)

        denom = prod_s + neut_s + unprod_s + (uncls_s if rules.include_unclassified_in_denominator else 0)
        prod_pct = round((prod_s / denom) * 100.0, 1) if denom > 0 else None

        tasks_comp = sum(r.tasks_completed for r in rows)
        tasks_due = sum(r.tasks_due_in_period for r in rows)
        task_rate = round((tasks_comp / tasks_due) * 100.0, 1) if tasks_due > 0 else None

        pres_units = sum(r.present_units for r in rows)
        sched_days = sum(r.scheduled_days for r in rows)
        att_pct = min(100.0, round((pres_units / sched_days) * 100.0, 1)) if sched_days > 0 and any(r.attendance_pct is not None for r in rows) else None

        work_h = round(work_s / 3600.0, 2)
        out.append(
            DepartmentComparisonPoint(
                department_id=dept.id,
                department_name=dept.name,
                employee_count=emp_count,
                total_working_hours=work_h,
                avg_working_hours=round(work_h / emp_count, 2) if emp_count > 0 else 0.0,
                active_hours=round(act_s / 3600.0, 2),
                idle_hours=round(idl_s / 3600.0, 2),
                break_hours=round(brk_s / 3600.0, 2),
                productive_app_hours=round(prod_s / 3600.0, 2),
                neutral_app_hours=round(neut_s / 3600.0, 2),
                unproductive_app_hours=round(unprod_s / 3600.0, 2),
                productivity_percentage=prod_pct,
                task_completion_rate=task_rate,
                attendance_percentage=att_pct,
                tasks_completed=tasks_comp,
                tasks_due=tasks_due,
            )
        )
    return out


# ==================== PUBLIC SERVICE FUNCTIONS ====================


def build_analytics_overview(
    db: Session,
    scope: AccessScope,
    *,
    date_range: AnalyticsDatePreset = "30d",
    start_date: date | None = None,
    end_date: date | None = None,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    project_id: uuid.UUID | None = None,
    timezone_name: str = "UTC",
) -> AnalyticsOverviewResponse:
    assert_org_or_manager_access(scope)
    rules = get_active_rules(db)
    tz = safe_zone(timezone_name)
    win_start, win_end, s_day, e_day, prev_s_day, prev_e_day = resolve_analytics_date_bounds(
        date_range, start_date, end_date, timezone_name=timezone_name
    )
    prev_win_start = datetime.combine(prev_s_day, time.min, tzinfo=tz).astimezone(UTC)
    prev_win_end = datetime.combine(prev_e_day, time.max, tzinfo=UTC).astimezone(UTC)

    employees = _load_scoped_employees(
        db, scope, department_id=department_id, employee_id=employee_id
    )
    proj_ids = [project_id] if project_id else None

    cur_emp_metrics, cur_org_daily = _compute_window_metrics(
        db, employees, win_start, win_end, s_day, e_day, timezone_name, rules, project_ids=proj_ids
    )
    prev_emp_metrics, _ = _compute_window_metrics(
        db, employees, prev_win_start, prev_win_end, prev_s_day, prev_e_day, timezone_name, rules, project_ids=proj_ids
    )

    # Aggregate totals
    cur_work_h = round(sum(m.working_seconds for m in cur_emp_metrics.values()) / 3600.0, 2)
    prev_work_h = round(sum(m.working_seconds for m in prev_emp_metrics.values()) / 3600.0, 2)

    cur_act_h = round(sum(m.active_seconds for m in cur_emp_metrics.values()) / 3600.0, 2)
    prev_act_h = round(sum(m.active_seconds for m in prev_emp_metrics.values()) / 3600.0, 2)

    cur_idl_h = round(sum(m.idle_seconds for m in cur_emp_metrics.values()) / 3600.0, 2)
    prev_idl_h = round(sum(m.idle_seconds for m in prev_emp_metrics.values()) / 3600.0, 2)

    cur_brk_h = round(sum(m.break_seconds for m in cur_emp_metrics.values()) / 3600.0, 2)
    prev_brk_h = round(sum(m.break_seconds for m in prev_emp_metrics.values()) / 3600.0, 2)

    cur_prod_s = sum(m.productive_app_seconds for m in cur_emp_metrics.values())
    cur_neut_s = sum(m.neutral_app_seconds for m in cur_emp_metrics.values())
    cur_unprod_s = sum(m.unproductive_app_seconds for m in cur_emp_metrics.values())
    cur_uncls_s = sum(m.unclassified_app_seconds for m in cur_emp_metrics.values())
    cur_denom = cur_prod_s + cur_neut_s + cur_unprod_s + (cur_uncls_s if rules.include_unclassified_in_denominator else 0)
    cur_prod_pct = round((cur_prod_s / cur_denom) * 100.0, 1) if cur_denom > 0 else 0.0

    prev_prod_s = sum(m.productive_app_seconds for m in prev_emp_metrics.values())
    prev_neut_s = sum(m.neutral_app_seconds for m in prev_emp_metrics.values())
    prev_unprod_s = sum(m.unproductive_app_seconds for m in prev_emp_metrics.values())
    prev_uncls_s = sum(m.unclassified_app_seconds for m in prev_emp_metrics.values())
    prev_denom = prev_prod_s + prev_neut_s + prev_unprod_s + (prev_uncls_s if rules.include_unclassified_in_denominator else 0)
    prev_prod_pct = round((prev_prod_s / prev_denom) * 100.0, 1) if prev_denom > 0 else 0.0

    cur_tasks_done = sum(m.tasks_completed for m in cur_emp_metrics.values())
    prev_tasks_done = sum(m.tasks_completed for m in prev_emp_metrics.values())
    cur_tasks_overdue = sum(m.tasks_overdue for m in cur_emp_metrics.values())
    prev_tasks_overdue = sum(m.tasks_overdue for m in prev_emp_metrics.values())

    # Employees currently active (from EmployeeLiveStatus)
    emp_ids = [e.id for e in employees]
    currently_active_count = 0
    if emp_ids:
        currently_active_count = int(
            db.scalar(
                select(func.count())
                .select_from(EmployeeLiveStatus)
                .where(
                    EmployeeLiveStatus.employee_id.in_(emp_ids),
                    EmployeeLiveStatus.status == LiveWorkStatus.ACTIVE,
                )
            )
            or 0
        )

    cmp_label = f"vs {prev_s_day.isoformat()}..{prev_e_day.isoformat()}"
    kpis = [
        KpiDeltaCard(
            key="total_working_hours",
            label="Total Working Hours",
            value=cur_work_h,
            formatted_value=f"{cur_work_h:.1f}h",
            previous_value=prev_work_h,
            formatted_previous=f"{prev_work_h:.1f}h",
            change_percent=_pct_change(cur_work_h, prev_work_h),
            trend_direction=_trend_dir(cur_work_h, prev_work_h),
            trend_is_positive=cur_work_h >= prev_work_h,
            comparison_label=cmp_label,
            has_data=cur_work_h > 0 or prev_work_h > 0,
            unit="h",
        ),
        KpiDeltaCard(
            key="total_active_hours",
            label="Total Active Hours",
            value=cur_act_h,
            formatted_value=f"{cur_act_h:.1f}h",
            previous_value=prev_act_h,
            formatted_previous=f"{prev_act_h:.1f}h",
            change_percent=_pct_change(cur_act_h, prev_act_h),
            trend_direction=_trend_dir(cur_act_h, prev_act_h),
            trend_is_positive=cur_act_h >= prev_act_h,
            comparison_label=cmp_label,
            has_data=cur_act_h > 0 or prev_act_h > 0,
            unit="h",
        ),
        KpiDeltaCard(
            key="total_idle_hours",
            label="Total Idle Hours",
            value=cur_idl_h,
            formatted_value=f"{cur_idl_h:.1f}h",
            previous_value=prev_idl_h,
            formatted_previous=f"{prev_idl_h:.1f}h",
            change_percent=_pct_change(cur_idl_h, prev_idl_h),
            trend_direction=_trend_dir(cur_idl_h, prev_idl_h),
            trend_is_positive=cur_idl_h <= prev_idl_h,
            comparison_label=cmp_label,
            has_data=cur_idl_h > 0 or prev_idl_h > 0,
            unit="h",
        ),
        KpiDeltaCard(
            key="total_break_hours",
            label="Total Break Hours",
            value=cur_brk_h,
            formatted_value=f"{cur_brk_h:.1f}h",
            previous_value=prev_brk_h,
            formatted_previous=f"{prev_brk_h:.1f}h",
            change_percent=_pct_change(cur_brk_h, prev_brk_h),
            trend_direction=_trend_dir(cur_brk_h, prev_brk_h),
            trend_is_positive=True,
            comparison_label=cmp_label,
            has_data=cur_brk_h > 0 or prev_brk_h > 0,
            unit="h",
        ),
        KpiDeltaCard(
            key="avg_productivity_pct",
            label="Average Productivity",
            value=cur_prod_pct if cur_denom > 0 else 0.0,
            formatted_value=f"{cur_prod_pct:.1f}%" if cur_denom > 0 else "No data",
            previous_value=prev_prod_pct if prev_denom > 0 else None,
            formatted_previous=f"{prev_prod_pct:.1f}%" if prev_denom > 0 else "—",
            change_percent=_pct_change(cur_prod_pct, prev_prod_pct) if cur_denom > 0 and prev_denom > 0 else None,
            trend_direction=_trend_dir(cur_prod_pct, prev_prod_pct) if cur_denom > 0 and prev_denom > 0 else "flat",
            trend_is_positive=cur_prod_pct >= prev_prod_pct,
            comparison_label=cmp_label,
            has_data=cur_denom > 0,
            unit="%",
        ),
        KpiDeltaCard(
            key="completed_tasks",
            label="Completed Tasks",
            value=float(cur_tasks_done),
            formatted_value=str(cur_tasks_done),
            previous_value=float(prev_tasks_done),
            formatted_previous=str(prev_tasks_done),
            change_percent=_pct_change(float(cur_tasks_done), float(prev_tasks_done)),
            trend_direction=_trend_dir(float(cur_tasks_done), float(prev_tasks_done)),
            trend_is_positive=cur_tasks_done >= prev_tasks_done,
            comparison_label=cmp_label,
            has_data=True,
        ),
        KpiDeltaCard(
            key="overdue_tasks",
            label="Overdue Tasks",
            value=float(cur_tasks_overdue),
            formatted_value=str(cur_tasks_overdue),
            previous_value=float(prev_tasks_overdue),
            formatted_previous=str(prev_tasks_overdue),
            change_percent=_pct_change(float(cur_tasks_overdue), float(prev_tasks_overdue)),
            trend_direction=_trend_dir(float(cur_tasks_overdue), float(prev_tasks_overdue)),
            trend_is_positive=cur_tasks_overdue <= prev_tasks_overdue,
            comparison_label="current backlog",
            has_data=True,
        ),
        KpiDeltaCard(
            key="employees_currently_active",
            label="Employees Currently Active",
            value=float(currently_active_count),
            formatted_value=f"{currently_active_count}/{len(employees)}",
            previous_value=None,
            formatted_previous=None,
            change_percent=None,
            trend_direction="flat",
            trend_is_positive=True,
            comparison_label="live workstation state",
            has_data=True,
        ),
    ]

    total_time_s = max(
        1,
        sum(m.active_seconds for m in cur_emp_metrics.values())
        + sum(m.idle_seconds for m in cur_emp_metrics.values())
        + sum(m.break_seconds for m in cur_emp_metrics.values()),
    )
    act_s_tot = sum(m.active_seconds for m in cur_emp_metrics.values())
    idl_s_tot = sum(m.idle_seconds for m in cur_emp_metrics.values())
    brk_s_tot = sum(m.break_seconds for m in cur_emp_metrics.values())
    has_time_dist = (act_s_tot + idl_s_tot + brk_s_tot) > 0
    time_distribution = [
        TimeDistributionSlice(
            key="active",
            label="Active Time",
            seconds=act_s_tot,
            hours=round(act_s_tot / 3600.0, 2),
            percentage=round((act_s_tot / total_time_s) * 100.0, 1) if has_time_dist else 0.0,
        ),
        TimeDistributionSlice(
            key="idle",
            label="Idle Time",
            seconds=idl_s_tot,
            hours=round(idl_s_tot / 3600.0, 2),
            percentage=round((idl_s_tot / total_time_s) * 100.0, 1) if has_time_dist else 0.0,
        ),
        TimeDistributionSlice(
            key="break",
            label="Break Time",
            seconds=brk_s_tot,
            hours=round(brk_s_tot / 3600.0, 2),
            percentage=round((brk_s_tot / total_time_s) * 100.0, 1) if has_time_dist else 0.0,
        ),
    ]

    app_tot = max(1, cur_prod_s + cur_neut_s + cur_unprod_s + cur_uncls_s)
    has_app_dist = (cur_prod_s + cur_neut_s + cur_unprod_s + cur_uncls_s) > 0
    app_usage_distribution = [
        TimeDistributionSlice(
            key="productive",
            label="Productive",
            seconds=cur_prod_s,
            hours=round(cur_prod_s / 3600.0, 2),
            percentage=round((cur_prod_s / app_tot) * 100.0, 1) if has_app_dist else 0.0,
        ),
        TimeDistributionSlice(
            key="neutral",
            label="Neutral",
            seconds=cur_neut_s,
            hours=round(cur_neut_s / 3600.0, 2),
            percentage=round((cur_neut_s / app_tot) * 100.0, 1) if has_app_dist else 0.0,
        ),
        TimeDistributionSlice(
            key="unproductive",
            label="Unproductive",
            seconds=cur_unprod_s,
            hours=round(cur_unprod_s / 3600.0, 2),
            percentage=round((cur_unprod_s / app_tot) * 100.0, 1) if has_app_dist else 0.0,
        ),
        TimeDistributionSlice(
            key="unclassified",
            label="Unclassified",
            seconds=cur_uncls_s,
            hours=round(cur_uncls_s / 3600.0, 2),
            percentage=round((cur_uncls_s / app_tot) * 100.0, 1) if has_app_dist else 0.0,
        ),
    ]

    daily_trends = _build_daily_trend_points(cur_org_daily, rules)
    weekly_trends = _aggregate_period_buckets(cur_org_daily, rules, "weekly")
    monthly_trends = _aggregate_period_buckets(cur_org_daily, rules, "monthly")
    dept_comparisons = _build_department_comparisons(
        db, scope, cur_emp_metrics, rules, department_id=department_id
    )

    tracked_emps = sum(1 for m in cur_emp_metrics.values() if m.has_tracking_data)
    note = (
        f"Database-driven metrics across {len(employees)} scoped employees "
        f"({tracked_emps} with recorded tracking intervals in {s_day.isoformat()}..{e_day.isoformat()})."
    )

    return AnalyticsOverviewResponse(
        date_range=date_range,
        start_date=s_day,
        end_date=e_day,
        previous_start_date=prev_s_day,
        previous_end_date=prev_e_day,
        timezone=timezone_name,
        scope_label=scope.scope_label,
        data_availability_note=note,
        kpis=kpis,
        time_distribution=time_distribution,
        app_usage_distribution=app_usage_distribution,
        daily_trends=daily_trends,
        weekly_trends=weekly_trends,
        monthly_trends=monthly_trends,
        department_comparisons=dept_comparisons,
        rules=rules,
    )


def build_employee_analytics_list(
    db: Session,
    scope: AccessScope,
    *,
    date_range: AnalyticsDatePreset = "30d",
    start_date: date | None = None,
    end_date: date | None = None,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    project_id: uuid.UUID | None = None,
    search: str | None = None,
    sort_by: str = "total_working_hours",
    sort_order: str = "desc",
    timezone_name: str = "UTC",
    page: int = 1,
    page_size: int = 15,
) -> EmployeeAnalyticsListResponse:
    rules = get_active_rules(db)
    win_start, win_end, s_day, e_day, _, _ = resolve_analytics_date_bounds(
        date_range, start_date, end_date, timezone_name=timezone_name
    )
    employees = _load_scoped_employees(
        db,
        scope,
        department_id=department_id,
        employee_id=employee_id,
        search=search,
    )
    proj_ids = [project_id] if project_id else None
    metrics_by_emp, _ = _compute_window_metrics(
        db, employees, win_start, win_end, s_day, e_day, timezone_name, rules, project_ids=proj_ids
    )
    items = [_to_employee_item(m) for m in metrics_by_emp.values()]

    reverse = sort_order == "desc"
    valid_sort_fields = {
        "employee_name",
        "total_working_hours",
        "active_hours",
        "idle_hours",
        "break_hours",
        "productive_app_hours",
        "tasks_completed",
        "attendance_percentage",
        "productivity_percentage",
    }
    key_field = sort_by if sort_by in valid_sort_fields else "total_working_hours"
    items.sort(
        key=lambda x: (
            getattr(x, key_field) is None,
            getattr(x, key_field) if getattr(x, key_field) is not None else "",
        ),
        reverse=reverse,
    )

    total = len(items)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    return EmployeeAnalyticsListResponse(
        start_date=s_day,
        end_date=e_day,
        timezone=timezone_name,
        items=items[offset : offset + page_size],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def build_employee_detail_analytics(
    db: Session,
    scope: AccessScope,
    employee_id: uuid.UUID,
    *,
    date_range: AnalyticsDatePreset = "30d",
    start_date: date | None = None,
    end_date: date | None = None,
    project_id: uuid.UUID | None = None,
    timezone_name: str = "UTC",
) -> EmployeeDetailAnalyticsResponse:
    assert_employee_access(scope, employee_id)
    emp = db.scalar(
        select(Employee)
        .where(Employee.id == employee_id)
        .options(selectinload(Employee.department), selectinload(Employee.work_configuration))
    )
    if emp is None:
        raise NotFoundError("Employee not found.")

    rules = get_active_rules(db)
    win_start, win_end, s_day, e_day, _, _ = resolve_analytics_date_bounds(
        date_range, start_date, end_date, timezone_name=timezone_name
    )
    proj_ids = [project_id] if project_id else None
    metrics_map, emp_org_daily = _compute_window_metrics(
        db, [emp], win_start, win_end, s_day, e_day, timezone_name, rules, project_ids=proj_ids
    )
    computed = metrics_map[emp.id]

    # Activity timeline
    events = db.scalars(
        select(ActivityEvent)
        .where(
            ActivityEvent.employee_id == emp.id,
            ActivityEvent.occurred_at >= win_start,
            ActivityEvent.occurred_at <= win_end,
        )
        .order_by(ActivityEvent.occurred_at.desc())
        .limit(120)
    ).all()
    timeline = [
        ActiveIdleTimelineInterval(
            occurred_at=ev.occurred_at,
            event_type=ev.event_type.value,
            duration_seconds=ev.duration_seconds,
            idle_seconds=ev.idle_seconds,
            application_name=ev.application_name,
        )
        for ev in events
    ]

    # Application usage distribution
    app_logs = db.scalars(
        select(ApplicationUsageLog).where(
            ApplicationUsageLog.employee_id == emp.id,
            ApplicationUsageLog.started_at <= win_end,
            ApplicationUsageLog.ended_at >= win_start,
        )
    ).all()
    app_cls_map, _ = _load_classification_maps(db)
    now_utc = min(datetime.now(UTC), win_end)
    by_app: dict[tuple[str, str], dict[str, Any]] = {}
    for lg in app_logs:
        if lg.is_idle_excluded or lg.duration_seconds <= 0:
            continue
        clipped = _clip_interval(lg.started_at, lg.ended_at, win_start, win_end, now_utc)
        if clipped is None:
            continue
        cs, ce = clipped
        key = (lg.executable_name.lower(), lg.application_name)
        cat = _resolve_app_cat(lg.executable_name, emp.department_id, lg.category, app_cls_map)
        if key not in by_app:
            by_app[key] = {
                "application_name": lg.application_name,
                "executable_name": lg.executable_name,
                "category": cat.value,
                "intervals": [],
            }
        by_app[key]["intervals"].append((cs, ce, int((ce - cs).total_seconds())))

    app_dist_raw = []
    for entry in by_app.values():
        sec = merge_non_overlapping_seconds(entry["intervals"])
        app_dist_raw.append((entry["application_name"], entry["executable_name"], entry["category"], sec))
    total_app_sec = max(1, sum(x[3] for x in app_dist_raw))
    app_dist = [
        EmployeeAppUsageItem(
            application_name=name,
            executable_name=exe,
            category=cat,
            duration_seconds=sec,
            duration_hours=round(sec / 3600.0, 2),
            percentage=round((sec / total_app_sec) * 100.0, 1) if sum(x[3] for x in app_dist_raw) > 0 else 0.0,
        )
        for name, exe, cat, sec in sorted(app_dist_raw, key=lambda x: x[3], reverse=True)
    ]

    # Break history
    breaks = db.scalars(
        select(WorkBreak)
        .where(
            WorkBreak.employee_id == emp.id,
            WorkBreak.started_at >= win_start,
            WorkBreak.started_at <= win_end,
        )
        .order_by(WorkBreak.started_at.desc())
        .limit(100)
    ).all()
    break_history = [
        EmployeeBreakHistoryItem(
            id=br.id,
            break_type=br.break_type.value,
            reason=br.reason,
            started_at=br.started_at,
            ended_at=br.ended_at,
            duration_minutes=round(br.duration_seconds / 60.0, 1),
        )
        for br in breaks
    ]

    # Attendance history
    att_rows = db.scalars(
        select(Attendance)
        .where(
            Attendance.employee_id == emp.id,
            Attendance.attendance_date >= s_day,
            Attendance.attendance_date <= e_day,
        )
        .order_by(Attendance.attendance_date.desc())
    ).all()
    att_history = [
        EmployeeAttendanceHistoryEntry(
            attendance_date=a.attendance_date,
            status=a.status.value,
            check_in_at=a.check_in_at,
            check_out_at=a.check_out_at,
            total_working_minutes=a.total_working_minutes,
            late_duration_minutes=a.late_duration_minutes,
            notes=a.notes,
        )
        for a in att_rows
    ]

    # Task completion & project contribution
    task_stmt = (
        select(Task)
        .where(Task.assigned_employee_id == emp.id, Task.is_archived.is_(False))
        .options(selectinload(Task.project))
        .order_by(Task.due_date.desc())
    )
    if project_id is not None:
        task_stmt = task_stmt.where(Task.project_id == project_id)
    tasks = db.scalars(task_stmt).all()

    tz = safe_zone(timezone_name)
    today_local = datetime.now(UTC).astimezone(tz).date()
    task_history = [
        EmployeeTaskHistoryEntry(
            task_id=t.id,
            task_code=t.task_code,
            title=t.title,
            project_name=t.project.name if t.project else "—",
            status=t.status.value,
            priority=t.priority.value,
            due_date=t.due_date,
            estimated_hours=round(t.estimated_hours, 2),
            actual_hours=round(t.actual_seconds / 3600.0, 2),
            is_overdue=t.status != TaskStatus.COMPLETED and t.due_date < today_local,
        )
        for t in tasks
    ]

    # Project contribution (include TaskTimeEntry seconds inside window)
    time_entries = db.scalars(
        select(TaskTimeEntry).where(
            TaskTimeEntry.employee_id == emp.id,
            TaskTimeEntry.started_at >= win_start,
            TaskTimeEntry.started_at <= win_end,
        )
    ).all()
    time_by_proj: dict[uuid.UUID, int] = defaultdict(int)
    for te in time_entries:
        time_by_proj[te.project_id] += te.duration_seconds

    proj_stats: dict[uuid.UUID, dict[str, Any]] = {}
    for t in tasks:
        if t.project is None:
            continue
        p = t.project
        if p.id not in proj_stats:
            proj_stats[p.id] = {
                "project_id": p.id,
                "project_name": p.name,
                "project_code": p.code,
                "tasks_assigned": 0,
                "tasks_completed": 0,
                "estimated_hours": 0.0,
                "actual_seconds": 0,
            }
        proj_stats[p.id]["tasks_assigned"] += 1
        if t.status == TaskStatus.COMPLETED:
            proj_stats[p.id]["tasks_completed"] += 1
        proj_stats[p.id]["estimated_hours"] += t.estimated_hours
        proj_stats[p.id]["actual_seconds"] += t.actual_seconds

    project_contributions = [
        ProjectContributionItem(
            project_id=v["project_id"],
            project_name=v["project_name"],
            project_code=v["project_code"],
            tasks_assigned=v["tasks_assigned"],
            tasks_completed=v["tasks_completed"],
            logged_hours=round(
                (time_by_proj[v["project_id"]] or v["actual_seconds"]) / 3600.0, 2
            ),
            estimated_hours=round(v["estimated_hours"], 2),
        )
        for v in proj_stats.values()
    ]

    return EmployeeDetailAnalyticsResponse(
        employee=_to_employee_item(computed),
        start_date=s_day,
        end_date=e_day,
        timezone=timezone_name,
        daily_trends=_build_daily_trend_points(emp_org_daily, rules),
        weekly_summaries=_aggregate_period_buckets(emp_org_daily, rules, "weekly"),
        monthly_summaries=_aggregate_period_buckets(emp_org_daily, rules, "monthly"),
        activity_timeline=timeline,
        application_distribution=app_dist,
        break_history=break_history,
        attendance_history=att_history,
        task_history=task_history,
        project_contributions=project_contributions,
        rules=rules,
    )


def build_department_analytics_list(
    db: Session,
    scope: AccessScope,
    *,
    date_range: AnalyticsDatePreset = "30d",
    start_date: date | None = None,
    end_date: date | None = None,
    timezone_name: str = "UTC",
) -> DepartmentAnalyticsListResponse:
    assert_org_or_manager_access(scope)
    rules = get_active_rules(db)
    win_start, win_end, s_day, e_day, _, _ = resolve_analytics_date_bounds(
        date_range, start_date, end_date, timezone_name=timezone_name
    )
    employees = _load_scoped_employees(db, scope)
    metrics_map, _ = _compute_window_metrics(
        db, employees, win_start, win_end, s_day, e_day, timezone_name, rules
    )
    items = _build_department_comparisons(db, scope, metrics_map, rules)
    return DepartmentAnalyticsListResponse(
        start_date=s_day,
        end_date=e_day,
        timezone=timezone_name,
        items=items,
        total=len(items),
    )


def build_department_detail_analytics(
    db: Session,
    scope: AccessScope,
    department_id: uuid.UUID,
    *,
    date_range: AnalyticsDatePreset = "30d",
    start_date: date | None = None,
    end_date: date | None = None,
    timezone_name: str = "UTC",
) -> DepartmentDetailAnalyticsResponse:
    assert_department_access(scope, department_id)
    dept = db.scalar(select(Department).where(Department.id == department_id))
    if dept is None:
        raise NotFoundError("Department not found.")

    rules = get_active_rules(db)
    win_start, win_end, s_day, e_day, _, _ = resolve_analytics_date_bounds(
        date_range, start_date, end_date, timezone_name=timezone_name
    )
    employees = _load_scoped_employees(db, scope, department_id=department_id)
    metrics_map, org_daily = _compute_window_metrics(
        db, employees, win_start, win_end, s_day, e_day, timezone_name, rules
    )
    comparisons = _build_department_comparisons(
        db, scope, metrics_map, rules, department_id=department_id
    )
    dept_point = comparisons[0] if comparisons else DepartmentComparisonPoint(
        department_id=dept.id,
        department_name=dept.name,
        employee_count=0,
        total_working_hours=0.0,
        avg_working_hours=0.0,
        active_hours=0.0,
        idle_hours=0.0,
        break_hours=0.0,
        productive_app_hours=0.0,
        neutral_app_hours=0.0,
        unproductive_app_hours=0.0,
    )

    # Department attendance daily trend
    emp_ids = [e.id for e in employees]
    att_rows = (
        db.scalars(
            select(Attendance).where(
                Attendance.employee_id.in_(emp_ids),
                Attendance.attendance_date >= s_day,
                Attendance.attendance_date <= e_day,
            )
        ).all()
        if emp_ids
        else []
    )
    att_by_day: dict[date, dict[str, int]] = defaultdict(lambda: {"present": 0, "late": 0, "absent": 0, "half_day": 0})
    for a in att_rows:
        if a.status == AttendanceStatus.PRESENT:
            att_by_day[a.attendance_date]["present"] += 1
        elif a.status == AttendanceStatus.LATE:
            att_by_day[a.attendance_date]["late"] += 1
        elif a.status == AttendanceStatus.ABSENT:
            att_by_day[a.attendance_date]["absent"] += 1
        elif a.status == AttendanceStatus.HALF_DAY:
            att_by_day[a.attendance_date]["half_day"] += 1

    att_trends = [
        {"date": d.isoformat(), **att_by_day[d]}
        for d in sorted(org_daily.keys())
    ]

    return DepartmentDetailAnalyticsResponse(
        department=dept_point,
        start_date=s_day,
        end_date=e_day,
        timezone=timezone_name,
        daily_trends=_build_daily_trend_points(org_daily, rules),
        attendance_trends=att_trends,
        employees=[_to_employee_item(m) for m in metrics_map.values()],
    )


# ==================== DEDICATED REPORT QUERIES ====================


def build_working_hours_report(
    db: Session,
    scope: AccessScope,
    *,
    date_range: AnalyticsDatePreset = "30d",
    start_date: date | None = None,
    end_date: date | None = None,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    grouping: str = "employee",
    timezone_name: str = "UTC",
    page: int = 1,
    page_size: int = 20,
) -> WorkingHoursReportResponse:
    assert_org_or_manager_access(scope)
    rules = get_active_rules(db)
    win_start, win_end, s_day, e_day, _, _ = resolve_analytics_date_bounds(
        date_range, start_date, end_date, timezone_name=timezone_name
    )
    employees = _load_scoped_employees(
        db, scope, department_id=department_id, employee_id=employee_id
    )
    metrics_map, org_daily = _compute_window_metrics(
        db, employees, win_start, win_end, s_day, e_day, timezone_name, rules
    )

    rows: list[WorkingHoursReportRow] = []
    if grouping == "department":
        depts = _build_department_comparisons(db, scope, metrics_map, rules, department_id=department_id)
        by_dept_emps: dict[uuid.UUID, list[_ComputedEmployeeWindow]] = defaultdict(list)
        for m in metrics_map.values():
            by_dept_emps[m.employee.department_id].append(m)
        for d in depts:
            sub = by_dept_emps.get(d.department_id, [])
            firsts = [r.first_login for r in sub if r.first_login is not None]
            lasts = [r.last_logout for r in sub if r.last_logout is not None]
            rows.append(
                WorkingHoursReportRow(
                    employee_id=d.department_id,
                    employee_code="DEPT",
                    employee_name=d.department_name,
                    department_name=d.department_name,
                    period_label=f"{s_day.isoformat()}..{e_day.isoformat()}",
                    first_login=min(firsts) if firsts else None,
                    last_logout=max(lasts) if lasts else None,
                    total_session_hours=round(sum(r.session_seconds for r in sub) / 3600.0, 2),
                    total_tracked_hours=d.total_working_hours,
                    active_hours=d.active_hours,
                    idle_hours=d.idle_hours,
                    break_hours=d.break_hours,
                    overtime_hours=round(sum(r.overtime_seconds for r in sub) / 3600.0, 2),
                    work_sessions_count=sum(r.sessions_count for r in sub),
                    session_interruptions=sum(r.interruptions for r in sub),
                    scheduled_hours=round(sum(r.scheduled_hours for r in sub), 2),
                    has_tracking_data=any(r.has_tracking_data for r in sub),
                )
            )
    elif grouping in ("daily", "weekly", "monthly"):
        buckets = (
            _build_daily_trend_points(org_daily, rules)
            if grouping == "daily"
            else _aggregate_period_buckets(org_daily, rules, grouping)
        )
        for b in buckets:
            label = b.date.isoformat() if hasattr(b, "date") else b.period_label
            rows.append(
                WorkingHoursReportRow(
                    employee_id=uuid.UUID(int=0),
                    employee_code=grouping.upper(),
                    employee_name=label,
                    department_name="All Scoped",
                    period_label=label,
                    first_login=None,
                    last_logout=None,
                    total_session_hours=round(b.working_hours + b.break_hours, 2),
                    total_tracked_hours=b.working_hours,
                    active_hours=b.active_hours,
                    idle_hours=b.idle_hours,
                    break_hours=b.break_hours,
                    overtime_hours=0.0,
                    work_sessions_count=0,
                    session_interruptions=0,
                    scheduled_hours=0.0,
                    has_tracking_data=(b.working_hours + b.active_hours + b.idle_hours + b.break_hours) > 0,
                )
            )
    else:
        for m in metrics_map.values():
            emp = m.employee
            rows.append(
                WorkingHoursReportRow(
                    employee_id=emp.id,
                    employee_code=emp.employee_code,
                    employee_name=f"{emp.first_name} {emp.last_name}".strip(),
                    department_name=emp.department.name if emp.department else "Unassigned",
                    period_label=f"{s_day.isoformat()}..{e_day.isoformat()}",
                    first_login=m.first_login,
                    last_logout=m.last_logout,
                    total_session_hours=round(m.session_seconds / 3600.0, 2),
                    total_tracked_hours=round(m.working_seconds / 3600.0, 2),
                    active_hours=round(m.active_seconds / 3600.0, 2),
                    idle_hours=round(m.idle_seconds / 3600.0, 2),
                    break_hours=round(m.break_seconds / 3600.0, 2),
                    overtime_hours=round(m.overtime_seconds / 3600.0, 2),
                    work_sessions_count=m.sessions_count,
                    session_interruptions=m.interruptions,
                    scheduled_hours=m.scheduled_hours,
                    has_tracking_data=m.has_tracking_data,
                )
            )

    summary = {
        "total_session_hours": round(sum(m.session_seconds for m in metrics_map.values()) / 3600.0, 2),
        "total_tracked_hours": round(sum(m.working_seconds for m in metrics_map.values()) / 3600.0, 2),
        "total_active_hours": round(sum(m.active_seconds for m in metrics_map.values()) / 3600.0, 2),
        "total_idle_hours": round(sum(m.idle_seconds for m in metrics_map.values()) / 3600.0, 2),
        "total_break_hours": round(sum(m.break_seconds for m in metrics_map.values()) / 3600.0, 2),
        "total_overtime_hours": round(sum(m.overtime_seconds for m in metrics_map.values()) / 3600.0, 2),
        "total_sessions": sum(m.sessions_count for m in metrics_map.values()),
        "total_interruptions": sum(m.interruptions for m in metrics_map.values()),
    }

    total = len(rows)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    return WorkingHoursReportResponse(
        start_date=s_day,
        end_date=e_day,
        grouping=grouping,
        timezone=timezone_name,
        summary=summary,
        items=rows[offset : offset + page_size],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def build_active_idle_report(
    db: Session,
    scope: AccessScope,
    *,
    date_range: AnalyticsDatePreset = "30d",
    start_date: date | None = None,
    end_date: date | None = None,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    timezone_name: str = "UTC",
    page: int = 1,
    page_size: int = 20,
) -> ActiveIdleReportResponse:
    assert_org_or_manager_access(scope)
    rules = get_active_rules(db)
    win_start, win_end, s_day, e_day, _, _ = resolve_analytics_date_bounds(
        date_range, start_date, end_date, timezone_name=timezone_name
    )
    employees = _load_scoped_employees(
        db, scope, department_id=department_id, employee_id=employee_id
    )
    metrics_map, org_daily = _compute_window_metrics(
        db, employees, win_start, win_end, s_day, e_day, timezone_name, rules
    )
    items = [_to_employee_item(m) for m in metrics_map.values()]
    items.sort(key=lambda x: x.active_hours, reverse=True)

    act_h = round(sum(m.active_seconds for m in metrics_map.values()) / 3600.0, 2)
    idl_h = round(sum(m.idle_seconds for m in metrics_map.values()) / 3600.0, 2)
    tot_h = act_h + idl_h
    summary = {
        "total_active_hours": act_h,
        "total_idle_hours": idl_h,
        "active_ratio_pct": round((act_h / tot_h) * 100.0, 1) if tot_h > 0 else 0.0,
        "idle_ratio_pct": round((idl_h / tot_h) * 100.0, 1) if tot_h > 0 else 0.0,
    }
    total = len(items)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    return ActiveIdleReportResponse(
        start_date=s_day,
        end_date=e_day,
        timezone=timezone_name,
        summary=summary,
        daily_trends=_build_daily_trend_points(org_daily, rules),
        items=items[offset : offset + page_size],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def build_breaks_report(
    db: Session,
    scope: AccessScope,
    *,
    date_range: AnalyticsDatePreset = "30d",
    start_date: date | None = None,
    end_date: date | None = None,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    timezone_name: str = "UTC",
    page: int = 1,
    page_size: int = 20,
) -> BreakReportResponse:
    assert_org_or_manager_access(scope)
    win_start, win_end, s_day, e_day, _, _ = resolve_analytics_date_bounds(
        date_range, start_date, end_date, timezone_name=timezone_name
    )
    employees = _load_scoped_employees(
        db, scope, department_id=department_id, employee_id=employee_id
    )
    emp_ids = [e.id for e in employees]
    emp_map = {e.id: e for e in employees}

    rows: list[WorkBreak] = []
    if emp_ids:
        rows = list(
            db.scalars(
                select(WorkBreak)
                .where(
                    WorkBreak.employee_id.in_(emp_ids),
                    WorkBreak.started_at >= win_start,
                    WorkBreak.started_at <= win_end,
                )
                .order_by(WorkBreak.started_at.desc())
            ).all()
        )

    by_type_sec: dict[str, int] = defaultdict(int)
    by_type_cnt: dict[str, int] = defaultdict(int)
    out_rows: list[BreakReportRow] = []
    for br in rows:
        emp = emp_map.get(br.employee_id)
        bt = br.break_type.value
        by_type_sec[bt] += br.duration_seconds
        by_type_cnt[bt] += 1
        out_rows.append(
            BreakReportRow(
                id=br.id,
                employee_id=br.employee_id,
                employee_code=emp.employee_code if emp else "—",
                employee_name=f"{emp.first_name} {emp.last_name}".strip() if emp else "Unknown",
                department_name=emp.department.name if emp and emp.department else "Unassigned",
                break_type=bt,
                reason=br.reason,
                started_at=br.started_at,
                ended_at=br.ended_at,
                duration_minutes=round(br.duration_seconds / 60.0, 1),
            )
        )

    total_sec = sum(br.duration_seconds for br in rows)
    total = len(out_rows)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    return BreakReportResponse(
        start_date=s_day,
        end_date=e_day,
        timezone=timezone_name,
        summary={
            "total_breaks": total,
            "total_break_hours": round(total_sec / 3600.0, 2),
            "avg_break_minutes": round((total_sec / total) / 60.0, 1) if total > 0 else 0.0,
        },
        by_type=[
            {
                "break_type": k,
                "count": by_type_cnt[k],
                "total_minutes": round(v / 60.0, 1),
            }
            for k, v in sorted(by_type_sec.items())
        ],
        items=out_rows[offset : offset + page_size],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def build_attendance_report(
    db: Session,
    scope: AccessScope,
    *,
    date_range: AnalyticsDatePreset = "30d",
    start_date: date | None = None,
    end_date: date | None = None,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    timezone_name: str = "UTC",
    page: int = 1,
    page_size: int = 20,
) -> AttendanceReportResponse:
    assert_org_or_manager_access(scope)
    rules = get_active_rules(db)
    win_start, win_end, s_day, e_day, _, _ = resolve_analytics_date_bounds(
        date_range, start_date, end_date, timezone_name=timezone_name
    )
    employees = _load_scoped_employees(
        db, scope, department_id=department_id, employee_id=employee_id
    )
    metrics_map, org_daily = _compute_window_metrics(
        db, employees, win_start, win_end, s_day, e_day, timezone_name, rules
    )

    emp_rows: list[AttendanceEmployeeReportRow] = []
    for m in metrics_map.values():
        emp = m.employee
        emp_rows.append(
            AttendanceEmployeeReportRow(
                employee_id=emp.id,
                employee_code=emp.employee_code,
                employee_name=f"{emp.first_name} {emp.last_name}".strip(),
                department_name=emp.department.name if emp.department else "Unassigned",
                scheduled_working_days=m.scheduled_days,
                present_days=m.present_days,
                absent_days=m.absent_days,
                half_days=m.half_days,
                late_logins=m.late_logins,
                early_logouts=m.early_logouts,
                approved_leave_days=m.approved_leave_days,
                attendance_percentage=m.attendance_pct,
                total_working_hours=round(m.working_seconds / 3600.0, 2),
            )
        )

    emp_ids = [e.id for e in employees]
    emp_map = {e.id: e for e in employees}
    att_records = (
        db.scalars(
            select(Attendance)
            .where(
                Attendance.employee_id.in_(emp_ids),
                Attendance.attendance_date >= s_day,
                Attendance.attendance_date <= e_day,
            )
            .order_by(Attendance.attendance_date.desc())
        ).all()
        if emp_ids
        else []
    )

    # Monthly / daily calendar & late trend
    cal_map: dict[date, dict[str, int]] = {
        d: {"present": 0, "late": 0, "absent": 0, "half_day": 0, "on_leave": 0, "holiday": 0}
        for d in sorted(org_daily.keys())
    }
    history_rows: list[dict[str, Any]] = []
    for a in att_records:
        if a.attendance_date in cal_map:
            key = a.status.value
            if key in cal_map[a.attendance_date]:
                cal_map[a.attendance_date][key] += 1
        emp = emp_map.get(a.employee_id)
        history_rows.append(
            {
                "attendance_date": a.attendance_date.isoformat(),
                "employee_id": str(a.employee_id),
                "employee_code": emp.employee_code if emp else "—",
                "employee_name": f"{emp.first_name} {emp.last_name}".strip() if emp else "Unknown",
                "department_name": emp.department.name if emp and emp.department else "Unassigned",
                "status": a.status.value,
                "check_in_at": a.check_in_at.isoformat() if a.check_in_at else None,
                "check_out_at": a.check_out_at.isoformat() if a.check_out_at else None,
                "total_working_minutes": a.total_working_minutes,
                "late_duration_minutes": a.late_duration_minutes,
                "notes": a.notes,
            }
        )

    dept_comp = [
        {
            "department_id": str(d.department_id),
            "department_name": d.department_name,
            "employee_count": d.employee_count,
            "attendance_percentage": d.attendance_percentage,
        }
        for d in _build_department_comparisons(db, scope, metrics_map, rules, department_id=department_id)
    ]

    tot_present = sum(r.present_days for r in emp_rows)
    tot_absent = sum(r.absent_days for r in emp_rows)
    tot_half = sum(r.half_days for r in emp_rows)
    tot_late = sum(r.late_logins for r in emp_rows)
    tot_early = sum(r.early_logouts for r in emp_rows)
    tot_sched = sum(r.scheduled_working_days for r in emp_rows)
    tot_leave = sum(r.approved_leave_days for r in emp_rows)
    pres_units = sum(m.present_units for m in metrics_map.values())
    overall_att_pct = (
        min(100.0, round((pres_units / tot_sched) * 100.0, 1))
        if tot_sched > 0 and len(att_records) > 0
        else None
    )

    total = len(emp_rows)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    return AttendanceReportResponse(
        start_date=s_day,
        end_date=e_day,
        timezone=timezone_name,
        summary={
            "present_days": tot_present,
            "absent_days": tot_absent,
            "half_days": tot_half,
            "late_logins": tot_late,
            "early_logouts": tot_early,
            "scheduled_working_days": tot_sched,
            "approved_leave_days": round(tot_leave, 1),
            "attendance_percentage": overall_att_pct,
        },
        department_comparison=dept_comp,
        late_arrival_trends=[
            {"date": d.isoformat(), "late_count": v["late"], "present_count": v["present"]}
            for d, v in cal_map.items()
        ],
        monthly_calendar=[
            {"date": d.isoformat(), **v}
            for d, v in cal_map.items()
        ],
        items=emp_rows[offset : offset + page_size],
        history=history_rows[:100],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def build_application_usage_report(
    db: Session,
    scope: AccessScope,
    *,
    date_range: AnalyticsDatePreset = "30d",
    start_date: date | None = None,
    end_date: date | None = None,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    category: ApplicationCategory | None = None,
    timezone_name: str = "UTC",
    page: int = 1,
    page_size: int = 20,
) -> AppUsageReportResponse:
    assert_org_or_manager_access(scope)
    rules = get_active_rules(db)
    win_start, win_end, s_day, e_day, _, _ = resolve_analytics_date_bounds(
        date_range, start_date, end_date, timezone_name=timezone_name
    )
    employees = _load_scoped_employees(
        db, scope, department_id=department_id, employee_id=employee_id
    )
    emp_ids = [e.id for e in employees]
    emp_map = {e.id: e for e in employees}
    now_utc = min(datetime.now(UTC), win_end)
    app_cls_map, _ = _load_classification_maps(db)

    logs = (
        db.scalars(
            select(ApplicationUsageLog).where(
                ApplicationUsageLog.employee_id.in_(emp_ids),
                ApplicationUsageLog.started_at <= win_end,
                ApplicationUsageLog.ended_at >= win_start,
            )
        ).all()
        if emp_ids
        else []
    )

    by_app_emp: dict[tuple[str, uuid.UUID], list[tuple[datetime, datetime, int]]] = defaultdict(list)
    app_meta: dict[str, dict[str, Any]] = {}
    emp_cats: dict[uuid.UUID, dict[ApplicationCategory, list[tuple[datetime, datetime, int]]]] = defaultdict(lambda: defaultdict(list))
    dept_cats: dict[uuid.UUID, dict[ApplicationCategory, list[tuple[datetime, datetime, int]]]] = defaultdict(lambda: defaultdict(list))

    for lg in logs:
        if lg.is_idle_excluded or lg.duration_seconds <= 0:
            continue
        emp = emp_map.get(lg.employee_id)
        if emp is None:
            continue
        clipped = _clip_interval(lg.started_at, lg.ended_at, win_start, win_end, now_utc)
        if clipped is None:
            continue
        cs, ce = clipped
        dur = int((ce - cs).total_seconds())
        cat = _resolve_app_cat(lg.executable_name, emp.department_id, lg.category, app_cls_map)
        if category is not None and cat != category:
            continue

        exe_key = lg.executable_name.lower()
        by_app_emp[(exe_key, emp.id)].append((cs, ce, dur))
        if exe_key not in app_meta:
            app_meta[exe_key] = {
                "application_name": lg.application_name,
                "executable_name": lg.executable_name,
                "category": cat.value,
                "employees": set(),
            }
        app_meta[exe_key]["employees"].add(emp.id)
        emp_cats[emp.id][cat].append((cs, ce, dur))
        dept_cats[emp.department_id][cat].append((cs, ce, dur))

    app_totals: dict[str, int] = defaultdict(int)
    for (exe_key, _), ivs in by_app_emp.items():
        app_totals[exe_key] += merge_non_overlapping_seconds(ivs)

    most_used = [
        {
            "application_name": app_meta[k]["application_name"],
            "executable_name": app_meta[k]["executable_name"],
            "category": app_meta[k]["category"],
            "duration_seconds": sec,
            "duration_hours": round(sec / 3600.0, 2),
            "users_count": len(app_meta[k]["employees"]),
        }
        for k, sec in sorted(app_totals.items(), key=lambda x: x[1], reverse=True)
    ]

    employee_usage = []
    prod_tot, neut_tot, unprod_tot, uncls_tot = 0, 0, 0, 0
    for emp in employees:
        cdict = emp_cats[emp.id]
        p = merge_non_overlapping_seconds(cdict[ApplicationCategory.PRODUCTIVE])
        n = merge_non_overlapping_seconds(cdict[ApplicationCategory.NEUTRAL])
        u = merge_non_overlapping_seconds(cdict[ApplicationCategory.UNPRODUCTIVE])
        uc = merge_non_overlapping_seconds(cdict[ApplicationCategory.UNCLASSIFIED])
        prod_tot += p
        neut_tot += n
        unprod_tot += u
        uncls_tot += uc
        denom = p + n + u + (uc if rules.include_unclassified_in_denominator else 0)
        employee_usage.append(
            {
                "employee_id": str(emp.id),
                "employee_code": emp.employee_code,
                "employee_name": f"{emp.first_name} {emp.last_name}".strip(),
                "department_name": emp.department.name if emp.department else "Unassigned",
                "productive_hours": round(p / 3600.0, 2),
                "neutral_hours": round(n / 3600.0, 2),
                "unproductive_hours": round(u / 3600.0, 2),
                "unclassified_hours": round(uc / 3600.0, 2),
                "total_hours": round((p + n + u + uc) / 3600.0, 2),
                "productivity_percentage": round((p / denom) * 100.0, 1) if denom > 0 else None,
            }
        )
    employee_usage.sort(key=lambda x: x["total_hours"], reverse=True)

    depts = db.scalars(select(Department)).all()
    dept_name_map = {d.id: d.name for d in depts}
    department_usage = []
    for d_id, cdict in dept_cats.items():
        # Merge per employee inside dept
        d_emps = [e for e in employees if e.department_id == d_id]
        dp = sum(merge_non_overlapping_seconds(emp_cats[e.id][ApplicationCategory.PRODUCTIVE]) for e in d_emps)
        dn = sum(merge_non_overlapping_seconds(emp_cats[e.id][ApplicationCategory.NEUTRAL]) for e in d_emps)
        du = sum(merge_non_overlapping_seconds(emp_cats[e.id][ApplicationCategory.UNPRODUCTIVE]) for e in d_emps)
        duc = sum(merge_non_overlapping_seconds(emp_cats[e.id][ApplicationCategory.UNCLASSIFIED]) for e in d_emps)
        department_usage.append(
            {
                "department_id": str(d_id),
                "department_name": dept_name_map.get(d_id, "Unassigned"),
                "productive_hours": round(dp / 3600.0, 2),
                "neutral_hours": round(dn / 3600.0, 2),
                "unproductive_hours": round(du / 3600.0, 2),
                "unclassified_hours": round(duc / 3600.0, 2),
                "total_hours": round((dp + dn + du + duc) / 3600.0, 2),
            }
        )

    total = len(most_used)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    return AppUsageReportResponse(
        start_date=s_day,
        end_date=e_day,
        timezone=timezone_name,
        summary={
            "productive_hours": round(prod_tot / 3600.0, 2),
            "neutral_hours": round(neut_tot / 3600.0, 2),
            "unproductive_hours": round(unprod_tot / 3600.0, 2),
            "unclassified_hours": round(uncls_tot / 3600.0, 2),
            "unique_applications": total,
        },
        most_used_applications=most_used[offset : offset + page_size],
        employee_usage=employee_usage,
        department_usage=department_usage,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def build_website_usage_report(
    db: Session,
    scope: AccessScope,
    *,
    date_range: AnalyticsDatePreset = "30d",
    start_date: date | None = None,
    end_date: date | None = None,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    category: ApplicationCategory | None = None,
    timezone_name: str = "UTC",
    page: int = 1,
    page_size: int = 20,
) -> WebsiteUsageReportResponse:
    assert_org_or_manager_access(scope)
    win_start, win_end, s_day, e_day, _, _ = resolve_analytics_date_bounds(
        date_range, start_date, end_date, timezone_name=timezone_name
    )
    employees = _load_scoped_employees(
        db, scope, department_id=department_id, employee_id=employee_id
    )
    emp_ids = [e.id for e in employees]
    emp_map = {e.id: e for e in employees}
    now_utc = min(datetime.now(UTC), win_end)
    _, web_cls_map = _load_classification_maps(db)

    logs = (
        db.scalars(
            select(WebsiteUsageLog).where(
                WebsiteUsageLog.employee_id.in_(emp_ids),
                WebsiteUsageLog.started_at <= win_end,
                WebsiteUsageLog.ended_at >= win_start,
            )
        ).all()
        if emp_ids
        else []
    )

    by_dom_emp: dict[tuple[str, uuid.UUID], list[tuple[datetime, datetime, int]]] = defaultdict(list)
    dom_meta: dict[str, dict[str, Any]] = {}
    emp_cats: dict[uuid.UUID, dict[ApplicationCategory, list[tuple[datetime, datetime, int]]]] = defaultdict(lambda: defaultdict(list))

    for lg in logs:
        if lg.duration_seconds <= 0:
            continue
        emp = emp_map.get(lg.employee_id)
        if emp is None:
            continue
        clipped = _clip_interval(lg.started_at, lg.ended_at, win_start, win_end, now_utc)
        if clipped is None:
            continue
        cs, ce = clipped
        dur = int((ce - cs).total_seconds())
        cat = _resolve_web_cat(lg.domain, emp.department_id, lg.category, web_cls_map)
        if category is not None and cat != category:
            continue
        dk = lg.domain.lower()
        by_dom_emp[(dk, emp.id)].append((cs, ce, dur))
        if dk not in dom_meta:
            dom_meta[dk] = {"domain": lg.domain, "category": cat.value, "employees": set()}
        dom_meta[dk]["employees"].add(emp.id)
        emp_cats[emp.id][cat].append((cs, ce, dur))

    dom_totals: dict[str, int] = defaultdict(int)
    for (dk, _), ivs in by_dom_emp.items():
        dom_totals[dk] += merge_non_overlapping_seconds(ivs)

    most_used = [
        {
            "domain": dom_meta[k]["domain"],
            "category": dom_meta[k]["category"],
            "duration_seconds": sec,
            "duration_hours": round(sec / 3600.0, 2),
            "users_count": len(dom_meta[k]["employees"]),
        }
        for k, sec in sorted(dom_totals.items(), key=lambda x: x[1], reverse=True)
    ]

    prod_tot, neut_tot, unprod_tot, uncls_tot = 0, 0, 0, 0
    employee_usage = []
    for emp in employees:
        cdict = emp_cats[emp.id]
        p = merge_non_overlapping_seconds(cdict[ApplicationCategory.PRODUCTIVE])
        n = merge_non_overlapping_seconds(cdict[ApplicationCategory.NEUTRAL])
        u = merge_non_overlapping_seconds(cdict[ApplicationCategory.UNPRODUCTIVE])
        uc = merge_non_overlapping_seconds(cdict[ApplicationCategory.UNCLASSIFIED])
        prod_tot += p
        neut_tot += n
        unprod_tot += u
        uncls_tot += uc
        employee_usage.append(
            {
                "employee_id": str(emp.id),
                "employee_code": emp.employee_code,
                "employee_name": f"{emp.first_name} {emp.last_name}".strip(),
                "department_name": emp.department.name if emp.department else "Unassigned",
                "productive_hours": round(p / 3600.0, 2),
                "neutral_hours": round(n / 3600.0, 2),
                "unproductive_hours": round(u / 3600.0, 2),
                "total_hours": round((p + n + u + uc) / 3600.0, 2),
            }
        )

    dept_usage_map: dict[uuid.UUID, dict[str, Any]] = {}
    for emp in employees:
        d_id = emp.department_id
        if d_id not in dept_usage_map:
            dept_usage_map[d_id] = {
                "department_id": str(d_id),
                "department_name": emp.department.name if emp.department else "Unassigned",
                "productive_hours": 0.0,
                "neutral_hours": 0.0,
                "unproductive_hours": 0.0,
                "total_hours": 0.0,
            }
    for row, emp in zip(employee_usage, employees):
        d = dept_usage_map[emp.department_id]
        d["productive_hours"] = round(d["productive_hours"] + row["productive_hours"], 2)
        d["neutral_hours"] = round(d["neutral_hours"] + row["neutral_hours"], 2)
        d["unproductive_hours"] = round(d["unproductive_hours"] + row["unproductive_hours"], 2)
        d["total_hours"] = round(d["total_hours"] + row["total_hours"], 2)

    total = len(most_used)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    return WebsiteUsageReportResponse(
        start_date=s_day,
        end_date=e_day,
        timezone=timezone_name,
        summary={
            "productive_hours": round(prod_tot / 3600.0, 2),
            "neutral_hours": round(neut_tot / 3600.0, 2),
            "unproductive_hours": round(unprod_tot / 3600.0, 2),
            "unclassified_hours": round(uncls_tot / 3600.0, 2),
            "unique_domains": total,
        },
        most_used_domains=most_used[offset : offset + page_size],
        employee_usage=employee_usage,
        department_usage=list(dept_usage_map.values()),
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def build_tasks_performance_report(
    db: Session,
    scope: AccessScope,
    *,
    date_range: AnalyticsDatePreset = "30d",
    start_date: date | None = None,
    end_date: date | None = None,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    project_id: uuid.UUID | None = None,
    timezone_name: str = "UTC",
    page: int = 1,
    page_size: int = 20,
) -> TaskPerformanceReportResponse:
    assert_org_or_manager_access(scope)
    tz = safe_zone(timezone_name)
    _, _, s_day, e_day, _, _ = resolve_analytics_date_bounds(
        date_range, start_date, end_date, timezone_name=timezone_name
    )
    employees = _load_scoped_employees(
        db, scope, department_id=department_id, employee_id=employee_id
    )
    emp_ids = [e.id for e in employees]
    emp_map = {e.id: e for e in employees}

    stmt = (
        select(Task)
        .where(Task.is_archived.is_(False))
        .options(selectinload(Task.project), selectinload(Task.department))
    )
    if not scope.is_org_wide:
        conds = []
        if emp_ids:
            conds.append(Task.assigned_employee_id.in_(emp_ids))
        if scope.allowed_department_ids:
            conds.append(Task.department_id.in_(scope.allowed_department_ids))
        if not conds:
            tasks = []
        else:
            stmt = stmt.where(or_(*conds))
            if department_id is not None:
                stmt = stmt.where(Task.department_id == department_id)
            if employee_id is not None:
                stmt = stmt.where(Task.assigned_employee_id == employee_id)
            if project_id is not None:
                stmt = stmt.where(Task.project_id == project_id)
            tasks = list(db.scalars(stmt).all())
    else:
        if department_id is not None:
            stmt = stmt.where(Task.department_id == department_id)
        if employee_id is not None:
            stmt = stmt.where(Task.assigned_employee_id == employee_id)
        if project_id is not None:
            stmt = stmt.where(Task.project_id == project_id)
        tasks = list(db.scalars(stmt).all())

    today_local = datetime.now(UTC).astimezone(tz).date()
    # Filter to tasks overlapping window (due_date or start_date or created_at inside window)
    scoped_tasks = [
        t for t in tasks
        if (s_day <= t.due_date <= e_day) or (s_day <= t.start_date <= e_day)
    ]
    if not scoped_tasks:
        scoped_tasks = tasks

    completed = [t for t in scoped_tasks if t.status == TaskStatus.COMPLETED]
    pending = [t for t in scoped_tasks if t.status in (TaskStatus.TO_DO, TaskStatus.BLOCKED, TaskStatus.REJECTED)]
    in_progress = [t for t in scoped_tasks if t.status == TaskStatus.IN_PROGRESS]
    awaiting_review = [t for t in scoped_tasks if t.status in (TaskStatus.SUBMITTED, TaskStatus.UNDER_REVIEW)]
    overdue = [t for t in scoped_tasks if t.status != TaskStatus.COMPLETED and t.due_date < today_local]

    completion_durations_h: list[float] = []
    on_time_count = 0
    for t in completed:
        if t.reviewed_at is not None and t.created_at is not None:
            dur_h = max(0.0, (ensure_utc(t.reviewed_at) - ensure_utc(t.created_at)).total_seconds() / 3600.0)  # type: ignore[operator]
            completion_durations_h.append(dur_h)
            if ensure_utc(t.reviewed_at).astimezone(tz).date() <= t.due_date:  # type: ignore[union-attr]
                on_time_count += 1
        elif t.actual_seconds > 0:
            completion_durations_h.append(t.actual_seconds / 3600.0)
            on_time_count += 1

    est_total = round(sum(t.estimated_hours for t in scoped_tasks), 2)
    act_total = round(sum(t.actual_seconds for t in scoped_tasks) / 3600.0, 2)

    # Employee-wise task report
    by_emp: dict[uuid.UUID, list[Task]] = defaultdict(list)
    by_dept: dict[uuid.UUID | None, list[Task]] = defaultdict(list)
    for t in scoped_tasks:
        if t.assigned_employee_id:
            by_emp[t.assigned_employee_id].append(t)
        d_id = t.department_id or (emp_map[t.assigned_employee_id].department_id if t.assigned_employee_id in emp_map else None)
        by_dept[d_id].append(t)

    employee_tasks = []
    for emp in employees:
        et = by_emp.get(emp.id, [])
        comp = sum(1 for t in et if t.status == TaskStatus.COMPLETED)
        ovd = sum(1 for t in et if t.status != TaskStatus.COMPLETED and t.due_date < today_local)
        employee_tasks.append(
            {
                "employee_id": str(emp.id),
                "employee_code": emp.employee_code,
                "employee_name": f"{emp.first_name} {emp.last_name}".strip(),
                "department_name": emp.department.name if emp.department else "Unassigned",
                "total_assigned": len(et),
                "completed": comp,
                "in_progress": sum(1 for t in et if t.status == TaskStatus.IN_PROGRESS),
                "awaiting_review": sum(1 for t in et if t.status in (TaskStatus.SUBMITTED, TaskStatus.UNDER_REVIEW)),
                "pending": sum(1 for t in et if t.status in (TaskStatus.TO_DO, TaskStatus.BLOCKED, TaskStatus.REJECTED)),
                "overdue": ovd,
                "estimated_hours": round(sum(t.estimated_hours for t in et), 2),
                "actual_hours": round(sum(t.actual_seconds for t in et) / 3600.0, 2),
                "completion_rate": round((comp / len(et)) * 100.0, 1) if et else None,
            }
        )

    dept_names = {d.id: d.name for d in db.scalars(select(Department)).all()}
    department_tasks = []
    for d_id, dt_list in by_dept.items():
        comp = sum(1 for t in dt_list if t.status == TaskStatus.COMPLETED)
        ovd = sum(1 for t in dt_list if t.status != TaskStatus.COMPLETED and t.due_date < today_local)
        department_tasks.append(
            {
                "department_id": str(d_id) if d_id else None,
                "department_name": dept_names.get(d_id, "Unassigned") if d_id else "Unassigned",
                "total_assigned": len(dt_list),
                "completed": comp,
                "overdue": ovd,
                "estimated_hours": round(sum(t.estimated_hours for t in dt_list), 2),
                "actual_hours": round(sum(t.actual_seconds for t in dt_list) / 3600.0, 2),
                "completion_rate": round((comp / len(dt_list)) * 100.0, 1) if dt_list else None,
            }
        )

    deadline_compliance = [
        {
            "task_id": str(t.id),
            "task_code": t.task_code,
            "title": t.title,
            "project_name": t.project.name if t.project else "—",
            "assignee": (
                f"{emp_map[t.assigned_employee_id].first_name} {emp_map[t.assigned_employee_id].last_name}".strip()
                if t.assigned_employee_id in emp_map
                else "Unassigned"
            ),
            "status": t.status.value,
            "due_date": t.due_date.isoformat(),
            "estimated_hours": round(t.estimated_hours, 2),
            "actual_hours": round(t.actual_seconds / 3600.0, 2),
            "compliance_state": (
                "on_time"
                if t.status == TaskStatus.COMPLETED
                and (t.reviewed_at is None or ensure_utc(t.reviewed_at).astimezone(tz).date() <= t.due_date)  # type: ignore[union-attr]
                else "late_completion"
                if t.status == TaskStatus.COMPLETED
                else "overdue"
                if t.due_date < today_local
                else "on_track"
            ),
        }
        for t in sorted(scoped_tasks, key=lambda x: x.due_date)
    ]

    total = len(employee_tasks)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    return TaskPerformanceReportResponse(
        start_date=s_day,
        end_date=e_day,
        timezone=timezone_name,
        summary={
            "total_assigned_tasks": len(scoped_tasks),
            "completed_tasks": len(completed),
            "pending_tasks": len(pending),
            "in_progress_tasks": len(in_progress),
            "overdue_tasks": len(overdue),
            "awaiting_review_tasks": len(awaiting_review),
            "avg_completion_hours": round(sum(completion_durations_h) / len(completion_durations_h), 2) if completion_durations_h else 0.0,
            "on_time_completion_rate": round((on_time_count / len(completed)) * 100.0, 1) if completed else None,
            "estimated_hours": est_total,
            "actual_hours": act_total,
            "note": "Task count is tracked separately from application productivity; it is not equated to activity.",
        },
        employee_tasks=employee_tasks[offset : offset + page_size],
        department_tasks=department_tasks,
        deadline_compliance=deadline_compliance[:100],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def build_projects_performance_report(
    db: Session,
    scope: AccessScope,
    *,
    date_range: AnalyticsDatePreset = "30d",
    start_date: date | None = None,
    end_date: date | None = None,
    department_id: uuid.UUID | None = None,
    project_id: uuid.UUID | None = None,
    timezone_name: str = "UTC",
    page: int = 1,
    page_size: int = 20,
) -> ProjectPerformanceReportResponse:
    assert_org_or_manager_access(scope)
    tz = safe_zone(timezone_name)
    _, _, s_day, e_day, _, _ = resolve_analytics_date_bounds(
        date_range, start_date, end_date, timezone_name=timezone_name
    )

    stmt = select(Project).options(
        selectinload(Project.department),
        selectinload(Project.tasks),
        selectinload(Project.members),
    )
    if not scope.is_org_wide:
        if scope.allowed_department_ids:
            stmt = stmt.where(Project.department_id.in_(scope.allowed_department_ids))
        else:
            stmt = stmt.where(False)  # type: ignore[arg-type]
    if department_id is not None:
        assert_department_access(scope, department_id)
        stmt = stmt.where(Project.department_id == department_id)
    if project_id is not None:
        stmt = stmt.where(Project.id == project_id)

    projects = list(db.scalars(stmt.order_by(Project.name.asc())).all())
    today_local = datetime.now(UTC).astimezone(tz).date()

    proj_rows = []
    for p in projects:
        active_tasks = [t for t in p.tasks if not t.is_archived]
        comp = sum(1 for t in active_tasks if t.status == TaskStatus.COMPLETED)
        ovd = sum(1 for t in active_tasks if t.status != TaskStatus.COMPLETED and t.due_date < today_local)
        est_h = round(sum(t.estimated_hours for t in active_tasks), 2)
        act_h = round(sum(t.actual_seconds for t in active_tasks) / 3600.0, 2)
        comp_pct = round((comp / len(active_tasks)) * 100.0, 1) if active_tasks else 0.0
        proj_rows.append(
            {
                "project_id": str(p.id),
                "project_code": p.code,
                "project_name": p.name,
                "department_name": p.department.name if p.department else "Organization",
                "status": p.status.value,
                "members_count": len(p.members),
                "total_tasks": len(active_tasks),
                "completed_tasks": comp,
                "overdue_tasks": ovd,
                "completion_percentage": comp_pct,
                "estimated_hours": est_h,
                "actual_hours": act_h,
                "variance_hours": round(act_h - est_h, 2),
            }
        )

    total = len(proj_rows)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    avg_comp = round(sum(r["completion_percentage"] for r in proj_rows) / total, 1) if total > 0 else 0.0
    return ProjectPerformanceReportResponse(
        start_date=s_day,
        end_date=e_day,
        timezone=timezone_name,
        summary={
            "total_projects": total,
            "avg_completion_percentage": avg_comp,
            "total_estimated_hours": round(sum(r["estimated_hours"] for r in proj_rows), 2),
            "total_actual_hours": round(sum(r["actual_hours"] for r in proj_rows), 2),
        },
        projects=proj_rows[offset : offset + page_size],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )
