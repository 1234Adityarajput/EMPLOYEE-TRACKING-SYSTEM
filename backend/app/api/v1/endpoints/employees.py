import csv
import io
import math
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import asc, desc, func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import require_roles
from app.core.exceptions import (
    AppException,
    ConflictError,
    DatabaseUnavailableError,
    NotFoundError,
)
from app.core.security import hash_password
from app.db.session import get_db
from app.models.department import Department
from app.models.employee import (
    Employee,
    EmploymentStatus,
    EmploymentType,
    WorkLocation,
)
from app.models.employee_device import (
    EmployeeDevice,
    EmployeeDeviceConnectionStatus,
    EmployeeDeviceRegistrationStatus,
)
from app.models.employee_work_config import EmployeeWorkConfiguration
from app.models.user import User, UserRole
from app.schemas.common import MessageResponse
from app.schemas.employee import (
    EmployeeCreate,
    EmployeeDetailRead,
    EmployeeDeviceAssignRequest,
    EmployeeDeviceRead,
    EmployeeKpiSummary,
    EmployeeListItem,
    EmployeeListResponse,
    EmployeeUpdate,
    WorkConfigurationRead,
)
from app.services.phase13_service import ensure_roles_and_permissions

router = APIRouter(prefix="/employees", tags=["Employees"])


def _to_employee_list_item(emp: Employee) -> EmployeeListItem:
    return EmployeeListItem(
        id=emp.id,
        employee_code=emp.employee_code,
        first_name=emp.first_name,
        last_name=emp.last_name,
        full_name=f"{emp.first_name} {emp.last_name}".strip(),
        profile_photo_url=emp.profile_photo_url,
        email=emp.email,
        phone_number=emp.phone_number,
        department_id=emp.department_id,
        department_name=emp.department.name if emp.department else "Unassigned",
        designation=emp.designation,
        employment_type=emp.employment_type,
        reporting_manager_id=emp.reporting_manager_id,
        reporting_manager_name=emp.reporting_manager_name,
        joining_date=emp.joining_date,
        work_location=emp.work_location,
        employment_status=emp.employment_status,
        login_email=emp.login_email,
        is_account_active=emp.is_account_active,
        devices_count=len(emp.devices) if emp.devices is not None else 0,
        created_at=emp.created_at,
        updated_at=emp.updated_at,
    )


def _to_employee_detail(emp: Employee) -> EmployeeDetailRead:
    base = _to_employee_list_item(emp)
    work_cfg = (
        WorkConfigurationRead.model_validate(emp.work_configuration)
        if emp.work_configuration is not None
        else None
    )
    devices = [
        EmployeeDeviceRead.model_validate(d)
        for d in sorted(emp.devices or [], key=lambda x: x.created_at, reverse=True)
    ]
    return EmployeeDetailRead(
        **base.model_dump(),
        work_configuration=work_cfg,
        devices=devices,
    )


def _apply_employee_filters(
    stmt,
    search: str | None,
    department_id: uuid.UUID | None,
    employment_type: EmploymentType | None,
    employment_status: EmploymentStatus | None,
    is_account_active: bool | None,
):
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Employee.first_name.ilike(pattern),
                Employee.last_name.ilike(pattern),
                (Employee.first_name + " " + Employee.last_name).ilike(pattern),
                Employee.employee_code.ilike(pattern),
                Employee.email.ilike(pattern),
                Employee.login_email.ilike(pattern),
                Employee.designation.ilike(pattern),
            )
        )
    if department_id is not None:
        stmt = stmt.where(Employee.department_id == department_id)
    if employment_type is not None:
        stmt = stmt.where(Employee.employment_type == employment_type)
    if employment_status is not None:
        stmt = stmt.where(Employee.employment_status == employment_status)
    if is_account_active is not None:
        stmt = stmt.where(Employee.is_account_active == is_account_active)
    return stmt


