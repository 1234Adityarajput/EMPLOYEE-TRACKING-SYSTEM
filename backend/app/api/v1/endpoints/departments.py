import math
import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.exceptions import (
    AppException,
    ConflictError,
    DatabaseUnavailableError,
    NotFoundError,
)
from app.db.session import get_db
from app.models.department import Department, DepartmentStatus
from app.models.employee import Employee
from app.models.user import User, UserRole
from app.schemas.common import MessageResponse
from app.schemas.department import (
    DepartmentCreate,
    DepartmentListResponse,
    DepartmentRead,
    DepartmentUpdate,
)

router = APIRouter(prefix="/departments", tags=["Departments"])


def _to_department_read(dept: Department, employee_count: int) -> DepartmentRead:
    return DepartmentRead(
        id=dept.id,
        name=dept.name,
        description=dept.description,
        head_name=dept.head_name,
        status=dept.status,
        employee_count=employee_count,
        created_at=dept.created_at,
        updated_at=dept.updated_at,
    )


@router.get(
    "",
    response_model=DepartmentListResponse,
    summary="List Departments with Employee Counts",
)
def list_departments(
    search: str | None = Query(default=None, max_length=120),
    status_filter: DepartmentStatus | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> DepartmentListResponse:
    try:
        emp_counts_sub = (
            select(
                Employee.department_id.label("dept_id"),
                func.count(Employee.id).label("emp_count"),
            )
            .group_by(Employee.department_id)
            .subquery()
        )

        stmt = select(
            Department,
            func.coalesce(emp_counts_sub.c.emp_count, 0).label("employee_count"),
        ).outerjoin(emp_counts_sub, Department.id == emp_counts_sub.c.dept_id)

        count_stmt = select(func.count()).select_from(Department)

        if search and search.strip():
            pattern = f"%{search.strip()}%"
            filter_cond = Department.name.ilike(pattern) | Department.head_name.ilike(
                pattern
            )
            stmt = stmt.where(filter_cond)
            count_stmt = count_stmt.where(filter_cond)

        if status_filter is not None:
            stmt = stmt.where(Department.status == status_filter)
            count_stmt = count_stmt.where(Department.status == status_filter)

        total = int(db.scalar(count_stmt) or 0)
        total_pages = max(1, math.ceil(total / page_size))
        offset = (page - 1) * page_size

        rows = db.execute(
            stmt.order_by(Department.name.asc()).offset(offset).limit(page_size)
        ).all()
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to query departments from database.",
            details=str(exc.__class__.__name__),
        ) from exc

    return DepartmentListResponse(
        items=[_to_department_read(row[0], int(row[1])) for row in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.post(
    "",
    response_model=DepartmentRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create Department",
)
def create_department(
    payload: DepartmentCreate,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> DepartmentRead:
    normalized_name = payload.name.strip()
    try:
        existing = db.scalar(
            select(Department).where(
                func.lower(Department.name) == normalized_name.lower()
            )
        )
        if existing is not None:
            raise ConflictError(
                message=f"Department '{normalized_name}' already exists.",
                code="DUPLICATE_DEPARTMENT_NAME",
            )

        dept = Department(
            name=normalized_name,
            description=payload.description.strip() if payload.description else None,
            head_name=payload.head_name.strip() if payload.head_name else None,
            status=payload.status,
        )
        db.add(dept)
        db.commit()
        db.refresh(dept)
    except ConflictError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error creating department.",
            details=str(exc.__class__.__name__),
        ) from exc

    return _to_department_read(dept, 0)


@router.get(
    "/{department_id}",
    response_model=DepartmentRead,
    summary="Get Department Details",
)
def get_department(
    department_id: uuid.UUID,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> DepartmentRead:
    try:
        dept = db.scalar(select(Department).where(Department.id == department_id))
        if dept is None:
            raise NotFoundError("Department not found.")
        emp_count = int(
            db.scalar(
                select(func.count())
                .select_from(Employee)
                .where(Employee.department_id == department_id)
            )
            or 0
        )
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Database error retrieving department.",
            details=str(exc.__class__.__name__),
        ) from exc

    return _to_department_read(dept, emp_count)


@router.patch(
    "/{department_id}",
    response_model=DepartmentRead,
    summary="Update Department",
)
def update_department(
    department_id: uuid.UUID,
    payload: DepartmentUpdate,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> DepartmentRead:
    try:
        dept = db.scalar(select(Department).where(Department.id == department_id))
        if dept is None:
            raise NotFoundError("Department not found.")

        if payload.name is not None:
            normalized_name = payload.name.strip()
            duplicate = db.scalar(
                select(Department).where(
                    func.lower(Department.name) == normalized_name.lower(),
                    Department.id != department_id,
                )
            )
            if duplicate is not None:
                raise ConflictError(
                    message=f"Department '{normalized_name}' already exists.",
                    code="DUPLICATE_DEPARTMENT_NAME",
                )
            dept.name = normalized_name

        if payload.description is not None:
            dept.description = payload.description.strip() or None
        if payload.head_name is not None:
            dept.head_name = payload.head_name.strip() or None
        if payload.status is not None:
            dept.status = payload.status

        db.commit()
        db.refresh(dept)
        emp_count = int(
            db.scalar(
                select(func.count())
                .select_from(Employee)
                .where(Employee.department_id == department_id)
            )
            or 0
        )
    except (NotFoundError, ConflictError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error updating department.",
            details=str(exc.__class__.__name__),
        ) from exc

    return _to_department_read(dept, emp_count)


@router.delete(
    "/{department_id}",
    response_model=MessageResponse,
    summary="Delete Department (with Employee Reassignment Protection)",
)
def delete_department(
    department_id: uuid.UUID,
    reassign_to_department_id: uuid.UUID | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> MessageResponse:
    try:
        dept = db.scalar(select(Department).where(Department.id == department_id))
        if dept is None:
            raise NotFoundError("Department not found.")

        assigned_count = int(
            db.scalar(
                select(func.count())
                .select_from(Employee)
                .where(Employee.department_id == department_id)
            )
            or 0
        )

        if assigned_count > 0:
            if reassign_to_department_id is None:
                raise ConflictError(
                    message=(
                        f"Cannot delete '{dept.name}' because {assigned_count} "
                        "employee(s) are still assigned. Reassign employees first."
                    ),
                    code="DEPARTMENT_HAS_EMPLOYEES",
                    details={"assigned_employees": assigned_count},
                )
            if reassign_to_department_id == department_id:
                raise AppException(
                    message="Reassignment target department must be different.",
                    code="INVALID_REASSIGNMENT_TARGET",
                )
            target_dept = db.scalar(
                select(Department).where(Department.id == reassign_to_department_id)
            )
            if target_dept is None:
                raise NotFoundError("Target reassignment department not found.")

            db.execute(
                update(Employee)
                .where(Employee.department_id == department_id)
                .values(department_id=reassign_to_department_id)
            )

        db.delete(dept)
        db.commit()
    except (NotFoundError, ConflictError, AppException):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error deleting department.",
            details=str(exc.__class__.__name__),
        ) from exc

    return MessageResponse(message=f"Department '{dept.name}' deleted.")
