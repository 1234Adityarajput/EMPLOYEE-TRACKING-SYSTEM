from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.attendance import (
    Attendance,
    AttendanceStatus,
    Holiday,
    LeaveApprovalStatus,
    LeaveRequest,
)
from app.models.employee import Employee
from app.models.schedule import (
    EmployeeScheduleAssignment,
    EmployeeShiftAssignment,
    WorkSchedule,
)
from app.models.work_session import WorkSession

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
    working_days: set[str]
    start_time: time
    end_time: time
    is_overnight: bool
    daily_working_hours: float
    break_duration_minutes: int
    grace_period_minutes: int
    timezone: str


def resolve_effective_rule(
    db: Session,
    employee: Employee,
    target_date: date,
) -> EffectiveTimingRule:
    """Resolve active Shift + WorkSchedule rule for an employee on a specific date."""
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

    # 1. Check employee-specific WorkSchedule assignment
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

    # 2. Fallback to department-level WorkSchedule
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

    # 3. Check employee-specific Shift assignment (overrides start/end/overnight/grace)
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
    shift = (
        shift_assign.shift
        if shift_assign is not None
        and shift_assign.shift is not None
        and shift_assign.shift.is_active
        else None
    )

    working_days = (
        {d.lower() for d in schedule.working_days}
        if schedule is not None and schedule.working_days
        else {"mon", "tue", "wed", "thu", "fri"}
    )
    daily_hours = schedule.daily_working_hours if schedule is not None else default_hours

    if shift is not None:
        is_overnight = shift.is_overnight or (shift.end_time <= shift.start_time)
        return EffectiveTimingRule(
            schedule_name=schedule.name if schedule else None,
            shift_name=shift.name,
            working_days=working_days,
            start_time=shift.start_time,
            end_time=shift.end_time,
            is_overnight=is_overnight,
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
            working_days=working_days,
            start_time=schedule.start_time,
            end_time=schedule.end_time,
            is_overnight=is_overnight,
            daily_working_hours=schedule.daily_working_hours,
            break_duration_minutes=schedule.break_duration_minutes,
            grace_period_minutes=schedule.grace_period_minutes,
            timezone=schedule.timezone,
        )

    return EffectiveTimingRule(
        schedule_name="Default Schedule",
        shift_name="General Shift",
        working_days=working_days,
        start_time=time(9, 0),
        end_time=time(18, 0),
        is_overnight=False,
        daily_working_hours=default_hours,
        break_duration_minutes=45,
        grace_period_minutes=10,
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


def recalculate_attendance_for_employee_date(
    db: Session,
    employee: Employee,
    target_date: date,
    now_utc: datetime | None = None,
) -> Attendance | None:
    """
    Calculate and idempotently upsert Attendance for (employee, target_date).
    Returns None if the scheduled workday has not ended yet and no session/leave/holiday exists,
    or if target_date is a non-working day with no sessions/holidays/leaves.
    """
    current_utc = _ensure_utc(now_utc or datetime.now(UTC))
    rule = resolve_effective_rule(db, employee, target_date)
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

    # Match work sessions linked directly to employee_id OR via employee.user_id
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

    existing = db.scalar(
        select(Attendance).where(
            Attendance.employee_id == employee.id,
            Attendance.attendance_date == target_date,
        )
    )

    if not valid_sessions:
        if holiday is not None:
            status_val = AttendanceStatus.HOLIDAY
            notes = f"Holiday: {holiday.name}"
        elif approved_leave is not None:
            status_val = AttendanceStatus.ON_LEAVE
            notes = f"Approved {approved_leave.leave_type.value} leave"
        else:
            weekday_code = WEEKDAY_CODES[target_date.weekday()]
            if weekday_code not in rule.working_days:
                if existing is not None and existing.status == AttendanceStatus.ABSENT:
                    db.delete(existing)
                    db.flush()
                return existing
            # Rule: Do not count an employee as absent before their scheduled workday has ended.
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
        record.break_duration_minutes = 0
        record.late_duration_minutes = 0
        record.status = status_val
        record.schedule_name = rule.schedule_name
        record.shift_name = rule.shift_name
        record.is_overnight = rule.is_overnight
        record.notes = notes
        db.add(record)
        db.flush()
        return record

    # Valid work sessions exist -> compute check-in, check-out, work & break durations
    first_start_utc = _ensure_utc(valid_sessions[0].started_at)
    ended_times = [
        _ensure_utc(ws.ended_at) for ws in valid_sessions if ws.ended_at is not None
    ]
    last_end_utc = max(ended_times) if ended_times else None

    total_work_seconds = 0
    total_break_seconds = 0
    for ws in valid_sessions:
        total_break_seconds += max(0, ws.break_seconds)
        if ws.active_seconds > 0:
            total_work_seconds += ws.active_seconds
        elif ws.ended_at is not None:
            span = int(
                (_ensure_utc(ws.ended_at) - _ensure_utc(ws.started_at)).total_seconds()
            )
            total_work_seconds += max(0, span - max(0, ws.break_seconds))
        else:
            elapsed = int((current_utc - _ensure_utc(ws.started_at)).total_seconds())
            total_work_seconds += max(0, elapsed - max(0, ws.break_seconds))

    total_working_minutes = total_work_seconds // 60
    break_duration_minutes = total_break_seconds // 60

    grace_deadline_utc = sched_start_utc + timedelta(minutes=rule.grace_period_minutes)
    late_duration_minutes = 0
    if first_start_utc > grace_deadline_utc:
        late_duration_minutes = max(
            1, int((first_start_utc - sched_start_utc).total_seconds() // 60)
        )

    expected_minutes = max(60, int(rule.daily_working_hours * 60))
    half_day_threshold = int(expected_minutes * 0.6)

    has_completed_or_day_ended = (
        last_end_utc is not None and all(ws.ended_at is not None for ws in valid_sessions)
    ) or (current_utc >= sched_end_utc)

    if has_completed_or_day_ended and total_working_minutes < half_day_threshold:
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
    record.break_duration_minutes = break_duration_minutes
    record.late_duration_minutes = late_duration_minutes
    record.status = status_val
    record.schedule_name = rule.schedule_name
    record.shift_name = rule.shift_name
    record.is_overnight = rule.is_overnight
    record.notes = (
        "Overnight shift calculated across midnight."
        if rule.is_overnight
        else None
    )
    db.add(record)
    db.flush()
    return record