def _build_kpi_summary(db: Session) -> EmployeeKpiSummary:
    total = int(db.scalar(select(func.count()).select_from(Employee)) or 0)
    active = int(
        db.scalar(
            select(func.count())
            .select_from(Employee)
            .where(Employee.is_account_active.is_(True))
        )
        or 0
    )
    inactive = max(0, total - active)
    departments_count = int(
        db.scalar(select(func.count()).select_from(Department)) or 0
    )
    remote = int(
        db.scalar(
            select(func.count())
            .select_from(Employee)
            .where(Employee.work_location == WorkLocation.REMOTE)
        )
        or 0
    )
    return EmployeeKpiSummary(
        total_employees=total,
        active_employees=active,
        inactive_employees=inactive,
        departments_count=departments_count,
        remote_employees=remote,
    )


@router.get(
    "",
    response_model=EmployeeListResponse,
    summary="List Employees with Search, Filters, Sorting, and Pagination",
)
def list_employees(
    search: str | None = Query(default=None, max_length=120),
    department_id: uuid.UUID | None = Query(default=None),
    employment_type: EmploymentType | None = Query(default=None),
    employment_status: EmploymentStatus | None = Query(default=None),
    is_account_active: bool | None = Query(default=None),
    sort_by: str = Query(
        default="created_at",
        pattern="^(created_at|full_name|employee_code|joining_date|department|employment_status)$",
    ),
    sort_order: str = Query(default="desc", pattern="^(asc|desc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> EmployeeListResponse:
    try:
        base_stmt = (
            select(Employee)
            .join(Department, Employee.department_id == Department.id)
            .options(
                selectinload(Employee.department),
                selectinload(Employee.devices),
            )
        )
        filtered_stmt = _apply_employee_filters(
            base_stmt,
            search=search,
            department_id=department_id,
            employment_type=employment_type,
            employment_status=employment_status,
            is_account_active=is_account_active,
        )

        count_stmt = _apply_employee_filters(
            select(func.count()).select_from(Employee),
            search=search,
            department_id=department_id,
            employment_type=employment_type,
            employment_status=employment_status,
            is_account_active=is_account_active,
        )

        total = int(db.scalar(count_stmt) or 0)
        total_pages = max(1, math.ceil(total / page_size))
        offset = (page - 1) * page_size

        sort_dir = asc if sort_order == "asc" else desc
        sort_column_map = {
            "created_at": Employee.created_at,
            "full_name": Employee.first_name,
            "employee_code": Employee.employee_code,
            "joining_date": Employee.joining_date,
            "department": Department.name,
            "employment_status": Employee.employment_status,
        }
        order_col = sort_column_map.get(sort_by, Employee.created_at)

        rows = (
            db.scalars(
                filtered_stmt.order_by(sort_dir(order_col))
                .offset(offset)
                .limit(page_size)
            )
            .unique()
            .all()
        )
        summary = _build_kpi_summary(db)
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to query employees from database.",
            details=str(exc.__class__.__name__),
        ) from exc

    return EmployeeListResponse(
        items=[_to_employee_list_item(emp) for emp in rows],
        summary=summary,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get(
    "/export",
    summary="Export Filtered Employee Records as CSV",
)
def export_employees_csv(
    search: str | None = Query(default=None, max_length=120),
    department_id: uuid.UUID | None = Query(default=None),
    employment_type: EmploymentType | None = Query(default=None),
    employment_status: EmploymentStatus | None = Query(default=None),
    is_account_active: bool | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    try:
        stmt = select(Employee).options(
            selectinload(Employee.department),
            selectinload(Employee.work_configuration),
        )
        stmt = _apply_employee_filters(
            stmt,
            search=search,
            department_id=department_id,
            employment_type=employment_type,
            employment_status=employment_status,
            is_account_active=is_account_active,
        )
        employees = db.scalars(stmt.order_by(Employee.employee_code.asc())).all()
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to export employees from database.",
            details=str(exc.__class__.__name__),
        ) from exc

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "Employee ID",
            "First Name",
            "Last Name",
            "Email",
            "Phone",
            "Department",
            "Designation",
            "Employment Type",
            "Work Location",
            "Joining Date",
            "Employment Status",
            "Account Active",
            "Login Email",
            "Timezone",
            "Tracking Policy",
        ]
    )
    for emp in employees:
        writer.writerow(
            [
                emp.employee_code,
                emp.first_name,
                emp.last_name,
                emp.email,
                emp.phone_number or "",
                emp.department.name if emp.department else "",
                emp.designation,
                emp.employment_type.value,
                emp.work_location.value,
                emp.joining_date.isoformat(),
                emp.employment_status.value,
                "active" if emp.is_account_active else "inactive",
                emp.login_email,
                emp.work_configuration.timezone if emp.work_configuration else "UTC",
                (
                    emp.work_configuration.tracking_policy.value
                    if emp.work_configuration
                    else "standard"
                ),
            ]
        )

    buffer.seek(0)
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv",
        headers={
            "Content-Disposition": 'attachment; filename="workforce360-employees.csv"'
        },
    )


