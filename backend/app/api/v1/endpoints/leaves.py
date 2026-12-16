import math
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import require_roles
from app.core.exceptions import (
    AppException,
    DatabaseUnavailableError,
    NotFoundError,
)
from app.db.session import get_db
from app.models.attendance import (
    LeaveApprovalStatus,
    LeaveRequest,
    LeaveType,
)
from app.models.employee import Employee
from app.models.user import User, UserRole
from app.schemas.attendance import (
    LeaveDecisionRequest,
    LeaveListResponse,
    LeaveRequestCreate,
    LeaveRequestRead,
)
from app.services.attendance_calculator import recalculate_attendance_for_employee_date

router = APIRouter(prefix="/leaves", tags=["Leaves"])


def _to_leave_read(leave: LeaveRequest) -> LeaveRequestRead:
    emp = leave.employee
    dept = emp.department if emp else None
    return LeaveRequestRead(
        id=leave.id,
        employee_id=leave.employee_id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip() if emp else "Unknown",
        employee_code=emp.employee_code if emp else "—",
        department_name=dept.name if dept else "Unassigned",
        leave_type=leave.leave_type,
        start_date=leave.start_date,
        end_date=leave.end_date,
        number_of_days=leave.number_of_days,
        reason=leave.reason,
        request_date=leave.request_date,
        approval_status=leave.approval_status,
        admin_comments=leave.admin_comments,
        reviewed_at=leave.reviewed_at,
        created_at=leave.created_at,
        updated_at=leave.updated_at,
    )


