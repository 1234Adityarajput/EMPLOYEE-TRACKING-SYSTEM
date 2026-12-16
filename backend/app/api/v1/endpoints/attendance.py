import calendar as py_calendar
import csv
import io
import math
import uuid
from datetime import UTC, date, datetime, timedelta

from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy import asc, desc, func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user, require_roles
from app.core.exceptions import (
    AppException,
    DatabaseUnavailableError,
    NotFoundError,
)
from app.db.session import get_db
from app.models.attendance import (
    Attendance,
    AttendanceStatus,
    LeaveApprovalStatus,
    LeaveRequest,
)
from app.models.department import Department
from app.models.employee import Employee
from app.models.phase11_attendance_leave import (
    AttendanceCorrectionRequest,
    CorrectionStatus,
)
from app.models.user import User, UserRole
from app.schemas.attendance import (
    AttendanceCalendarDay,
    AttendanceDashboardSummary,
    AttendanceDistribution,
    AttendanceListResponse,
    AttendanceRecalculateRequest,
    AttendanceRecordRead,
    DailyAttendanceTrendPoint,
    EmployeeAttendanceCalendarResponse,
    EmployeeAttendanceHistoryResponse,
    EmployeeAttendanceHistorySummary,
)
from app.schemas.common import MessageResponse
from app.schemas.phase11_attendance_leave import (
    AttendanceAuditLogRead,
    AttendanceCorrectionCreate,
    AttendanceCorrectionDecision,
    AttendanceCorrectionRead,
    AttendanceDetailViewResponse,
    AttendanceDirectCorrectionRequest,
    AttendancePolicyCreate,
    AttendancePolicyRead,
    AttendancePolicyUpdate,
    WeeklyOffConfigCreate,
    WeeklyOffConfigRead,
)
from app.services.attendance_calculator import (
    find_applicable_holiday,
    find_approved_leave,
    recalculate_attendance_for_employee_date,
)
from app.services.phase11_service import (
    _safe_doc_path,
    apply_direct_attendance_correction,
    create_attendance_policy,
    create_weekly_off_config,
    decide_correction_request,
    delete_attendance_policy,
    delete_weekly_off_config,
    get_attendance_detail_view,
    list_attendance_audit_logs,
    list_attendance_policies,
    list_correction_requests,
    list_weekly_off_configs,
    submit_correction_request,
    update_attendance_policy,
    upload_correction_attachment,
)
from app.services.productivity_engine import (
    assert_employee_access,
    build_attendance_report,
    resolve_access_scope,
)

router = APIRouter(prefix="/attendance", tags=["Attendance"])


def _to_attendance_read(att: Attendance) -> AttendanceRecordRead:
    emp = att.employee
    dept = emp.department if emp else None
    return AttendanceRecordRead(
        id=att.id,
        employee_id=att.employee_id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip() if emp else "Unknown",
        employee_code=emp.employee_code if emp else "—",
        department_id=emp.department_id if emp else uuid.UUID(int=0),
        department_name=dept.name if dept else "Unassigned",
        attendance_date=att.attendance_date,
        check_in_at=att.check_in_at,
        check_out_at=att.check_out_at,
        total_working_minutes=att.total_working_minutes,
        active_minutes=getattr(att, "active_minutes", 0),
        idle_minutes=getattr(att, "idle_minutes", 0),
        break_duration_minutes=att.break_duration_minutes,
        late_duration_minutes=att.late_duration_minutes,
        early_departure_minutes=getattr(att, "early_departure_minutes", 0),
        status=att.status,
        schedule_name=att.schedule_name,
        shift_name=att.shift_name,
        is_overnight=att.is_overnight,
        is_verified=getattr(att, "is_verified", True),
        is_regularized=getattr(att, "is_regularized", False),
        notes=att.notes,
    )


