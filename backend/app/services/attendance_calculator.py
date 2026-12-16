from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.attendance import (
    Attendance,
    AttendanceStatus,
    Holiday,
    LeaveApprovalStatus,
    LeaveRequest,
)
from app.models.employee import Employee
from app.models.phase11_attendance_leave import (
    AttendancePolicy,
    WeeklyOffConfiguration,
)
from app.models.schedule import (
    EmployeeScheduleAssignment,
    EmployeeShiftAssignment,
    Shift,
    WorkSchedule,
)
from app.models.task_management import NotificationCategory
from app.models.user import User
from app.models.work_session import WorkSession
from app.services.task_service import create_notification_once

WEEKDAY_CODES = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _safe_zone(tz_name: str | None) -> ZoneInfo:
    if not tz_name:
        return ZoneInfo("UTC")
    try:
        return ZoneInfo(tz_name)
    except ZoneInfoNotFoundError:
        return ZoneInfo("UTC")


@dataclass
class EffectiveTimingRule:
    schedule_name: str | None
    shift_name: str | None
    shift_id: object | None
    working_days: set[str]
    weekly_off_days: set[str]
    start_time: time
    end_time: time
    is_overnight: bool
    is_flexible: bool
    daily_working_hours: float
    break_duration_minutes: int
    grace_period_minutes: int
    timezone: str


@dataclass
class EffectivePolicyRule:
    standard_daily_hours: float
    login_grace_minutes: int
    late_threshold_minutes: int
    half_day_threshold_hours: float
    early_logout_threshold_minutes: int
    overtime_enabled: bool
    overtime_threshold_hours: float
    min_working_hours_for_present: float
    weekly_off_days: set[str]
    holiday_handling: str
    calculation_method: str
    missing_logout_handling: str
    late_login_alert_enabled: bool


def resolve_effective_policy(
    db: Session,
    employee: Employee,
    shift_id=None,
) -> EffectivePolicyRule:
    """Resolve active AttendancePolicy with precedence: shift > department > organization > default."""
    policies = db.scalars(
        select(AttendancePolicy)
        .where(AttendancePolicy.is_active.is_(True))
        .order_by(AttendancePolicy.updated_at.desc())
    ).all()

    chosen: AttendancePolicy | None = None
    if shift_id is not None:
        chosen = next((p for p in policies if p.shift_id == shift_id), None)
    if chosen is None:
        chosen = next(
            (
                p
                for p in policies
                if p.department_id == employee.department_id and p.shift_id is None
            ),
            None,
        )
    if chosen is None:
        chosen = next(
            (p for p in policies if p.department_id is None and p.shift_id is None),
            None,
        )

    if chosen is None:
        return EffectivePolicyRule(
            standard_daily_hours=8.0,
            login_grace_minutes=10,
            late_threshold_minutes=10,
            half_day_threshold_hours=4.8,
            early_logout_threshold_minutes=15,
            overtime_enabled=True,
            overtime_threshold_hours=8.5,
            min_working_hours_for_present=6.0,
            weekly_off_days={"sat", "sun"},
            holiday_handling="exclude_from_working",
            calculation_method="tracked_session_time",
            missing_logout_handling="pending_verification",
            late_login_alert_enabled=True,
        )

    return EffectivePolicyRule(
        standard_daily_hours=chosen.standard_daily_hours,
        login_grace_minutes=chosen.login_grace_minutes,
        late_threshold_minutes=chosen.late_threshold_minutes,
        half_day_threshold_hours=chosen.half_day_threshold_hours,
        early_logout_threshold_minutes=chosen.early_logout_threshold_minutes,
        overtime_enabled=chosen.overtime_enabled,
        overtime_threshold_hours=chosen.overtime_threshold_hours,
        min_working_hours_for_present=chosen.min_working_hours_for_present,
        weekly_off_days={d.lower() for d in (chosen.weekly_off_days or ["sat", "sun"])},
        holiday_handling=chosen.holiday_handling,
        calculation_method=chosen.calculation_method,
        missing_logout_handling=chosen.missing_logout_handling,
        late_login_alert_enabled=chosen.late_login_alert_enabled,
    )


