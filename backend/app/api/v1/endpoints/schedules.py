import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user, require_roles
from app.core.exceptions import (
    ConflictError,
    DatabaseUnavailableError,
    NotFoundError,
)
from app.db.session import get_db
from app.models.department import Department
from app.models.employee import Employee
from app.models.schedule import (
    EmployeeScheduleAssignment,
    EmployeeShiftAssignment,
    Shift,
    ShiftType,
    WorkSchedule,
)
from app.models.task_management import NotificationCategory
from app.models.user import User, UserRole
from app.schemas.common import MessageResponse
from app.schemas.schedule import (
    AssignScheduleDepartmentRequest,
    AssignScheduleEmployeesRequest,
    AssignShiftEmployeesRequest,
    ScheduleAssignmentRead,
    ShiftAssignGenericRequest,
    ShiftAssignmentRead,
    ShiftCreate,
    ShiftRead,
    ShiftUpdate,
    WorkScheduleCreate,
    WorkScheduleRead,
    WorkScheduleUpdate,
)
from app.services.phase11_service import _emp_user_id, record_attendance_audit
from app.services.productivity_engine import resolve_access_scope
from app.services.task_service import create_notification_once

schedules_router = APIRouter(prefix="/schedules", tags=["Work Schedules"])
shifts_router = APIRouter(prefix="/shifts", tags=["Shifts"])


def _to_schedule_read(sched: WorkSchedule, assigned_count: int) -> WorkScheduleRead:
    return WorkScheduleRead(
        id=sched.id,
        name=sched.name,
        working_days=sched.working_days,
        start_time=sched.start_time,
        end_time=sched.end_time,
        daily_working_hours=sched.daily_working_hours,
        break_duration_minutes=sched.break_duration_minutes,
        grace_period_minutes=sched.grace_period_minutes,
        timezone=sched.timezone,
        effective_from=sched.effective_from,
        is_active=sched.is_active,
        department_id=sched.department_id,
        department_name=sched.department.name if sched.department else None,
        assigned_employees_count=assigned_count,
        created_at=sched.created_at,
        updated_at=sched.updated_at,
    )


def _to_shift_read(shift: Shift, assigned_count: int) -> ShiftRead:
    return ShiftRead(
        id=shift.id,
        name=shift.name,
        shift_code=getattr(shift, "shift_code", None),
        shift_type=shift.shift_type,
        start_time=shift.start_time,
        end_time=shift.end_time,
        is_overnight=shift.is_overnight,
        is_flexible=getattr(shift, "is_flexible", False),
        break_duration_minutes=shift.break_duration_minutes,
        grace_period_minutes=shift.grace_period_minutes,
        weekly_off_days=getattr(shift, "weekly_off_days", ["sat", "sun"]) or ["sat", "sun"],
        department_id=getattr(shift, "department_id", None),
        department_name=shift.department.name if getattr(shift, "department", None) else None,
        timezone=shift.timezone,
        is_active=shift.is_active,
        assigned_employees_count=assigned_count,
        created_at=shift.created_at,
        updated_at=shift.updated_at,
    )


@schedules_router.get(
    "",
    response_model=list[WorkScheduleRead],
    summary="List Work Schedules",
)
def list_work_schedules(
    active_only: bool | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[WorkScheduleRead]:
    try:
        counts_sub = (
            select(
                EmployeeScheduleAssignment.work_schedule_id.label("sched_id"),
                func.count(EmployeeScheduleAssignment.id).label("cnt"),
            )
            .where(EmployeeScheduleAssignment.is_active.is_(True))
            .group_by(EmployeeScheduleAssignment.work_schedule_id)
            .subquery()
        )
        stmt = (
            select(
                WorkSchedule,
                func.coalesce(counts_sub.c.cnt, 0).label("assigned_count"),
            )
            .outerjoin(counts_sub, WorkSchedule.id == counts_sub.c.sched_id)
            .options(selectinload(WorkSchedule.department))
        )
        if active_only is not None:
            stmt = stmt.where(WorkSchedule.is_active == active_only)
        rows = db.execute(stmt.order_by(WorkSchedule.created_at.desc())).all()
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to query work schedules.",
            details=str(exc.__class__.__name__),
        ) from exc

    return [_to_schedule_read(row[0], int(row[1])) for row in rows]