def _resolve_date_range(
    preset: str,
    start_date: date | None,
    end_date: date | None,
) -> tuple[date, date]:
    today = datetime.now(UTC).date()
    if preset == "yesterday":
        y = today - timedelta(days=1)
        return y, y
    if preset == "this_week":
        start = today - timedelta(days=today.weekday())
        return start, today
    if preset == "this_month":
        start = today.replace(day=1)
        return start, today
    if preset == "custom" and start_date and end_date:
        return (start_date, end_date) if start_date <= end_date else (end_date, start_date)
    return today, today


def _apply_attendance_filters(
    stmt,
    search: str | None,
    department_id: uuid.UUID | None,
    status_filter: AttendanceStatus | None,
    start_date: date | None,
    end_date: date | None,
):
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Employee.first_name.ilike(pattern),
                Employee.last_name.ilike(pattern),
                (Employee.first_name + " " + Employee.last_name).ilike(pattern),
                Employee.employee_code.ilike(pattern),
            )
        )
    if department_id is not None:
        stmt = stmt.where(Employee.department_id == department_id)
    if status_filter is not None:
        stmt = stmt.where(Attendance.status == status_filter)
    if start_date is not None:
        stmt = stmt.where(Attendance.attendance_date >= start_date)
    if end_date is not None:
        stmt = stmt.where(Attendance.attendance_date <= end_date)
    return stmt


@router.get(
    "/summary",
    response_model=AttendanceDashboardSummary,
    summary="Attendance Dashboard KPIs, Distribution, and Daily Trend",
)
def get_attendance_summary(
    preset: str = Query(
        default="today",
        pattern="^(today|yesterday|this_week|this_month|custom)$",
    ),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    trend_range: str = Query(default="7d", pattern="^(7d|30d|90d)$"),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AttendanceDashboardSummary:
    range_start, range_end = _resolve_date_range(preset, start_date, end_date)
    trend_days = 7 if trend_range == "7d" else 30 if trend_range == "30d" else 90
    trend_end = datetime.now(UTC).date()
    trend_start = trend_end - timedelta(days=trend_days - 1)

    try:
        emp_count_stmt = (
            select(func.count())
            .select_from(Employee)
            .where(Employee.is_account_active.is_(True))
        )
        if department_id is not None:
            emp_count_stmt = emp_count_stmt.where(Employee.department_id == department_id)
        if employee_id is not None:
            emp_count_stmt = emp_count_stmt.where(Employee.id == employee_id)
        total_employees = int(db.scalar(emp_count_stmt) or 0)

        rec_stmt = (
            select(Attendance)
            .join(Employee, Attendance.employee_id == Employee.id)
            .where(
                Attendance.attendance_date >= range_start,
                Attendance.attendance_date <= range_end,
            )
        )
        if department_id is not None:
            rec_stmt = rec_stmt.where(Employee.department_id == department_id)
        if employee_id is not None:
            rec_stmt = rec_stmt.where(Attendance.employee_id == employee_id)
        records = db.scalars(rec_stmt).all()

        present = sum(1 for r in records if r.status == AttendanceStatus.PRESENT)
        late = sum(1 for r in records if r.status == AttendanceStatus.LATE)
        absent = sum(1 for r in records if r.status == AttendanceStatus.ABSENT)
        on_leave = sum(1 for r in records if r.status == AttendanceStatus.ON_LEAVE)
        half_day = sum(1 for r in records if r.status == AttendanceStatus.HALF_DAY)
        holiday = sum(1 for r in records if r.status == AttendanceStatus.HOLIDAY)
        weekly_off = sum(1 for r in records if r.status == AttendanceStatus.WEEKLY_OFF)
        pending_verif = sum(
            1 for r in records if r.status == AttendanceStatus.PENDING_VERIFICATION
        )

        pres_units = present + late + 0.5 * half_day
        sched_denom = present + late + half_day + absent
        att_pct = (
            round((pres_units / sched_denom) * 100.0, 1)
            if sched_denom > 0
            else 0.0
        )

        worked_minutes = [
            r.total_working_minutes for r in records if r.total_working_minutes > 0
        ]
        avg_hours = (
            round(sum(worked_minutes) / len(worked_minutes) / 60.0, 2)
            if worked_minutes
            else 0.0
        )

        trend_stmt = (
            select(Attendance)
            .join(Employee, Attendance.employee_id == Employee.id)
            .where(
                Attendance.attendance_date >= trend_start,
                Attendance.attendance_date <= trend_end,
            )
        )
        if department_id is not None:
            trend_stmt = trend_stmt.where(Employee.department_id == department_id)
        if employee_id is not None:
            trend_stmt = trend_stmt.where(Attendance.employee_id == employee_id)
        trend_records = db.scalars(trend_stmt).all()

        by_day: dict[date, list[Attendance]] = {}
        for rec in trend_records:
            by_day.setdefault(rec.attendance_date, []).append(rec)

        trend_points: list[DailyAttendanceTrendPoint] = []
        for offset in range(trend_days):
            d = trend_start + timedelta(days=offset)
            day_rows = by_day.get(d, [])
            p_cnt = sum(
                1
                for x in day_rows
                if x.status
                in {AttendanceStatus.PRESENT, AttendanceStatus.LATE, AttendanceStatus.HALF_DAY}
            )
            a_cnt = sum(1 for x in day_rows if x.status == AttendanceStatus.ABSENT)
            l_cnt = sum(1 for x in day_rows if x.status == AttendanceStatus.LATE)
            lv_cnt = sum(1 for x in day_rows if x.status == AttendanceStatus.ON_LEAVE)
            denom = max(1, p_cnt + a_cnt)
            pct = round((p_cnt / denom) * 100.0, 1) if (p_cnt + a_cnt) > 0 else 0.0
            trend_points.append(
                DailyAttendanceTrendPoint(
                    date=d,
                    label=d.strftime("%b %d"),
                    present=p_cnt,
                    absent=a_cnt,
                    late=l_cnt,
                    on_leave=lv_cnt,
                    attendance_percentage=pct,
                )
            )
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to compute attendance summary.",
            details=str(exc.__class__.__name__),
        ) from exc

    return AttendanceDashboardSummary(
        total_employees=total_employees,
        present_today=present + late,
        absent_today=absent,
        late_arrivals=late,
        on_leave=on_leave,
        half_day=half_day,
        weekly_off=weekly_off,
        pending_verification=pending_verif,
        attendance_percentage=att_pct,
        average_working_hours=avg_hours,
        distribution=AttendanceDistribution(
            present=present,
            absent=absent,
            late=late,
            on_leave=on_leave,
            half_day=half_day,
            holiday=holiday,
            weekly_off=weekly_off,
            pending_verification=pending_verif,
        ),
        daily_trend=trend_points,
    )