def is_weekly_off_day(
    db: Session,
    employee: Employee,
    target_date: date,
    rule: EffectiveTimingRule,
) -> bool:
    """Check employee, department, org WeeklyOffConfiguration, then shift/schedule working days."""
    weekday_code = WEEKDAY_CODES[target_date.weekday()]
    configs = db.scalars(
        select(WeeklyOffConfiguration)
        .where(
            WeeklyOffConfiguration.is_active.is_(True),
            WeeklyOffConfiguration.effective_from <= target_date,
        )
        .order_by(WeeklyOffConfiguration.effective_from.desc())
    ).all()

    cfg = next((c for c in configs if c.employee_id == employee.id), None)
    if cfg is None:
        cfg = next(
            (
                c
                for c in configs
                if c.department_id == employee.department_id and c.employee_id is None
            ),
            None,
        )
    if cfg is None:
        cfg = next(
            (c for c in configs if c.department_id is None and c.employee_id is None),
            None,
        )

    if cfg is not None:
        off_days = {d.lower() for d in (cfg.weekly_off_days or [])}
        if weekday_code in off_days:
            return True
        if cfg.alternate_saturdays and weekday_code == "sat":
            week_of_month = (target_date.day - 1) // 7 + 1
            if week_of_month in (2, 4):
                return True
        return False

    if rule.weekly_off_days:
        return weekday_code in rule.weekly_off_days
    return weekday_code not in rule.working_days


def resolve_effective_rule(
    db: Session,
    employee: Employee,
    target_date: date,
) -> EffectiveTimingRule:
    """Resolve active Shift + WorkSchedule + AttendancePolicy rule for an employee on a date."""
    default_tz = (
        employee.work_configuration.timezone
        if employee.work_configuration is not None
        else "UTC"
    )
    default_hours = (
        employee.work_configuration.daily_working_hours
        if employee.work_configuration is not None
        else 8.0
    )

    sched_assign = db.scalar(
        select(EmployeeScheduleAssignment)
        .join(WorkSchedule)
        .where(
            EmployeeScheduleAssignment.employee_id == employee.id,
            EmployeeScheduleAssignment.is_active.is_(True),
            EmployeeScheduleAssignment.effective_from <= target_date,
            or_(
                EmployeeScheduleAssignment.effective_to.is_(None),
                EmployeeScheduleAssignment.effective_to >= target_date,
            ),
            WorkSchedule.is_active.is_(True),
        )
        .options(selectinload(EmployeeScheduleAssignment.work_schedule))
        .order_by(EmployeeScheduleAssignment.effective_from.desc())
    )

    schedule: WorkSchedule | None = (
        sched_assign.work_schedule if sched_assign is not None else None
    )

    if schedule is None:
        schedule = db.scalar(
            select(WorkSchedule)
            .where(
                WorkSchedule.department_id == employee.department_id,
                WorkSchedule.is_active.is_(True),
                WorkSchedule.effective_from <= target_date,
            )
            .order_by(WorkSchedule.effective_from.desc())
        )

    shift_assign = db.scalar(
        select(EmployeeShiftAssignment)
        .where(
            EmployeeShiftAssignment.employee_id == employee.id,
            EmployeeShiftAssignment.is_active.is_(True),
            EmployeeShiftAssignment.effective_from <= target_date,
            or_(
                EmployeeShiftAssignment.effective_to.is_(None),
                EmployeeShiftAssignment.effective_to >= target_date,
            ),
        )
        .options(selectinload(EmployeeShiftAssignment.shift))
        .order_by(EmployeeShiftAssignment.effective_from.desc())
    )
    shift: Shift | None = (
        shift_assign.shift
        if shift_assign is not None
        and shift_assign.shift is not None
        and shift_assign.shift.is_active
        else None
    )

    if shift is None:
        shift = db.scalar(
            select(Shift)
            .where(
                Shift.department_id == employee.department_id,
                Shift.is_active.is_(True),
            )
            .order_by(Shift.created_at.desc())
        )

    policy = resolve_effective_policy(db, employee, shift_id=shift.id if shift else None)

    working_days = (
        {d.lower() for d in schedule.working_days}
        if schedule is not None and schedule.working_days
        else (set(WEEKDAY_CODES) - policy.weekly_off_days)
    )
    daily_hours = (
        schedule.daily_working_hours
        if schedule is not None
        else (default_hours or policy.standard_daily_hours)
    )

    if shift is not None:
        shift_off = (
            {d.lower() for d in shift.weekly_off_days}
            if shift.weekly_off_days
            else (set(WEEKDAY_CODES) - working_days)
        )
        is_overnight = shift.is_overnight or (
            not shift.is_flexible and shift.end_time <= shift.start_time
        )
        return EffectiveTimingRule(
            schedule_name=schedule.name if schedule else None,
            shift_name=shift.name,
            shift_id=shift.id,
            working_days=set(WEEKDAY_CODES) - shift_off,
            weekly_off_days=shift_off,
            start_time=shift.start_time,
            end_time=shift.end_time,
            is_overnight=is_overnight,
            is_flexible=shift.is_flexible or shift.shift_type.value == "flexible",
            daily_working_hours=daily_hours,
            break_duration_minutes=shift.break_duration_minutes,
            grace_period_minutes=shift.grace_period_minutes,
            timezone=shift.timezone or (schedule.timezone if schedule else default_tz),
        )

    if schedule is not None:
        is_overnight = schedule.end_time <= schedule.start_time
        return EffectiveTimingRule(
            schedule_name=schedule.name,
            shift_name=None,
            shift_id=None,
            working_days=working_days,
            weekly_off_days=set(WEEKDAY_CODES) - working_days,
            start_time=schedule.start_time,
            end_time=schedule.end_time,
            is_overnight=is_overnight,
            is_flexible=False,
            daily_working_hours=schedule.daily_working_hours,
            break_duration_minutes=schedule.break_duration_minutes,
            grace_period_minutes=schedule.grace_period_minutes,
            timezone=schedule.timezone,
        )

    return EffectiveTimingRule(
        schedule_name="Default Schedule",
        shift_name="General Shift",
        shift_id=None,
        working_days=working_days,
        weekly_off_days=policy.weekly_off_days,
        start_time=time(9, 0),
        end_time=time(18, 0),
        is_overnight=False,
        is_flexible=False,
        daily_working_hours=default_hours,
        break_duration_minutes=45,
        grace_period_minutes=policy.login_grace_minutes,
        timezone=default_tz,
    )