def _provision_employee_user(
    db: Session,
    *,
    login_email: str,
    full_name: str,
    password: str | None,
    department_id: uuid.UUID,
    is_active: bool,
    current_user: User | None = None,
    exclude_employee_id: uuid.UUID | None = None,
) -> User | None:
    """Resolve, create, or update the linked employee login account."""
    if current_user is not None:
        if password is not None:
            current_user.hashed_password = hash_password(password)
            current_user.password_updated_at = datetime.now(UTC)
            current_user.full_name = full_name
            current_user.is_active = is_active
        return current_user

    existing_user = db.scalar(select(User).where(User.email == login_email))
    if existing_user is not None:
        owner_stmt = select(Employee).where(Employee.user_id == existing_user.id)
        if exclude_employee_id is not None:
            owner_stmt = owner_stmt.where(Employee.id != exclude_employee_id)
        if db.scalar(owner_stmt):
            raise ConflictError(
                message=f"Login account '{login_email}' is already assigned to another employee.",
                code="DUPLICATE_LOGIN_ACCOUNT",
            )
        if password is not None:
            if existing_user.role != UserRole.EMPLOYEE:
                raise ConflictError(
                    message=f"Email '{login_email}' belongs to a privileged account.",
                    code="EMAIL_BELONGS_TO_PRIVILEGED_ACCOUNT",
                )
            existing_user.hashed_password = hash_password(password)
            existing_user.password_updated_at = datetime.now(UTC)
            existing_user.full_name = full_name
            existing_user.is_active = is_active
        return existing_user

    if password is None:
        return None

    roles, _ = ensure_roles_and_permissions(db)
    emp_role = next((r for r in roles if r.code == "employee"), None)
    dept_name = db.scalar(
        select(Department.name).where(Department.id == department_id)
    )
    new_user = User(
        email=login_email,
        full_name=full_name,
        hashed_password=hash_password(password),
        role=UserRole.EMPLOYEE,
        role_id=emp_role.id if emp_role else None,
        department=dept_name,
        is_active=is_active,
        password_updated_at=datetime.now(UTC),
    )
    db.add(new_user)
    db.flush()
    return new_user