@router.get(
    "",
    response_model=AttendanceListResponse,
    summary="List Attendance Records with Filters, Sorting, and Pagination",
)
def list_attendance(
    search: str | None = Query(default=None, max_length=120),
    department_id: uuid.UUID | None = Query(default=None),
    status_filter: AttendanceStatus | None = Query(default=None, alias="status"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    sort_by: str = Query(
        default="attendance_date",
        pattern="^(attendance_date|employee_name|department|total_working_minutes|status|check_in_at)$",
    ),
    sort_order: str = Query(default="desc", pattern="^(asc|desc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AttendanceListResponse:
    try:
        stmt = (
            select(Attendance)
            .join(Employee, Attendance.employee_id == Employee.id)
            .join(Department, Employee.department_id == Department.id)
            .options(
                selectinload(Attendance.employee).selectinload(Employee.department)
            )
        )
        stmt = _apply_attendance_filters(
            stmt, search, department_id, status_filter, start_date, end_date
        )

        count_stmt = (
            select(func.count())
            .select_from(Attendance)
            .join(Employee, Attendance.employee_id == Employee.id)
        )
        count_stmt = _apply_attendance_filters(
            count_stmt, search, department_id, status_filter, start_date, end_date
        )

        total = int(db.scalar(count_stmt) or 0)
        total_pages = max(1, math.ceil(total / page_size))
        offset = (page - 1) * page_size

        sort_dir = asc if sort_order == "asc" else desc
        sort_cols = {
            "attendance_date": Attendance.attendance_date,
            "employee_name": Employee.first_name,
            "department": Department.name,
            "total_working_minutes": Attendance.total_working_minutes,
            "status": Attendance.status,
            "check_in_at": Attendance.check_in_at,
        }
        order_col = sort_cols.get(sort_by, Attendance.attendance_date)

        rows = (
            db.scalars(stmt.order_by(sort_dir(order_col)).offset(offset).limit(page_size))
            .unique()
            .all()
        )
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to query attendance records.",
            details=str(exc.__class__.__name__),
        ) from exc

    return AttendanceListResponse(
        items=[_to_attendance_read(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get(
    "/export",
    summary="Export Filtered Attendance Records as CSV",
)
def export_attendance_csv(
    search: str | None = Query(default=None, max_length=120),
    department_id: uuid.UUID | None = Query(default=None),
    status_filter: AttendanceStatus | None = Query(default=None, alias="status"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    try:
        stmt = (
            select(Attendance)
            .join(Employee, Attendance.employee_id == Employee.id)
            .options(
                selectinload(Attendance.employee).selectinload(Employee.department)
            )
        )
        stmt = _apply_attendance_filters(
            stmt, search, department_id, status_filter, start_date, end_date
        )
        rows = db.scalars(stmt.order_by(Attendance.attendance_date.desc())).all()
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to export attendance records.",
            details=str(exc.__class__.__name__),
        ) from exc

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Employee Name",
            "Employee ID",
            "Department",
            "Attendance Date",
            "Check-In",
            "Check-Out",
            "Total Working Minutes",
            "Break Minutes",
            "Late Minutes",
            "Status",
            "Schedule",
            "Shift",
            "Overnight",
        ]
    )
    for rec in rows:
        item = _to_attendance_read(rec)
        writer.writerow(
            [
                item.employee_name,
                item.employee_code,
                item.department_name,
                item.attendance_date.isoformat(),
                item.check_in_at.isoformat() if item.check_in_at else "",
                item.check_out_at.isoformat() if item.check_out_at else "",
                item.total_working_minutes,
                item.break_duration_minutes,
                item.late_duration_minutes,
                item.status.value,
                item.schedule_name or "",
                item.shift_name or "",
                "yes" if item.is_overnight else "no",
            ]
        )

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={
            "Content-Disposition": 'attachment; filename="workforce360-attendance.csv"'
        },
    )


@router.post(
    "/recalculate",
    response_model=list[AttendanceRecordRead],
    summary="Calculate or Recalculate Attendance from Work Sessions, Schedules, Shifts, Holidays & Leaves",
)
def recalculate_attendance(
    payload: AttendanceRecalculateRequest,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[AttendanceRecordRead]:
    end_d = payload.end_date or payload.target_date
    if end_d < payload.target_date:
        raise AppException(
            message="end_date cannot be earlier than target_date.",
            code="INVALID_DATE_RANGE",
        )

    try:
        emp_stmt = select(Employee).options(
            selectinload(Employee.department),
            selectinload(Employee.work_configuration),
        )
        if payload.employee_id is not None:
            emp_stmt = emp_stmt.where(Employee.id == payload.employee_id)
        else:
            emp_stmt = emp_stmt.where(Employee.is_account_active.is_(True))

        employees = db.scalars(emp_stmt).all()
        if payload.employee_id is not None and not employees:
            raise NotFoundError("Employee not found.")

        generated: list[Attendance] = []
        cursor = payload.target_date
        while cursor <= end_d:
            for emp in employees:
                rec = recalculate_attendance_for_employee_date(db, emp, cursor)
                if rec is not None:
                    generated.append(rec)
            cursor += timedelta(days=1)

        db.commit()
        for rec in generated:
            db.refresh(rec)
    except (NotFoundError, AppException):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error recalculating attendance.",
            details=str(exc.__class__.__name__),
        ) from exc

    return [_to_attendance_read(r) for r in generated]


def _build_employee_history_summary(
    emp: Employee, records: list[Attendance]
) -> EmployeeAttendanceHistorySummary:
    present_days = sum(1 for r in records if r.status == AttendanceStatus.PRESENT)
    absent_days = sum(1 for r in records if r.status == AttendanceStatus.ABSENT)
    late_arrivals = sum(1 for r in records if r.status == AttendanceStatus.LATE)
    half_days = sum(1 for r in records if r.status == AttendanceStatus.HALF_DAY)
    leave_days = sum(1 for r in records if r.status == AttendanceStatus.ON_LEAVE)
    holiday_days = sum(1 for r in records if r.status == AttendanceStatus.HOLIDAY)

    total_mins = sum(r.total_working_minutes for r in records)
    worked_days = [r for r in records if r.total_working_minutes > 0]
    total_hours = round(total_mins / 60.0, 2)
    avg_hours = (
        round((total_mins / len(worked_days)) / 60.0, 2) if worked_days else 0.0
    )

    return EmployeeAttendanceHistorySummary(
        employee_id=emp.id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip(),
        employee_code=emp.employee_code,
        department_name=emp.department.name if emp.department else "Unassigned",
        designation=emp.designation,
        present_days=present_days,
        absent_days=absent_days,
        late_arrivals=late_arrivals,
        half_days=half_days,
        leave_days=leave_days,
        holiday_days=holiday_days,
        total_working_hours=total_hours,
        average_daily_working_hours=avg_hours,
    )


@router.get(
    "/employees/{employee_id}/history",
    response_model=EmployeeAttendanceHistoryResponse,
    summary="Get Employee Attendance History & Aggregates",
)
def get_employee_attendance_history(
    employee_id: uuid.UUID,
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> EmployeeAttendanceHistoryResponse:
    try:
        emp = db.scalar(
            select(Employee)
            .where(Employee.id == employee_id)
            .options(selectinload(Employee.department))
        )
        if emp is None:
            raise NotFoundError("Employee not found.")

        stmt = (
            select(Attendance)
            .where(Attendance.employee_id == employee_id)
            .options(selectinload(Attendance.employee).selectinload(Employee.department))
        )
        if start_date is not None:
            stmt = stmt.where(Attendance.attendance_date >= start_date)
        if end_date is not None:
            stmt = stmt.where(Attendance.attendance_date <= end_date)
        records = db.scalars(stmt.order_by(Attendance.attendance_date.desc())).all()
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to load employee attendance history.",
            details=str(exc.__class__.__name__),
        ) from exc

    return EmployeeAttendanceHistoryResponse(
        summary=_build_employee_history_summary(emp, list(records)),
        records=[_to_attendance_read(r) for r in records],
    )


@router.get(
    "/employees/{employee_id}/calendar",
    response_model=EmployeeAttendanceCalendarResponse,
    summary="Get Monthly Employee Attendance Calendar",
)
def get_employee_attendance_calendar(
    employee_id: uuid.UUID,
    year: int = Query(default_factory=lambda: datetime.now(UTC).year, ge=2020, le=2100),
    month: int = Query(default_factory=lambda: datetime.now(UTC).month, ge=1, le=12),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> EmployeeAttendanceCalendarResponse:
    _, num_days = py_calendar.monthrange(year, month)
    month_start = date(year, month, 1)
    month_end = date(year, month, num_days)

    try:
        emp = db.scalar(
            select(Employee)
            .where(Employee.id == employee_id)
            .options(selectinload(Employee.department))
        )
        if emp is None:
            raise NotFoundError("Employee not found.")

        month_records = db.scalars(
            select(Attendance).where(
                Attendance.employee_id == employee_id,
                Attendance.attendance_date >= month_start,
                Attendance.attendance_date <= month_end,
            )
        ).all()
        by_date = {r.attendance_date: r for r in month_records}

        days_list: list[AttendanceCalendarDay] = []
        for day_num in range(1, num_days + 1):
            d = date(year, month, day_num)
            rec = by_date.get(d)
            hol = find_applicable_holiday(db, emp, d)
            leave = find_approved_leave(db, emp.id, d)

            status_val = rec.status if rec else None
            if status_val is None and hol is not None:
                status_val = AttendanceStatus.HOLIDAY
            elif status_val is None and leave is not None:
                status_val = AttendanceStatus.ON_LEAVE

            days_list.append(
                AttendanceCalendarDay(
                    date=d,
                    status=status_val,
                    check_in_at=rec.check_in_at if rec else None,
                    check_out_at=rec.check_out_at if rec else None,
                    total_working_minutes=rec.total_working_minutes if rec else 0,
                    break_duration_minutes=rec.break_duration_minutes if rec else 0,
                    late_duration_minutes=rec.late_duration_minutes if rec else 0,
                    holiday_name=hol.name if hol else None,
                    leave_type=leave.leave_type if leave else None,
                    leave_reason=leave.reason if leave else None,
                    schedule_name=rec.schedule_name if rec else None,
                    shift_name=rec.shift_name if rec else None,
                    is_overnight=rec.is_overnight if rec else False,
                    notes=rec.notes if rec else None,
                )
            )
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to load attendance calendar.",
            details=str(exc.__class__.__name__),
        ) from exc

    return EmployeeAttendanceCalendarResponse(
        summary=_build_employee_history_summary(emp, list(month_records)),
        year=year,
        month=month,
        days=days_list,
    )


@router.get(
    "/employees/{employee_id}/date/{target_date}",
    response_model=AttendanceRecordRead,
    summary="Get Attendance Detail for Specific Date",
)
def get_employee_attendance_by_date(
    employee_id: uuid.UUID,
    target_date: date,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AttendanceRecordRead:
    try:
        rec = db.scalar(
            select(Attendance)
            .where(
                Attendance.employee_id == employee_id,
                Attendance.attendance_date == target_date,
            )
            .options(selectinload(Attendance.employee).selectinload(Employee.department))
        )
        if rec is None:
            raise NotFoundError(
                f"No attendance record found for {target_date.isoformat()}."
            )
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to load attendance detail.",
            details=str(exc.__class__.__name__),
        ) from exc

    return _to_attendance_read(rec)


# ==================== PHASE 11: ANALYTICS, POLICIES, REGULARIZATION & SELF-SERVICE ====================


@router.get(
    "/analytics",
    summary="Department-Wise & Monthly Attendance Analytics",
)
def get_attendance_analytics(
    date_range: str = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    scope = resolve_access_scope(db, current_user)
    preset = date_range if date_range in ("today", "yesterday", "7d", "30d", "this_month", "previous_month", "custom") else "30d"
    return build_attendance_report(
        db,
        scope,
        date_range=preset,  # type: ignore[arg-type]
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
    )


@router.get(
    "/my",
    response_model=EmployeeAttendanceHistoryResponse,
    summary="Employee Self-Service: My Attendance History",
)
def get_my_attendance(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EmployeeAttendanceHistoryResponse:
    scope = resolve_access_scope(db, current_user)
    if scope.self_employee_id is None:
        raise NotFoundError("No employee profile linked to your user account.")
    emp = db.scalar(
        select(Employee)
        .where(Employee.id == scope.self_employee_id)
        .options(selectinload(Employee.department))
    )
    if emp is None:
        raise NotFoundError("Employee profile not found.")
    stmt = (
        select(Attendance)
        .where(Attendance.employee_id == emp.id)
        .options(selectinload(Attendance.employee).selectinload(Employee.department))
    )
    if start_date is not None:
        stmt = stmt.where(Attendance.attendance_date >= start_date)
    if end_date is not None:
        stmt = stmt.where(Attendance.attendance_date <= end_date)
    records = list(db.scalars(stmt.order_by(Attendance.attendance_date.desc())).all())
    return EmployeeAttendanceHistoryResponse(
        summary=_build_employee_history_summary(emp, records),
        records=[_to_attendance_read(r) for r in records],
    )


@router.get(
    "/policies",
    response_model=list[AttendancePolicyRead],
    summary="List Configurable Attendance Rules & Policies",
)
def api_list_attendance_policies(
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[AttendancePolicyRead]:
    return list_attendance_policies(db)


@router.post(
    "/policies",
    response_model=AttendancePolicyRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create Attendance Policy",
)
def api_create_attendance_policy(
    payload: AttendancePolicyCreate,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AttendancePolicyRead:
    return create_attendance_policy(db, payload, actor=current_user)


@router.put(
    "/policies/{policy_id}",
    response_model=AttendancePolicyRead,
    summary="Update Attendance Policy",
)
def api_update_attendance_policy(
    policy_id: uuid.UUID,
    payload: AttendancePolicyUpdate,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AttendancePolicyRead:
    return update_attendance_policy(db, policy_id, payload, actor=current_user)


@router.delete(
    "/policies/{policy_id}",
    response_model=MessageResponse,
    summary="Delete Attendance Policy",
)
def api_delete_attendance_policy(
    policy_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> MessageResponse:
    delete_attendance_policy(db, policy_id, actor=current_user)
    return MessageResponse(message="Attendance policy deleted.")


@router.get(
    "/weekly-offs",
    response_model=list[WeeklyOffConfigRead],
    summary="List Weekly Off Configurations",
)
def api_list_weekly_offs(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[WeeklyOffConfigRead]:
    return list_weekly_off_configs(db)


@router.post(
    "/weekly-offs",
    response_model=WeeklyOffConfigRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create Weekly Off Configuration",
)
def api_create_weekly_off(
    payload: WeeklyOffConfigCreate,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> WeeklyOffConfigRead:
    return create_weekly_off_config(db, payload, actor=current_user)


@router.delete(
    "/weekly-offs/{config_id}",
    response_model=MessageResponse,
    summary="Delete Weekly Off Configuration",
)
def api_delete_weekly_off(
    config_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> MessageResponse:
    delete_weekly_off_config(db, config_id, actor=current_user)
    return MessageResponse(message="Weekly off configuration deleted.")


@router.get(
    "/corrections",
    response_model=list[AttendanceCorrectionRead],
    summary="List Attendance Correction / Regularization Requests",
)
def api_list_corrections(
    status_filter: CorrectionStatus | None = Query(default=None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AttendanceCorrectionRead]:
    scope = resolve_access_scope(db, current_user)
    return list_correction_requests(db, scope, status_filter=status_filter)


@router.post(
    "/corrections",
    response_model=AttendanceCorrectionRead,
    status_code=status.HTTP_201_CREATED,
    summary="Submit Attendance Correction Request",
)
def api_submit_correction(
    payload: AttendanceCorrectionCreate,
    employee_id: uuid.UUID | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AttendanceCorrectionRead:
    scope = resolve_access_scope(db, current_user)
    return submit_correction_request(
        db, scope, payload, actor=current_user, employee_id=employee_id
    )


@router.post(
    "/corrections/{request_id}/attachment",
    response_model=AttendanceCorrectionRead,
    summary="Upload Supporting Attachment for Attendance Correction",
)
async def api_upload_correction_attachment(
    request_id: uuid.UUID,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AttendanceCorrectionRead:
    scope = resolve_access_scope(db, current_user)
    return await upload_correction_attachment(db, scope, request_id, file)


@router.get(
    "/corrections/{request_id}/attachment",
    summary="Download Attendance Correction Attachment (Protected)",
)
def api_download_correction_attachment(
    request_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    scope = resolve_access_scope(db, current_user)
    req = db.scalar(
        select(AttendanceCorrectionRequest).where(AttendanceCorrectionRequest.id == request_id)
    )
    if req is None or not req.attachment_key:
        raise NotFoundError("Correction attachment not found.")
    assert_employee_access(scope, req.employee_id)
    path = _safe_doc_path("attendance_corrections", req.attachment_key)
    if not path.exists():
        raise NotFoundError("Attachment file missing on storage.")
    return FileResponse(path=str(path), filename=req.attachment_name or "correction_attachment")


@router.put(
    "/corrections/{request_id}/approve",
    response_model=AttendanceCorrectionRead,
    summary="Approve Attendance Correction Request",
)
def api_approve_correction(
    request_id: uuid.UUID,
    payload: AttendanceCorrectionDecision,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AttendanceCorrectionRead:
    scope = resolve_access_scope(db, current_user)
    return decide_correction_request(db, scope, request_id, True, payload, actor=current_user)


@router.put(
    "/corrections/{request_id}/reject",
    response_model=AttendanceCorrectionRead,
    summary="Reject Attendance Correction Request",
)
def api_reject_correction(
    request_id: uuid.UUID,
    payload: AttendanceCorrectionDecision,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AttendanceCorrectionRead:
    scope = resolve_access_scope(db, current_user)
    return decide_correction_request(db, scope, request_id, False, payload, actor=current_user)


@router.get(
    "/audit-logs",
    response_model=list[AttendanceAuditLogRead],
    summary="List Attendance & Regularization Audit Logs",
)
def api_list_attendance_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[AttendanceAuditLogRead]:
    scope = resolve_access_scope(db, current_user)
    return list_attendance_audit_logs(db, scope, limit=limit)


@router.put(
    "/{attendance_id}/correction",
    response_model=AttendanceRecordRead,
    summary="Direct Audited Regularization of an Attendance Record",
)
def api_direct_attendance_correction(
    attendance_id: uuid.UUID,
    payload: AttendanceDirectCorrectionRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AttendanceRecordRead:
    scope = resolve_access_scope(db, current_user)
    updated = apply_direct_attendance_correction(
        db, scope, attendance_id, payload, actor=current_user
    )
    loaded = db.scalar(
        select(Attendance)
        .where(Attendance.id == updated.id)
        .options(selectinload(Attendance.employee).selectinload(Employee.department))
    )
    return _to_attendance_read(loaded or updated)


@router.get(
    "/{employee_id}/detail",
    response_model=AttendanceDetailViewResponse,
    summary="Detailed Employee Attendance View & Chronological Timeline",
)
def api_get_attendance_detail_view(
    employee_id: uuid.UUID,
    target_date: date = Query(default_factory=lambda: datetime.now(UTC).date()),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AttendanceDetailViewResponse:
    scope = resolve_access_scope(db, current_user)
    return get_attendance_detail_view(db, scope, employee_id, target_date)


@router.get(
    "/{employee_id}/history",
    response_model=EmployeeAttendanceHistoryResponse,
    summary="Get Employee Attendance History (Alias)",
)
def api_get_employee_attendance_history_alias(
    employee_id: uuid.UUID,
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EmployeeAttendanceHistoryResponse:
    scope = resolve_access_scope(db, current_user)
    assert_employee_access(scope, employee_id)
    emp = db.scalar(
        select(Employee)
        .where(Employee.id == employee_id)
        .options(selectinload(Employee.department))
    )
    if emp is None:
        raise NotFoundError("Employee not found.")
    stmt = (
        select(Attendance)
        .where(Attendance.employee_id == employee_id)
        .options(selectinload(Attendance.employee).selectinload(Employee.department))
    )
    if start_date is not None:
        stmt = stmt.where(Attendance.attendance_date >= start_date)
    if end_date is not None:
        stmt = stmt.where(Attendance.attendance_date <= end_date)
    records = list(db.scalars(stmt.order_by(Attendance.attendance_date.desc())).all())
    return EmployeeAttendanceHistoryResponse(
        summary=_build_employee_history_summary(emp, records),
        records=[_to_attendance_read(r) for r in records],
    )


@router.get(
    "/{employee_id}",
    response_model=EmployeeAttendanceHistoryResponse,
    summary="Get Employee Attendance Overview & Records",
)
def api_get_employee_attendance(
    employee_id: uuid.UUID,
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EmployeeAttendanceHistoryResponse:
    return api_get_employee_attendance_history_alias(
        employee_id=employee_id,
        start_date=start_date,
        end_date=end_date,
        current_user=current_user,
        db=db,
    )