def find_applicable_holiday(
    db: Session, employee: Employee, target_date: date
) -> Holiday | None:
    holidays = db.scalars(
        select(Holiday).where(Holiday.holiday_date == target_date)
    ).all()
    emp_id_str = str(employee.id)
    for hol in holidays:
        if hol.applicable_employee_ids and emp_id_str in hol.applicable_employee_ids:
            return hol
        if hol.department_id is not None and hol.department_id == employee.department_id:
            return hol
        if hol.department_id is None and not hol.applicable_employee_ids:
            return hol
    return None


def find_approved_leave(
    db: Session, employee_id, target_date: date
) -> LeaveRequest | None:
    return db.scalar(
        select(LeaveRequest).where(
            LeaveRequest.employee_id == employee_id,
            LeaveRequest.approval_status == LeaveApprovalStatus.APPROVED,
            LeaveRequest.start_date <= target_date,
            LeaveRequest.end_date >= target_date,
        )
    )


def _merge_session_intervals(intervals: list[tuple[datetime, datetime]]) -> int:
    if not intervals:
        return 0
    ordered = sorted(intervals, key=lambda x: x[0])
    merged: list[tuple[datetime, datetime]] = [ordered[0]]
    for s, e in ordered[1:]:
        ps, pe = merged[-1]
        if s <= pe:
            if e > pe:
                merged[-1] = (ps, e)
        else:
            merged.append((s, e))
    return sum(max(0, int((e - s).total_seconds())) for s, e in merged)


def _resolve_emp_user_id(db: Session, employee: Employee):
    if employee.user_id is not None:
        return employee.user_id
    return db.scalar(
        select(User.id).where(func.lower(User.email) == employee.login_email.lower())
    )