@router.get(
    "",
    response_model=LeaveListResponse,
    summary="List Leave Requests with Search and Filters",
)
def list_leaves(
    search: str | None = Query(default=None, max_length=120),
    approval_status: LeaveApprovalStatus | None = Query(default=None),
    leave_type: LeaveType | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> LeaveListResponse:
    try:
        stmt = (
            select(LeaveRequest)
            .join(Employee, LeaveRequest.employee_id == Employee.id)
            .options(
                selectinload(LeaveRequest.employee).selectinload(Employee.department)
            )
        )
        count_stmt = (
            select(func.count())
            .select_from(LeaveRequest)
            .join(Employee, LeaveRequest.employee_id == Employee.id)
        )

        if search and search.strip():
            pattern = f"%{search.strip()}%"
            cond = or_(
                Employee.first_name.ilike(pattern),
                Employee.last_name.ilike(pattern),
                (Employee.first_name + " " + Employee.last_name).ilike(pattern),
                Employee.employee_code.ilike(pattern),
            )
            stmt = stmt.where(cond)
            count_stmt = count_stmt.where(cond)

        if approval_status is not None:
            stmt = stmt.where(LeaveRequest.approval_status == approval_status)
            count_stmt = count_stmt.where(
                LeaveRequest.approval_status == approval_status
            )
        if leave_type is not None:
            stmt = stmt.where(LeaveRequest.leave_type == leave_type)
            count_stmt = count_stmt.where(LeaveRequest.leave_type == leave_type)
        if employee_id is not None:
            stmt = stmt.where(LeaveRequest.employee_id == employee_id)
            count_stmt = count_stmt.where(LeaveRequest.employee_id == employee_id)

        total = int(db.scalar(count_stmt) or 0)
        total_pages = max(1, math.ceil(total / page_size))
        offset = (page - 1) * page_size

        rows = (
            db.scalars(
                stmt.order_by(LeaveRequest.created_at.desc())
                .offset(offset)
                .limit(page_size)
            )
            .unique()
            .all()
        )
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to query leave requests.",
            details=str(exc.__class__.__name__),
        ) from exc

    return LeaveListResponse(
        items=[_to_leave_read(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.post(
    "",
    response_model=LeaveRequestRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create Leave Request",
)
def create_leave_request(
    payload: LeaveRequestCreate,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> LeaveRequestRead:
    if payload.end_date < payload.start_date:
        raise AppException(
            message="End date cannot be earlier than start date.",
            code="INVALID_LEAVE_RANGE",
        )

    num_days = float((payload.end_date - payload.start_date).days + 1)

    try:
        emp = db.scalar(
            select(Employee)
            .where(Employee.id == payload.employee_id)
            .options(selectinload(Employee.department))
        )
        if emp is None:
            raise NotFoundError("Employee not found.")

        leave = LeaveRequest(
            employee_id=emp.id,
            leave_type=payload.leave_type,
            start_date=payload.start_date,
            end_date=payload.end_date,
            number_of_days=num_days,
            reason=payload.reason.strip(),
            request_date=datetime.now(UTC).date(),
            approval_status=LeaveApprovalStatus.PENDING,
        )
        db.add(leave)
        db.commit()
        leave = db.scalar(
            select(LeaveRequest)
            .where(LeaveRequest.id == leave.id)
            .options(
                selectinload(LeaveRequest.employee).selectinload(Employee.department)
            )
        )
    except (NotFoundError, AppException):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error creating leave request.",
            details=str(exc.__class__.__name__),
        ) from exc

    assert leave is not None
    return _to_leave_read(leave)


@router.post(
    "/{leave_id}/approve",
    response_model=LeaveRequestRead,
    summary="Approve Leave Request and Sync Attendance",
)
def approve_leave_request(
    leave_id: uuid.UUID,
    payload: LeaveDecisionRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> LeaveRequestRead:
    try:
        leave = db.scalar(
            select(LeaveRequest)
            .where(LeaveRequest.id == leave_id)
            .options(
                selectinload(LeaveRequest.employee).selectinload(Employee.department),
                selectinload(LeaveRequest.employee).selectinload(
                    Employee.work_configuration
                ),
            )
        )
        if leave is None:
            raise NotFoundError("Leave request not found.")

        leave.approval_status = LeaveApprovalStatus.APPROVED
        leave.admin_comments = (
            payload.admin_comments.strip() if payload.admin_comments else None
        )
        leave.reviewed_by_user_id = current_user.id
        leave.reviewed_at = datetime.now(UTC)
        db.flush()

        # Sync attendance records for approved leave dates
        cursor = leave.start_date
        while cursor <= leave.end_date:
            recalculate_attendance_for_employee_date(db, leave.employee, cursor)
            cursor += timedelta(days=1)

        db.commit()
        db.refresh(leave)
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error approving leave request.",
            details=str(exc.__class__.__name__),
        ) from exc

    return _to_leave_read(leave)


@router.post(
    "/{leave_id}/reject",
    response_model=LeaveRequestRead,
    summary="Reject Leave Request",
)
def reject_leave_request(
    leave_id: uuid.UUID,
    payload: LeaveDecisionRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> LeaveRequestRead:
    try:
        leave = db.scalar(
            select(LeaveRequest)
            .where(LeaveRequest.id == leave_id)
            .options(
                selectinload(LeaveRequest.employee).selectinload(Employee.department),
                selectinload(LeaveRequest.employee).selectinload(
                    Employee.work_configuration
                ),
            )
        )
        if leave is None:
            raise NotFoundError("Leave request not found.")

        was_approved = leave.approval_status == LeaveApprovalStatus.APPROVED
        leave.approval_status = LeaveApprovalStatus.REJECTED
        leave.admin_comments = (
            payload.admin_comments.strip() if payload.admin_comments else None
        )
        leave.reviewed_by_user_id = current_user.id
        leave.reviewed_at = datetime.now(UTC)
        db.flush()

        if was_approved:
            cursor = leave.start_date
            while cursor <= leave.end_date:
                recalculate_attendance_for_employee_date(db, leave.employee, cursor)
                cursor += timedelta(days=1)

        db.commit()
        db.refresh(leave)
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error rejecting leave request.",
            details=str(exc.__class__.__name__),
        ) from exc

    return _to_leave_read(leave)