@schedules_router.post(
    "",
    response_model=WorkScheduleRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create Work Schedule",
)
def create_work_schedule(
    payload: WorkScheduleCreate,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> WorkScheduleRead:
    name = payload.name.strip()
    try:
        if db.scalar(
            select(WorkSchedule).where(func.lower(WorkSchedule.name) == name.lower())
        ):
            raise ConflictError(
                message=f"Work schedule '{name}' already exists.",
                code="DUPLICATE_SCHEDULE_NAME",
            )
        if payload.department_id is not None:
            dept = db.scalar(
                select(Department).where(Department.id == payload.department_id)
            )
            if dept is None:
                raise NotFoundError("Selected department not found.")

        sched = WorkSchedule(
            name=name,
            working_days=payload.working_days,
            start_time=payload.start_time,
            end_time=payload.end_time,
            daily_working_hours=payload.daily_working_hours,
            break_duration_minutes=payload.break_duration_minutes,
            grace_period_minutes=payload.grace_period_minutes,
            timezone=payload.timezone.strip(),
            effective_from=payload.effective_from,
            is_active=payload.is_active,
            department_id=payload.department_id,
        )
        db.add(sched)
        db.commit()
        sched = db.scalar(
            select(WorkSchedule)
            .where(WorkSchedule.id == sched.id)
            .options(selectinload(WorkSchedule.department))
        )
    except (ConflictError, NotFoundError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error creating work schedule.",
            details=str(exc.__class__.__name__),
        ) from exc

    assert sched is not None
    return _to_schedule_read(sched, 0)


@schedules_router.patch(
    "/{schedule_id}",
    response_model=WorkScheduleRead,
    summary="Update Work Schedule",
)
def update_work_schedule(
    schedule_id: uuid.UUID,
    payload: WorkScheduleUpdate,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> WorkScheduleRead:
    try:
        sched = db.scalar(
            select(WorkSchedule)
            .where(WorkSchedule.id == schedule_id)
            .options(selectinload(WorkSchedule.department))
        )
        if sched is None:
            raise NotFoundError("Work schedule not found.")

        if payload.name is not None:
            name = payload.name.strip()
            dup = db.scalar(
                select(WorkSchedule).where(
                    func.lower(WorkSchedule.name) == name.lower(),
                    WorkSchedule.id != schedule_id,
                )
            )
            if dup is not None:
                raise ConflictError(
                    message=f"Work schedule '{name}' already exists.",
                    code="DUPLICATE_SCHEDULE_NAME",
                )
            sched.name = name

        if payload.working_days is not None:
            sched.working_days = payload.working_days
        if payload.start_time is not None:
            sched.start_time = payload.start_time
        if payload.end_time is not None:
            sched.end_time = payload.end_time
        if payload.daily_working_hours is not None:
            sched.daily_working_hours = payload.daily_working_hours
        if payload.break_duration_minutes is not None:
            sched.break_duration_minutes = payload.break_duration_minutes
        if payload.grace_period_minutes is not None:
            sched.grace_period_minutes = payload.grace_period_minutes
        if payload.timezone is not None:
            sched.timezone = payload.timezone.strip()
        if payload.effective_from is not None:
            sched.effective_from = payload.effective_from
        if payload.is_active is not None:
            sched.is_active = payload.is_active
        if "department_id" in payload.model_fields_set:
            if payload.department_id is not None:
                dept = db.scalar(
                    select(Department).where(Department.id == payload.department_id)
                )
                if dept is None:
                    raise NotFoundError("Department not found.")
            sched.department_id = payload.department_id

        db.commit()
        db.refresh(sched)
        cnt = int(
            db.scalar(
                select(func.count())
                .select_from(EmployeeScheduleAssignment)
                .where(
                    EmployeeScheduleAssignment.work_schedule_id == schedule_id,
                    EmployeeScheduleAssignment.is_active.is_(True),
                )
            )
            or 0
        )
    except (NotFoundError, ConflictError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error updating work schedule.",
            details=str(exc.__class__.__name__),
        ) from exc

    return _to_schedule_read(sched, cnt)


@schedules_router.post(
    "/{schedule_id}/toggle-active",
    response_model=WorkScheduleRead,
    summary="Activate or Deactivate Work Schedule",
)
def toggle_work_schedule_active(
    schedule_id: uuid.UUID,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> WorkScheduleRead:
    try:
        sched = db.scalar(
            select(WorkSchedule)
            .where(WorkSchedule.id == schedule_id)
            .options(selectinload(WorkSchedule.department))
        )
        if sched is None:
            raise NotFoundError("Work schedule not found.")
        sched.is_active = not sched.is_active
        db.commit()
        db.refresh(sched)
        cnt = int(
            db.scalar(
                select(func.count())
                .select_from(EmployeeScheduleAssignment)
                .where(
                    EmployeeScheduleAssignment.work_schedule_id == schedule_id,
                    EmployeeScheduleAssignment.is_active.is_(True),
                )
            )
            or 0
        )
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error toggling schedule status.",
            details=str(exc.__class__.__name__),
        ) from exc

    return _to_schedule_read(sched, cnt)


@schedules_router.get(
    "/assignments",
    response_model=list[ScheduleAssignmentRead],
    summary="List Active Employee Schedule Assignments",
)
def list_schedule_assignments(
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[ScheduleAssignmentRead]:
    try:
        rows = db.scalars(
            select(EmployeeScheduleAssignment)
            .where(EmployeeScheduleAssignment.is_active.is_(True))
            .options(
                selectinload(EmployeeScheduleAssignment.employee).selectinload(
                    Employee.department
                ),
                selectinload(EmployeeScheduleAssignment.work_schedule),
            )
            .order_by(EmployeeScheduleAssignment.effective_from.desc())
        ).all()
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to query schedule assignments.",
            details=str(exc.__class__.__name__),
        ) from exc

    return [
        ScheduleAssignmentRead(
            id=a.id,
            employee_id=a.employee_id,
            employee_name=f"{a.employee.first_name} {a.employee.last_name}".strip(),
            employee_code=a.employee.employee_code,
            department_name=(
                a.employee.department.name if a.employee.department else "Unassigned"
            ),
            work_schedule_id=a.work_schedule_id,
            schedule_name=a.work_schedule.name,
            effective_from=a.effective_from,
            effective_to=a.effective_to,
            is_active=a.is_active,
        )
        for a in rows
    ]


@schedules_router.post(
    "/{schedule_id}/assign-employees",
    response_model=list[ScheduleAssignmentRead],
    summary="Assign Work Schedule to Employees",
)
def assign_schedule_to_employees(
    schedule_id: uuid.UUID,
    payload: AssignScheduleEmployeesRequest,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[ScheduleAssignmentRead]:
    try:
        sched = db.scalar(select(WorkSchedule).where(WorkSchedule.id == schedule_id))
        if sched is None:
            raise NotFoundError("Work schedule not found.")

        employees = db.scalars(
            select(Employee)
            .where(Employee.id.in_(payload.employee_ids))
            .options(selectinload(Employee.department))
        ).all()
        if len(employees) != len(set(payload.employee_ids)):
            raise NotFoundError("One or more selected employees were not found.")

        # Deactivate previous active schedule assignments for these employees
        db.execute(
            update(EmployeeScheduleAssignment)
            .where(
                EmployeeScheduleAssignment.employee_id.in_(payload.employee_ids),
                EmployeeScheduleAssignment.is_active.is_(True),
            )
            .values(is_active=False)
        )

        created: list[EmployeeScheduleAssignment] = []
        for emp in employees:
            assignment = EmployeeScheduleAssignment(
                employee_id=emp.id,
                work_schedule_id=sched.id,
                effective_from=payload.effective_from,
                effective_to=payload.effective_to,
                is_active=True,
            )
            db.add(assignment)
            created.append(assignment)

        db.commit()
        for a in created:
            db.refresh(a)
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error assigning schedule.",
            details=str(exc.__class__.__name__),
        ) from exc

    emp_map = {e.id: e for e in employees}
    return [
        ScheduleAssignmentRead(
            id=a.id,
            employee_id=a.employee_id,
            employee_name=f"{emp_map[a.employee_id].first_name} {emp_map[a.employee_id].last_name}".strip(),
            employee_code=emp_map[a.employee_id].employee_code,
            department_name=(
                emp_map[a.employee_id].department.name
                if emp_map[a.employee_id].department
                else "Unassigned"
            ),
            work_schedule_id=sched.id,
            schedule_name=sched.name,
            effective_from=a.effective_from,
            effective_to=a.effective_to,
            is_active=a.is_active,
        )
        for a in created
    ]


@schedules_router.post(
    "/{schedule_id}/assign-department",
    response_model=WorkScheduleRead,
    summary="Assign Work Schedule to Department",
)
def assign_schedule_to_department(
    schedule_id: uuid.UUID,
    payload: AssignScheduleDepartmentRequest,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> WorkScheduleRead:
    try:
        sched = db.scalar(select(WorkSchedule).where(WorkSchedule.id == schedule_id))
        if sched is None:
            raise NotFoundError("Work schedule not found.")
        dept = db.scalar(
            select(Department).where(Department.id == payload.department_id)
        )
        if dept is None:
            raise NotFoundError("Department not found.")

        sched.department_id = dept.id

        if payload.apply_to_existing_employees:
            dept_employees = db.scalars(
                select(Employee).where(
                    Employee.department_id == dept.id,
                    Employee.is_account_active.is_(True),
                )
            ).all()
            emp_ids = [e.id for e in dept_employees]
            if emp_ids:
                db.execute(
                    update(EmployeeScheduleAssignment)
                    .where(
                        EmployeeScheduleAssignment.employee_id.in_(emp_ids),
                        EmployeeScheduleAssignment.is_active.is_(True),
                    )
                    .values(is_active=False)
                )
                for emp_id in emp_ids:
                    db.add(
                        EmployeeScheduleAssignment(
                            employee_id=emp_id,
                            work_schedule_id=sched.id,
                            effective_from=payload.effective_from,
                            is_active=True,
                        )
                    )

        db.commit()
        sched = db.scalar(
            select(WorkSchedule)
            .where(WorkSchedule.id == schedule_id)
            .options(selectinload(WorkSchedule.department))
        )
        cnt = int(
            db.scalar(
                select(func.count())
                .select_from(EmployeeScheduleAssignment)
                .where(
                    EmployeeScheduleAssignment.work_schedule_id == schedule_id,
                    EmployeeScheduleAssignment.is_active.is_(True),
                )
            )
            or 0
        )
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error assigning schedule to department.",
            details=str(exc.__class__.__name__),
        ) from exc

    assert sched is not None
    return _to_schedule_read(sched, cnt)


# ---------------- Shift Management Endpoints ---------------- #


@shifts_router.get(
    "",
    response_model=list[ShiftRead],
    summary="List Shifts",
)
def list_shifts(
    active_only: bool | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[ShiftRead]:
    try:
        counts_sub = (
            select(
                EmployeeShiftAssignment.shift_id.label("shift_id"),
                func.count(EmployeeShiftAssignment.id).label("cnt"),
            )
            .where(EmployeeShiftAssignment.is_active.is_(True))
            .group_by(EmployeeShiftAssignment.shift_id)
            .subquery()
        )
        stmt = (
            select(Shift, func.coalesce(counts_sub.c.cnt, 0).label("assigned_count"))
            .outerjoin(counts_sub, Shift.id == counts_sub.c.shift_id)
            .options(selectinload(Shift.department))
        )
        if active_only is not None:
            stmt = stmt.where(Shift.is_active == active_only)
        if department_id is not None:
            stmt = stmt.where(Shift.department_id == department_id)
        rows = db.execute(stmt.order_by(Shift.created_at.desc())).all()
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to query shifts.",
            details=str(exc.__class__.__name__),
        ) from exc

    return [_to_shift_read(row[0], int(row[1])) for row in rows]


@shifts_router.post(
    "",
    response_model=ShiftRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create Shift (Supports Overnight & Flexible Shifts)",
)
def create_shift(
    payload: ShiftCreate,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ShiftRead:
    name = payload.name.strip()
    is_flex = payload.is_flexible or payload.shift_type == ShiftType.FLEXIBLE
    is_overnight = (
        payload.is_overnight
        if payload.is_overnight is not None
        else (not is_flex and payload.end_time <= payload.start_time)
    )
    shift_code = payload.shift_code.strip().upper() if payload.shift_code else None
    try:
        if db.scalar(select(Shift).where(func.lower(Shift.name) == name.lower())):
            raise ConflictError(
                message=f"Shift '{name}' already exists.",
                code="DUPLICATE_SHIFT_NAME",
            )
        if shift_code and db.scalar(
            select(Shift).where(func.upper(Shift.shift_code) == shift_code)
        ):
            raise ConflictError(
                message=f"Shift code '{shift_code}' already exists.",
                code="DUPLICATE_SHIFT_CODE",
            )
        shift = Shift(
            name=name,
            shift_code=shift_code,
            shift_type=payload.shift_type,
            start_time=payload.start_time,
            end_time=payload.end_time,
            is_overnight=is_overnight,
            is_flexible=is_flex,
            break_duration_minutes=payload.break_duration_minutes,
            grace_period_minutes=payload.grace_period_minutes,
            weekly_off_days=[d.lower() for d in payload.weekly_off_days],
            department_id=payload.department_id,
            timezone=payload.timezone.strip(),
            is_active=payload.is_active,
        )
        db.add(shift)
        db.commit()
        shift = db.scalar(
            select(Shift).where(Shift.id == shift.id).options(selectinload(Shift.department))
        )
    except ConflictError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error creating shift.",
            details=str(exc.__class__.__name__),
        ) from exc

    assert shift is not None
    return _to_shift_read(shift, 0)


@shifts_router.get(
    "/assignments",
    response_model=list[ShiftAssignmentRead],
    summary="List Employee Shift Assignments (Active or Full History)",
)
def list_shift_assignments(
    include_history: bool = Query(default=False),
    employee_id: uuid.UUID | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[ShiftAssignmentRead]:
    try:
        stmt = select(EmployeeShiftAssignment).options(
            selectinload(EmployeeShiftAssignment.employee).selectinload(
                Employee.department
            ),
            selectinload(EmployeeShiftAssignment.shift),
        )
        if not include_history:
            stmt = stmt.where(EmployeeShiftAssignment.is_active.is_(True))
        if employee_id is not None:
            stmt = stmt.where(EmployeeShiftAssignment.employee_id == employee_id)
        rows = db.scalars(
            stmt.order_by(EmployeeShiftAssignment.effective_from.desc(), EmployeeShiftAssignment.created_at.desc())
        ).all()
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to query shift assignments.",
            details=str(exc.__class__.__name__),
        ) from exc

    return [
        ShiftAssignmentRead(
            id=a.id,
            employee_id=a.employee_id,
            employee_name=f"{a.employee.first_name} {a.employee.last_name}".strip(),
            employee_code=a.employee.employee_code,
            department_name=(
                a.employee.department.name if a.employee.department else "Unassigned"
            ),
            shift_id=a.shift_id,
            shift_name=a.shift.name,
            shift_code=a.shift.shift_code,
            shift_type=a.shift.shift_type,
            start_time=a.shift.start_time,
            end_time=a.shift.end_time,
            is_overnight=a.shift.is_overnight,
            is_flexible=a.shift.is_flexible,
            effective_from=a.effective_from,
            effective_to=a.effective_to,
            is_active=a.is_active,
            notes=a.notes,
        )
        for a in rows
    ]


@shifts_router.get(
    "/my",
    response_model=list[ShiftAssignmentRead],
    summary="Employee Self-Service: My Current & Historical Shift Assignments",
)
def get_my_shifts(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ShiftAssignmentRead]:
    scope = resolve_access_scope(db, current_user)
    if scope.self_employee_id is None:
        return []
    rows = db.scalars(
        select(EmployeeShiftAssignment)
        .where(EmployeeShiftAssignment.employee_id == scope.self_employee_id)
        .options(
            selectinload(EmployeeShiftAssignment.employee).selectinload(Employee.department),
            selectinload(EmployeeShiftAssignment.shift),
        )
        .order_by(EmployeeShiftAssignment.effective_from.desc(), EmployeeShiftAssignment.created_at.desc())
    ).all()
    return [
        ShiftAssignmentRead(
            id=a.id,
            employee_id=a.employee_id,
            employee_name=f"{a.employee.first_name} {a.employee.last_name}".strip(),
            employee_code=a.employee.employee_code,
            department_name=(
                a.employee.department.name if a.employee.department else "Unassigned"
            ),
            shift_id=a.shift_id,
            shift_name=a.shift.name,
            shift_code=a.shift.shift_code,
            shift_type=a.shift.shift_type,
            start_time=a.shift.start_time,
            end_time=a.shift.end_time,
            is_overnight=a.shift.is_overnight,
            is_flexible=a.shift.is_flexible,
            effective_from=a.effective_from,
            effective_to=a.effective_to,
            is_active=a.is_active,
            notes=a.notes,
        )
        for a in rows
    ]


@shifts_router.post(
    "/assign",
    response_model=list[ShiftAssignmentRead],
    summary="Bulk Assign Shift to Employees or Department (Preserves Historical Attendance)",
)
def assign_shift_generic(
    payload: ShiftAssignGenericRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[ShiftAssignmentRead]:
    emp_ids = list(payload.employee_ids)
    if payload.department_id is not None and not emp_ids:
        dept_emps = db.scalars(
            select(Employee.id).where(
                Employee.department_id == payload.department_id,
                Employee.is_account_active.is_(True),
            )
        ).all()
        emp_ids = list(dept_emps)
    if not emp_ids:
        raise NotFoundError("No employees specified or found in target department.")
    return assign_shift_to_employees(
        shift_id=payload.shift_id,
        payload=AssignShiftEmployeesRequest(
            employee_ids=emp_ids,
            effective_from=payload.effective_from,
            effective_to=payload.effective_to,
            notes=payload.notes,
        ),
        current_user=current_user,
        db=db,
    )


@shifts_router.get(
    "/{shift_id}",
    response_model=ShiftRead,
    summary="Get Shift Details",
)
def get_shift_detail(
    shift_id: uuid.UUID,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ShiftRead:
    shift = db.scalar(
        select(Shift).where(Shift.id == shift_id).options(selectinload(Shift.department))
    )
    if shift is None:
        raise NotFoundError("Shift not found.")
    cnt = int(
        db.scalar(
            select(func.count())
            .select_from(EmployeeShiftAssignment)
            .where(
                EmployeeShiftAssignment.shift_id == shift_id,
                EmployeeShiftAssignment.is_active.is_(True),
            )
        )
        or 0
    )
    return _to_shift_read(shift, cnt)


@shifts_router.put(
    "/{shift_id}",
    response_model=ShiftRead,
    summary="Update Shift (PUT)",
)
def put_shift(
    shift_id: uuid.UUID,
    payload: ShiftUpdate,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ShiftRead:
    return update_shift(shift_id=shift_id, payload=payload, _=current_user, db=db)


@shifts_router.patch(
    "/{shift_id}",
    response_model=ShiftRead,
    summary="Update Shift",
)
def update_shift(
    shift_id: uuid.UUID,
    payload: ShiftUpdate,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ShiftRead:
    try:
        shift = db.scalar(
            select(Shift).where(Shift.id == shift_id).options(selectinload(Shift.department))
        )
        if shift is None:
            raise NotFoundError("Shift not found.")

        if payload.name is not None:
            name = payload.name.strip()
            dup = db.scalar(
                select(Shift).where(
                    func.lower(Shift.name) == name.lower(),
                    Shift.id != shift_id,
                )
            )
            if dup is not None:
                raise ConflictError(
                    message=f"Shift '{name}' already exists.",
                    code="DUPLICATE_SHIFT_NAME",
                )
            shift.name = name

        if payload.shift_code is not None:
            sc = payload.shift_code.strip().upper()
            dup_c = db.scalar(
                select(Shift).where(
                    func.upper(Shift.shift_code) == sc,
                    Shift.id != shift_id,
                )
            )
            if dup_c is not None:
                raise ConflictError(f"Shift code '{sc}' already exists.")
            shift.shift_code = sc

        if payload.shift_type is not None:
            shift.shift_type = payload.shift_type
        if payload.is_flexible is not None:
            shift.is_flexible = payload.is_flexible
        if payload.start_time is not None:
            shift.start_time = payload.start_time
        if payload.end_time is not None:
            shift.end_time = payload.end_time
        if payload.is_overnight is not None:
            shift.is_overnight = payload.is_overnight
        elif payload.start_time is not None or payload.end_time is not None:
            shift.is_overnight = not shift.is_flexible and (shift.end_time <= shift.start_time)
        if payload.break_duration_minutes is not None:
            shift.break_duration_minutes = payload.break_duration_minutes
        if payload.grace_period_minutes is not None:
            shift.grace_period_minutes = payload.grace_period_minutes
        if payload.weekly_off_days is not None:
            shift.weekly_off_days = [d.lower() for d in payload.weekly_off_days]
        if "department_id" in payload.model_fields_set:
            shift.department_id = payload.department_id
        if payload.timezone is not None:
            shift.timezone = payload.timezone.strip()
        if payload.is_active is not None:
            shift.is_active = payload.is_active

        db.commit()
        shift = db.scalar(
            select(Shift).where(Shift.id == shift_id).options(selectinload(Shift.department))
        )
        assert shift is not None
        cnt = int(
            db.scalar(
                select(func.count())
                .select_from(EmployeeShiftAssignment)
                .where(
                    EmployeeShiftAssignment.shift_id == shift_id,
                    EmployeeShiftAssignment.is_active.is_(True),
                )
            )
            or 0
        )
    except (NotFoundError, ConflictError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error updating shift.",
            details=str(exc.__class__.__name__),
        ) from exc

    return _to_shift_read(shift, cnt)


@shifts_router.delete(
    "/{shift_id}",
    response_model=MessageResponse,
    summary="Delete Unused Shift",
)
def delete_shift(
    shift_id: uuid.UUID,
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> MessageResponse:
    shift = db.scalar(select(Shift).where(Shift.id == shift_id))
    if shift is None:
        raise NotFoundError("Shift not found.")
    active_cnt = int(
        db.scalar(
            select(func.count())
            .select_from(EmployeeShiftAssignment)
            .where(EmployeeShiftAssignment.shift_id == shift_id)
        )
        or 0
    )
    if active_cnt > 0:
        raise ConflictError(
            message="Cannot delete shift that has employee assignments. Deactivate it instead.",
            code="SHIFT_IN_USE",
        )
    name = shift.name
    db.delete(shift)
    db.commit()
    return MessageResponse(message=f"Shift '{name}' deleted.")


@shifts_router.post(
    "/{shift_id}/assign-employees",
    response_model=list[ShiftAssignmentRead],
    summary="Assign or Change Employee Shifts",
)
def assign_shift_to_employees(
    shift_id: uuid.UUID,
    payload: AssignShiftEmployeesRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[ShiftAssignmentRead]:
    try:
        shift = db.scalar(select(Shift).where(Shift.id == shift_id))
        if shift is None:
            raise NotFoundError("Shift not found.")

        employees = db.scalars(
            select(Employee)
            .where(Employee.id.in_(payload.employee_ids))
            .options(selectinload(Employee.department))
        ).all()
        if len(employees) != len(set(payload.employee_ids)):
            raise NotFoundError("One or more selected employees were not found.")

        db.execute(
            update(EmployeeShiftAssignment)
            .where(
                EmployeeShiftAssignment.employee_id.in_(payload.employee_ids),
                EmployeeShiftAssignment.is_active.is_(True),
            )
            .values(is_active=False)
        )

        created: list[EmployeeShiftAssignment] = []
        for emp in employees:
            assignment = EmployeeShiftAssignment(
                employee_id=emp.id,
                shift_id=shift.id,
                effective_from=payload.effective_from,
                effective_to=payload.effective_to,
                is_active=True,
                assigned_by_user_id=current_user.id,
                notes=payload.notes,
            )
            db.add(assignment)
            created.append(assignment)
            uid = _emp_user_id(db, emp)
            create_notification_once(
                db,
                recipient_user_id=uid,
                employee_id=emp.id,
                category=NotificationCategory.SHIFT_CHANGED,
                title="Shift Assignment Updated",
                message=f"Assigned to '{shift.name}' effective {payload.effective_from.isoformat()}.",
                dedup_key=f"shift:{emp.id}:{shift.id}:{payload.effective_from.isoformat()}",
            )

        record_attendance_audit(
            db,
            actor=current_user,
            action="shift_assigned",
            details=f"Assigned {len(employees)} employee(s) to shift '{shift.name}' from {payload.effective_from}",
        )
        db.commit()
        for a in created:
            db.refresh(a)
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error assigning shift.",
            details=str(exc.__class__.__name__),
        ) from exc

    emp_map = {e.id: e for e in employees}
    return [
        ShiftAssignmentRead(
            id=a.id,
            employee_id=a.employee_id,
            employee_name=f"{emp_map[a.employee_id].first_name} {emp_map[a.employee_id].last_name}".strip(),
            employee_code=emp_map[a.employee_id].employee_code,
            department_name=(
                emp_map[a.employee_id].department.name
                if emp_map[a.employee_id].department
                else "Unassigned"
            ),
            shift_id=shift.id,
            shift_name=shift.name,
            shift_code=shift.shift_code,
            shift_type=shift.shift_type,
            start_time=shift.start_time,
            end_time=shift.end_time,
            is_overnight=shift.is_overnight,
            is_flexible=shift.is_flexible,
            effective_from=a.effective_from,
            effective_to=a.effective_to,
            is_active=a.is_active,
            notes=a.notes,
        )
        for a in created
    ]