def recalculate_attendance_for_employee_date(
    db: Session,
    employee: Employee,
    target_date: date,
    now_utc: datetime | None = None,
) -> Attendance | None:
    """
    Calculate and idempotently upsert Attendance for (employee, target_date).
    Respects approved regularizations (is_regularized=True), shifts, policies,
    timezones, overnight spans, weekly offs, holidays, and approved leaves.
    """
    current_utc = _ensure_utc(now_utc or datetime.now(UTC))
    existing = db.scalar(
        select(Attendance).where(
            Attendance.employee_id == employee.id,
            Attendance.attendance_date == target_date,
        )
    )
    if existing is not None and existing.is_regularized:
        return existing

    rule = resolve_effective_rule(db, employee, target_date)
    policy = resolve_effective_policy(db, employee, shift_id=rule.shift_id)
    tz = _safe_zone(rule.timezone)

    sched_start_local = datetime.combine(target_date, rule.start_time, tzinfo=tz)
    end_date = target_date + timedelta(days=1) if rule.is_overnight else target_date
    sched_end_local = datetime.combine(end_date, rule.end_time, tzinfo=tz)
    if sched_end_local <= sched_start_local:
        sched_end_local += timedelta(days=1)

    sched_start_utc = sched_start_local.astimezone(UTC)
    sched_end_utc = sched_end_local.astimezone(UTC)

    window_start_utc = sched_start_utc - timedelta(hours=4)
    window_end_utc = sched_end_utc + timedelta(hours=6)
    if rule.is_flexible:
        day_start_local = datetime.combine(target_date, time.min, tzinfo=tz)
        day_end_local = datetime.combine(target_date, time.max, tzinfo=tz)
        window_start_utc = day_start_local.astimezone(UTC)
        window_end_utc = day_end_local.astimezone(UTC)

    session_filters = [WorkSession.employee_id == employee.id]
    if employee.user_id is not None:
        session_filters.append(WorkSession.user_id == employee.user_id)

    raw_sessions = db.scalars(
        select(WorkSession)
        .where(
            or_(*session_filters),
            WorkSession.started_at >= window_start_utc,
            WorkSession.started_at <= window_end_utc,
        )
        .order_by(WorkSession.started_at.asc())
    ).all()

    valid_sessions: list[WorkSession] = []
    for ws in raw_sessions:
        started = _ensure_utc(ws.started_at)
        if ws.ended_at is not None and _ensure_utc(ws.ended_at) < started:
            continue
        valid_sessions.append(ws)

    holiday = find_applicable_holiday(db, employee, target_date)
    approved_leave = find_approved_leave(db, employee.id, target_date)
    weekly_off = is_weekly_off_day(db, employee, target_date, rule)

    if not valid_sessions:
        if holiday is not None:
            status_val = AttendanceStatus.HOLIDAY
            notes = f"Holiday: {holiday.name}"
        elif approved_leave is not None:
            if approved_leave.is_half_day:
                status_val = AttendanceStatus.HALF_DAY
                notes = f"Approved half-day {approved_leave.leave_type.value} leave"
            else:
                status_val = AttendanceStatus.ON_LEAVE
                notes = f"Approved {approved_leave.leave_type.value} leave"
        elif weekly_off:
            if existing is not None and existing.status == AttendanceStatus.ABSENT:
                db.delete(existing)
                db.flush()
            status_val = AttendanceStatus.WEEKLY_OFF
            notes = "Scheduled weekly off"
        else:
            if current_utc < sched_end_utc:
                if existing is not None and existing.status == AttendanceStatus.ABSENT:
                    db.delete(existing)
                    db.flush()
                    return None
                return existing
            status_val = AttendanceStatus.ABSENT
            notes = "No valid work session recorded during scheduled shift."

        record = existing or Attendance(
            employee_id=employee.id,
            attendance_date=target_date,
        )
        record.check_in_at = None
        record.check_out_at = None
        record.total_working_minutes = 0
        record.active_minutes = 0
        record.idle_minutes = 0
        record.break_duration_minutes = 0
        record.late_duration_minutes = 0
        record.early_departure_minutes = 0
        record.status = status_val
        record.schedule_name = rule.schedule_name
        record.shift_name = rule.shift_name
        record.is_overnight = rule.is_overnight
        record.is_verified = True
        record.notes = notes
        db.add(record)
        db.flush()
        return record

    first_start_utc = _ensure_utc(valid_sessions[0].started_at)
    ended_times = [
        _ensure_utc(ws.ended_at) for ws in valid_sessions if ws.ended_at is not None
    ]
    has_missing_logout = any(ws.ended_at is None for ws in valid_sessions) and (
        current_utc >= sched_end_utc
    )
    last_end_utc = max(ended_times) if ended_times else None

    if has_missing_logout and policy.missing_logout_handling == "cap_at_shift_end":
        last_end_utc = sched_end_utc

    session_intervals: list[tuple[datetime, datetime]] = []
    total_active_seconds = 0
    total_idle_seconds = 0
    total_break_seconds = 0

    for ws in valid_sessions:
        s_utc = _ensure_utc(ws.started_at)
        e_utc = (
            _ensure_utc(ws.ended_at)
            if ws.ended_at is not None
            else (
                sched_end_utc
                if has_missing_logout and policy.missing_logout_handling == "cap_at_shift_end"
                else current_utc
            )
        )
        if e_utc > s_utc:
            session_intervals.append((s_utc, e_utc))
        total_break_seconds += max(0, ws.break_seconds)
        total_active_seconds += max(0, ws.active_seconds)
        total_idle_seconds += max(0, ws.idle_seconds)

    merged_span_seconds = _merge_session_intervals(session_intervals)
    non_break_span = max(0, merged_span_seconds - total_break_seconds)

    if total_active_seconds > 0 and policy.calculation_method == "active_time":
        total_work_seconds = min(total_active_seconds, non_break_span)
    elif total_active_seconds > 0 and all(ws.active_seconds > 0 for ws in valid_sessions):
        raw_sum = sum(int((e - s).total_seconds()) for s, e in session_intervals)
        if len(session_intervals) > 1 and merged_span_seconds < raw_sum:
            total_work_seconds = min(total_active_seconds, non_break_span)
        else:
            total_work_seconds = total_active_seconds
    else:
        total_work_seconds = non_break_span

    total_working_minutes = total_work_seconds // 60
    active_minutes = (
        min(total_active_seconds // 60, total_working_minutes)
        if total_active_seconds > 0
        else total_working_minutes
    )
    idle_minutes = total_idle_seconds // 60
    break_duration_minutes = total_break_seconds // 60

    late_duration_minutes = 0
    if not rule.is_flexible:
        grace_mins = max(rule.grace_period_minutes, policy.login_grace_minutes)
        grace_deadline_utc = sched_start_utc + timedelta(minutes=grace_mins)
        if first_start_utc > grace_deadline_utc:
            late_duration_minutes = max(
                1, int((first_start_utc - sched_start_utc).total_seconds() // 60)
            )

    early_departure_minutes = 0
    if not rule.is_flexible and last_end_utc is not None:
        early_limit_utc = sched_end_utc - timedelta(
            minutes=policy.early_logout_threshold_minutes
        )
        if last_end_utc < early_limit_utc:
            early_departure_minutes = max(
                1, int((sched_end_utc - last_end_utc).total_seconds() // 60)
            )

    expected_minutes = max(60, int(rule.daily_working_hours * 60))
    half_day_threshold = (
        int(expected_minutes * 0.6)
        if policy.half_day_threshold_hours == 4.8
        else int(policy.half_day_threshold_hours * 60)
    )

    has_completed_or_day_ended = (
        last_end_utc is not None and all(ws.ended_at is not None for ws in valid_sessions)
    ) or (current_utc >= sched_end_utc)

    is_verified = True
    if has_missing_logout and policy.missing_logout_handling == "pending_verification":
        status_val = AttendanceStatus.PENDING_VERIFICATION
        is_verified = False
    elif has_completed_or_day_ended and total_working_minutes < half_day_threshold:
        status_val = AttendanceStatus.HALF_DAY
    elif late_duration_minutes > 0:
        status_val = AttendanceStatus.LATE
    else:
        status_val = AttendanceStatus.PRESENT

    record = existing or Attendance(
        employee_id=employee.id,
        attendance_date=target_date,
    )
    record.check_in_at = first_start_utc
    record.check_out_at = last_end_utc
    record.total_working_minutes = total_working_minutes
    record.active_minutes = active_minutes
    record.idle_minutes = idle_minutes
    record.break_duration_minutes = break_duration_minutes
    record.late_duration_minutes = late_duration_minutes
    record.early_departure_minutes = early_departure_minutes
    record.status = status_val
    record.schedule_name = rule.schedule_name
    record.shift_name = rule.shift_name
    record.is_overnight = rule.is_overnight
    record.is_verified = is_verified
    record.notes = (
        "Missing logout flagged for verification."
        if not is_verified
        else "Flexible shift calculated."
        if rule.is_flexible
        else "Overnight shift calculated across midnight."
        if rule.is_overnight
        else None
    )
    db.add(record)
    db.flush()

    emp_uid = _resolve_emp_user_id(db, employee)
    from app.models.phase12_notifications_alerts import AlertEventCategory
    from app.services.phase12_service import trigger_operational_alert

    if late_duration_minutes > 0 and policy.late_login_alert_enabled:
        create_notification_once(
            db,
            recipient_user_id=emp_uid,
            employee_id=employee.id,
            category=NotificationCategory.LATE_LOGIN_ALERT,
            title="Late Login Recorded",
            message=f"Check-in on {target_date.isoformat()} was {late_duration_minutes}m after scheduled start.",
            dedup_key=f"late:{employee.id}:{target_date.isoformat()}",
        )
        trigger_operational_alert(
            db,
            event_category=AlertEventCategory.LATE_LOGIN,
            title=f"Late Login ({employee.first_name} {employee.last_name})",
            description=f"{employee.first_name} {employee.last_name} ({employee.employee_code}) checked in {late_duration_minutes}m late on {target_date.isoformat()}.",
            employee=employee,
            related_entity_type="attendance",
            related_entity_id=str(record.id),
            dedup_key=f"late_alert:{employee.id}:{target_date.isoformat()}",
            commit=False,
        )

    if early_departure_minutes > 0:
        create_notification_once(
            db,
            recipient_user_id=emp_uid,
            employee_id=employee.id,
            category=NotificationCategory.ATTENDANCE_EARLY_LOGOUT,
            title="Early Logout Recorded",
            message=f"Logout on {target_date.isoformat()} was {early_departure_minutes}m before shift end.",
            dedup_key=f"early_logout:{employee.id}:{target_date.isoformat()}",
        )

    if status_val == AttendanceStatus.PENDING_VERIFICATION:
        trigger_operational_alert(
            db,
            event_category=AlertEventCategory.MISSED_LOGOUT,
            title=f"Missed Logout Flagged ({employee.first_name} {employee.last_name})",
            description=f"Attendance on {target_date.isoformat()} requires verification due to a missing logout.",
            employee=employee,
            related_entity_type="attendance",
            related_entity_id=str(record.id),
            dedup_key=f"missed_logout_att:{employee.id}:{target_date.isoformat()}",
            commit=False,
        )
    elif status_val == AttendanceStatus.HALF_DAY:
        create_notification_once(
            db,
            recipient_user_id=emp_uid,
            employee_id=employee.id,
            category=NotificationCategory.ATTENDANCE_HALF_DAY,
            title="Half-Day Attendance Recorded",
            message=f"Attendance on {target_date.isoformat()} was classified as Half Day ({total_working_minutes}m tracked).",
            dedup_key=f"half_day:{employee.id}:{target_date.isoformat()}",
        )
    elif status_val == AttendanceStatus.ABSENT:
        trigger_operational_alert(
            db,
            event_category=AlertEventCategory.ATTENDANCE_ABSENT,
            title=f"Absent Employee ({employee.first_name} {employee.last_name})",
            description=f"No qualifying attendance recorded for {employee.first_name} {employee.last_name} on {target_date.isoformat()}.",
            employee=employee,
            related_entity_type="attendance",
            related_entity_id=str(record.id),
            dedup_key=f"absent:{employee.id}:{target_date.isoformat()}",
            commit=False,
        )
    elif status_val == AttendanceStatus.ON_LEAVE:
        create_notification_once(
            db,
            recipient_user_id=emp_uid,
            employee_id=employee.id,
            category=NotificationCategory.MARKED_ON_LEAVE,
            title="Marked On Leave",
            message=f"Attendance on {target_date.isoformat()} is marked On Leave per approved leave record.",
            dedup_key=f"on_leave:{employee.id}:{target_date.isoformat()}",
        )

    return record