@router.post(
    "",
    response_model=EmployeeDetailRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create New Employee",
)
def create_employee(
    payload: EmployeeCreate,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> EmployeeDetailRead:
    normalized_code = payload.employee_code.strip().upper()
    normalized_email = payload.email.lower()
    normalized_login = (payload.login_email or payload.email).lower()

    try:
        dept = db.scalar(
            select(Department).where(Department.id == payload.department_id)
        )
        if dept is None:
            raise NotFoundError("Selected department does not exist.")

        if db.scalar(
            select(Employee).where(
                func.lower(Employee.employee_code) == normalized_code.lower()
            )
        ):
            raise ConflictError(
                message=f"Employee ID '{normalized_code}' is already assigned.",
                code="DUPLICATE_EMPLOYEE_CODE",
            )

        if db.scalar(
            select(Employee).where(Employee.email == normalized_email)
        ):
            raise ConflictError(
                message=f"Email '{normalized_email}' is already registered.",
                code="DUPLICATE_EMAIL",
            )

        if db.scalar(
            select(Employee).where(Employee.login_email == normalized_login)
        ):
            raise ConflictError(
                message=f"Login email '{normalized_login}' is already in use.",
                code="DUPLICATE_LOGIN_EMAIL",
            )

        manager_name = (
            payload.reporting_manager_name.strip()
            if payload.reporting_manager_name
            else None
        )
        if payload.reporting_manager_id is not None:
            manager = db.scalar(
                select(Employee).where(Employee.id == payload.reporting_manager_id)
            )
            if manager is None:
                raise NotFoundError("Selected reporting manager does not exist.")
            if not manager_name:
                manager_name = f"{manager.first_name} {manager.last_name}".strip()

        full_name = f"{payload.first_name.strip()} {payload.last_name.strip()}".strip()
        linked_user = _provision_employee_user(
            db,
            login_email=normalized_login,
            full_name=full_name,
            password=payload.password,
            department_id=payload.department_id,
            is_active=payload.is_account_active,
        )

        employee = Employee(
            user_id=linked_user.id if linked_user else None,
            department_id=payload.department_id,
            employee_code=normalized_code,
            first_name=payload.first_name.strip(),
            last_name=payload.last_name.strip(),
            profile_photo_url=(
                payload.profile_photo_url.strip()
                if payload.profile_photo_url
                else None
            ),
            email=normalized_email,
            phone_number=payload.phone_number.strip() if payload.phone_number else None,
            designation=payload.designation.strip(),
            employment_type=payload.employment_type,
            reporting_manager_id=payload.reporting_manager_id,
            reporting_manager_name=manager_name,
            joining_date=payload.joining_date,
            work_location=payload.work_location,
            employment_status=(
                EmploymentStatus.INACTIVE
                if not payload.is_account_active
                else payload.employment_status
            ),
            login_email=normalized_login,
            is_account_active=payload.is_account_active,
        )
        db.add(employee)
        db.flush()

        work_cfg = EmployeeWorkConfiguration(
            employee_id=employee.id,
            work_schedule=payload.work_configuration.work_schedule.strip(),
            daily_working_hours=payload.work_configuration.daily_working_hours,
            timezone=payload.work_configuration.timezone.strip(),
            tracking_policy=payload.work_configuration.tracking_policy,
        )
        db.add(work_cfg)
        db.commit()

        created = db.scalar(
            select(Employee)
            .where(Employee.id == employee.id)
            .options(
                selectinload(Employee.department),
                selectinload(Employee.work_configuration),
                selectinload(Employee.devices),
            )
        )
    except (NotFoundError, ConflictError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error creating employee.",
            details=str(exc.__class__.__name__),
        ) from exc

    assert created is not None
    return _to_employee_detail(created)


@router.get(
    "/{employee_id}",
    response_model=EmployeeDetailRead,
    summary="Get Full Employee Profile",
)
def get_employee(
    employee_id: uuid.UUID,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> EmployeeDetailRead:
    try:
        emp = db.scalar(
            select(Employee)
            .where(Employee.id == employee_id)
            .options(
                selectinload(Employee.department),
                selectinload(Employee.work_configuration),
                selectinload(Employee.devices),
            )
        )
        if emp is None:
            raise NotFoundError("Employee not found.")
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Database error loading employee profile.",
            details=str(exc.__class__.__name__),
        ) from exc

    return _to_employee_detail(emp)


@router.patch(
    "/{employee_id}",
    response_model=EmployeeDetailRead,
    summary="Update Employee Profile & Work Configuration",
)
def update_employee(
    employee_id: uuid.UUID,
    payload: EmployeeUpdate,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> EmployeeDetailRead:
    try:
        emp = db.scalar(
            select(Employee)
            .where(Employee.id == employee_id)
            .options(
                selectinload(Employee.department),
                selectinload(Employee.work_configuration),
                selectinload(Employee.devices),
            )
        )
        if emp is None:
            raise NotFoundError("Employee not found.")

        if payload.employee_code is not None:
            code = payload.employee_code.strip().upper()
            if db.scalar(
                select(Employee).where(
                    func.lower(Employee.employee_code) == code.lower(),
                    Employee.id != employee_id,
                )
            ):
                raise ConflictError(
                    message=f"Employee ID '{code}' is already assigned.",
                    code="DUPLICATE_EMPLOYEE_CODE",
                )
            emp.employee_code = code

        if payload.email is not None:
            email = payload.email.lower()
            if db.scalar(
                select(Employee).where(
                    Employee.email == email,
                    Employee.id != employee_id,
                )
            ):
                raise ConflictError(
                    message=f"Email '{email}' is already registered.",
                    code="DUPLICATE_EMAIL",
                )
            emp.email = email

        if payload.login_email is not None:
            login_email = payload.login_email.lower()
            if db.scalar(
                select(Employee).where(
                    Employee.login_email == login_email,
                    Employee.id != employee_id,
                )
            ):
                raise ConflictError(
                    message=f"Login email '{login_email}' is already in use.",
                    code="DUPLICATE_LOGIN_EMAIL",
                )
            if emp.user is not None and emp.user.email != login_email:
                other_user = db.scalar(
                    select(User).where(User.email == login_email, User.id != emp.user.id)
                )
                if other_user is not None:
                    raise ConflictError(
                        message=f"Login email '{login_email}' is already in use.",
                        code="DUPLICATE_LOGIN_EMAIL",
                    )
                emp.user.email = login_email
            emp.login_email = login_email

        if payload.department_id is not None:
            dept = db.scalar(
                select(Department).where(Department.id == payload.department_id)
            )
            if dept is None:
                raise NotFoundError("Selected department does not exist.")
            emp.department_id = payload.department_id

        if payload.first_name is not None:
            emp.first_name = payload.first_name.strip()
        if payload.last_name is not None:
            emp.last_name = payload.last_name.strip()
        if payload.profile_photo_url is not None:
            emp.profile_photo_url = payload.profile_photo_url.strip() or None
        if payload.phone_number is not None:
            emp.phone_number = payload.phone_number.strip() or None
        if payload.designation is not None:
            emp.designation = payload.designation.strip()
        if payload.employment_type is not None:
            emp.employment_type = payload.employment_type
        if payload.reporting_manager_id is not None:
            if payload.reporting_manager_id == employee_id:
                raise AppException(
                    message="An employee cannot be their own reporting manager.",
                    code="INVALID_MANAGER",
                )
            manager = db.scalar(
                select(Employee).where(Employee.id == payload.reporting_manager_id)
            )
            if manager is None:
                raise NotFoundError("Selected reporting manager does not exist.")
            emp.reporting_manager_id = payload.reporting_manager_id
            if payload.reporting_manager_name is None:
                emp.reporting_manager_name = (
                    f"{manager.first_name} {manager.last_name}".strip()
                )
        if payload.reporting_manager_name is not None:
            emp.reporting_manager_name = payload.reporting_manager_name.strip() or None
        if payload.joining_date is not None:
            emp.joining_date = payload.joining_date
        if payload.work_location is not None:
            emp.work_location = payload.work_location
        if payload.employment_status is not None:
            emp.employment_status = payload.employment_status
        if payload.is_account_active is not None:
            emp.is_account_active = payload.is_account_active
            if emp.user is not None:
                emp.user.is_active = payload.is_account_active

        if payload.password is not None:
            full_name = f"{emp.first_name} {emp.last_name}".strip()
            linked_user = _provision_employee_user(
                db,
                login_email=emp.login_email,
                full_name=full_name,
                password=payload.password,
                department_id=emp.department_id,
                is_active=emp.is_account_active,
                current_user=emp.user,
                exclude_employee_id=employee_id,
            )
            if linked_user is not None and emp.user_id != linked_user.id:
                emp.user_id = linked_user.id

        if payload.work_configuration is not None:
            if emp.work_configuration is None:
                emp.work_configuration = EmployeeWorkConfiguration(
                    employee_id=emp.id,
                    work_schedule=payload.work_configuration.work_schedule.strip(),
                    daily_working_hours=payload.work_configuration.daily_working_hours,
                    timezone=payload.work_configuration.timezone.strip(),
                    tracking_policy=payload.work_configuration.tracking_policy,
                )
            else:
                emp.work_configuration.work_schedule = (
                    payload.work_configuration.work_schedule.strip()
                )
                emp.work_configuration.daily_working_hours = (
                    payload.work_configuration.daily_working_hours
                )
                emp.work_configuration.timezone = (
                    payload.work_configuration.timezone.strip()
                )
                emp.work_configuration.tracking_policy = (
                    payload.work_configuration.tracking_policy
                )

        db.commit()
        db.refresh(emp)
        updated = db.scalar(
            select(Employee)
            .where(Employee.id == emp.id)
            .options(
                selectinload(Employee.department),
                selectinload(Employee.work_configuration),
                selectinload(Employee.devices),
            )
        )
    except (NotFoundError, ConflictError, AppException):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error updating employee.",
            details=str(exc.__class__.__name__),
        ) from exc

    assert updated is not None
    return _to_employee_detail(updated)


@router.post(
    "/{employee_id}/deactivate",
    response_model=EmployeeDetailRead,
    summary="Deactivate Employee Account",
)
def deactivate_employee(
    employee_id: uuid.UUID,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> EmployeeDetailRead:
    try:
        emp = db.scalar(
            select(Employee)
            .where(Employee.id == employee_id)
            .options(
                selectinload(Employee.department),
                selectinload(Employee.work_configuration),
                selectinload(Employee.devices),
                selectinload(Employee.user),
            )
        )
        if emp is None:
            raise NotFoundError("Employee not found.")

        emp.is_account_active = False
        emp.employment_status = EmploymentStatus.INACTIVE
        if emp.user is not None:
            emp.user.is_active = False

        db.commit()
        db.refresh(emp)
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error deactivating employee.",
            details=str(exc.__class__.__name__),
        ) from exc

    return _to_employee_detail(emp)


@router.post(
    "/{employee_id}/reactivate",
    response_model=EmployeeDetailRead,
    summary="Reactivate Employee Account",
)
def reactivate_employee(
    employee_id: uuid.UUID,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> EmployeeDetailRead:
    try:
        emp = db.scalar(
            select(Employee)
            .where(Employee.id == employee_id)
            .options(
                selectinload(Employee.department),
                selectinload(Employee.work_configuration),
                selectinload(Employee.devices),
                selectinload(Employee.user),
            )
        )
        if emp is None:
            raise NotFoundError("Employee not found.")

        emp.is_account_active = True
        emp.employment_status = EmploymentStatus.ACTIVE
        if emp.user is not None:
            emp.user.is_active = True

        db.commit()
        db.refresh(emp)
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error reactivating employee.",
            details=str(exc.__class__.__name__),
        ) from exc

    return _to_employee_detail(emp)


@router.delete(
    "/{employee_id}",
    response_model=MessageResponse,
    summary="Delete Employee Record (Admin Only)",
)
def delete_employee(
    employee_id: uuid.UUID,
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> MessageResponse:
    try:
        emp = db.scalar(select(Employee).where(Employee.id == employee_id))
        if emp is None:
            raise NotFoundError("Employee not found.")
        code = emp.employee_code
        db.delete(emp)
        db.commit()
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error deleting employee.",
            details=str(exc.__class__.__name__),
        ) from exc

    return MessageResponse(message=f"Employee '{code}' deleted.")


@router.get(
    "/{employee_id}/devices",
    response_model=list[EmployeeDeviceRead],
    summary="List Assigned Devices for Employee",
)
def list_employee_devices(
    employee_id: uuid.UUID,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[EmployeeDeviceRead]:
    try:
        emp_exists = db.scalar(select(Employee.id).where(Employee.id == employee_id))
        if emp_exists is None:
            raise NotFoundError("Employee not found.")
        devices = db.scalars(
            select(EmployeeDevice)
            .where(EmployeeDevice.employee_id == employee_id)
            .order_by(EmployeeDevice.created_at.desc())
        ).all()
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Database error loading employee devices.",
            details=str(exc.__class__.__name__),
        ) from exc

    return [EmployeeDeviceRead.model_validate(d) for d in devices]


@router.post(
    "/{employee_id}/devices",
    response_model=EmployeeDeviceRead,
    status_code=status.HTTP_201_CREATED,
    summary="Assign Device to Employee",
)
def assign_employee_device(
    employee_id: uuid.UUID,
    payload: EmployeeDeviceAssignRequest,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> EmployeeDeviceRead:
    normalized_identifier = payload.device_identifier.strip().upper()
    try:
        emp = db.scalar(select(Employee).where(Employee.id == employee_id))
        if emp is None:
            raise NotFoundError("Employee not found.")

        existing = db.scalar(
            select(EmployeeDevice).where(
                func.lower(EmployeeDevice.device_identifier)
                == normalized_identifier.lower()
            )
        )
        if existing is not None:
            raise ConflictError(
                message=f"Device ID '{normalized_identifier}' is already registered.",
                code="DUPLICATE_DEVICE_IDENTIFIER",
            )

        device = EmployeeDevice(
            employee_id=employee_id,
            device_name=payload.device_name.strip(),
            device_identifier=normalized_identifier,
            os_name=payload.os_name.strip(),
            os_version=payload.os_version.strip() if payload.os_version else None,
            agent_version=payload.agent_version.strip(),
            last_seen_at=datetime.now(UTC),
            connection_status=EmployeeDeviceConnectionStatus.OFFLINE,
            registration_status=EmployeeDeviceRegistrationStatus.ACTIVE,
            is_demo=False,
        )
        db.add(device)
        db.commit()
        db.refresh(device)
    except (NotFoundError, ConflictError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error assigning device.",
            details=str(exc.__class__.__name__),
        ) from exc

    return EmployeeDeviceRead.model_validate(device)


@router.get(
    "/{employee_id}/devices/{device_id}",
    response_model=EmployeeDeviceRead,
    summary="Get Assigned Device Details",
)
def get_employee_device(
    employee_id: uuid.UUID,
    device_id: uuid.UUID,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> EmployeeDeviceRead:
    try:
        device = db.scalar(
            select(EmployeeDevice).where(
                EmployeeDevice.id == device_id,
                EmployeeDevice.employee_id == employee_id,
            )
        )
        if device is None:
            raise NotFoundError("Assigned device not found.")
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Database error loading device details.",
            details=str(exc.__class__.__name__),
        ) from exc

    return EmployeeDeviceRead.model_validate(device)


@router.post(
    "/{employee_id}/devices/{device_id}/revoke",
    response_model=EmployeeDeviceRead,
    summary="Revoke Employee Device Registration",
)
def revoke_employee_device(
    employee_id: uuid.UUID,
    device_id: uuid.UUID,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> EmployeeDeviceRead:
    try:
        device = db.scalar(
            select(EmployeeDevice).where(
                EmployeeDevice.id == device_id,
                EmployeeDevice.employee_id == employee_id,
            )
        )
        if device is None:
            raise NotFoundError("Assigned device not found.")

        device.registration_status = EmployeeDeviceRegistrationStatus.REVOKED
        device.connection_status = EmployeeDeviceConnectionStatus.OFFLINE
        db.commit()
        db.refresh(device)
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error revoking device.",
            details=str(exc.__class__.__name__),
        ) from exc

    return EmployeeDeviceRead.model_validate(device)
