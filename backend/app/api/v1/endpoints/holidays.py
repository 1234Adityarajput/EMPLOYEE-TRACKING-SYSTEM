import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user, require_roles
from app.core.exceptions import DatabaseUnavailableError, NotFoundError
from app.db.session import get_db
from app.models.attendance import Holiday, HolidayType
from app.models.department import Department
from app.models.user import User, UserRole
from app.schemas.attendance import HolidayCreate, HolidayRead, HolidayUpdate
from app.schemas.common import MessageResponse

router = APIRouter(prefix="/holidays", tags=["Holidays"])


def _to_holiday_read(hol: Holiday) -> HolidayRead:
    return HolidayRead(
        id=hol.id,
        name=hol.name,
        holiday_date=hol.holiday_date,
        description=hol.description,
        holiday_type=hol.holiday_type,
        department_id=hol.department_id,
        department_name=hol.department.name if hol.department else "All Departments",
        applicable_employee_ids=hol.applicable_employee_ids,
        created_at=hol.created_at,
        updated_at=hol.updated_at,
    )


@router.get(
    "",
    response_model=list[HolidayRead],
    summary="List Holidays",
)
def list_holidays(
    year: int | None = Query(default=None, ge=2020, le=2100),
    month: int | None = Query(default=None, ge=1, le=12),
    holiday_type: HolidayType | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[HolidayRead]:
    try:
        stmt = select(Holiday).options(selectinload(Holiday.department))
        if year is not None and month is not None:
            start = date(year, month, 1)
            end = (
                date(year + 1, 1, 1)
                if month == 12
                else date(year, month + 1, 1)
            )
            stmt = stmt.where(
                Holiday.holiday_date >= start,
                Holiday.holiday_date < end,
            )
        elif year is not None:
            stmt = stmt.where(
                Holiday.holiday_date >= date(year, 1, 1),
                Holiday.holiday_date <= date(year, 12, 31),
            )
        if holiday_type is not None:
            stmt = stmt.where(Holiday.holiday_type == holiday_type)
        if department_id is not None:
            stmt = stmt.where(Holiday.department_id == department_id)

        rows = db.scalars(stmt.order_by(Holiday.holiday_date.asc())).all()
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to query holidays.",
            details=str(exc.__class__.__name__),
        ) from exc

    return [_to_holiday_read(h) for h in rows]


@router.post(
    "",
    response_model=HolidayRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create Holiday",
)
def create_holiday(
    payload: HolidayCreate,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> HolidayRead:
    try:
        if payload.department_id is not None:
            dept = db.scalar(
                select(Department).where(Department.id == payload.department_id)
            )
            if dept is None:
                raise NotFoundError("Selected department not found.")

        hol = Holiday(
            name=payload.name.strip(),
            holiday_date=payload.holiday_date,
            description=payload.description.strip() if payload.description else None,
            holiday_type=payload.holiday_type,
            department_id=payload.department_id,
            applicable_employee_ids=(
                [str(eid) for eid in payload.applicable_employee_ids]
                if payload.applicable_employee_ids
                else None
            ),
        )
        db.add(hol)
        db.commit()
        hol = db.scalar(
            select(Holiday)
            .where(Holiday.id == hol.id)
            .options(selectinload(Holiday.department))
        )
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error creating holiday.",
            details=str(exc.__class__.__name__),
        ) from exc

    assert hol is not None
    return _to_holiday_read(hol)


@router.put(
    "/{holiday_id}",
    response_model=HolidayRead,
    summary="Update Holiday (PUT)",
)
def put_holiday(
    holiday_id: uuid.UUID,
    payload: HolidayUpdate,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> HolidayRead:
    return update_holiday(holiday_id=holiday_id, payload=payload, _=current_user, db=db)


@router.patch(
    "/{holiday_id}",
    response_model=HolidayRead,
    summary="Update Holiday",
)
def update_holiday(
    holiday_id: uuid.UUID,
    payload: HolidayUpdate,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> HolidayRead:
    try:
        hol = db.scalar(
            select(Holiday)
            .where(Holiday.id == holiday_id)
            .options(selectinload(Holiday.department))
        )
        if hol is None:
            raise NotFoundError("Holiday not found.")

        if payload.name is not None:
            hol.name = payload.name.strip()
        if payload.holiday_date is not None:
            hol.holiday_date = payload.holiday_date
        if payload.description is not None:
            hol.description = payload.description.strip() or None
        if payload.holiday_type is not None:
            hol.holiday_type = payload.holiday_type
        if "department_id" in payload.model_fields_set:
            if payload.department_id is not None:
                dept = db.scalar(
                    select(Department).where(Department.id == payload.department_id)
                )
                if dept is None:
                    raise NotFoundError("Selected department not found.")
            hol.department_id = payload.department_id
        if "applicable_employee_ids" in payload.model_fields_set:
            hol.applicable_employee_ids = (
                [str(eid) for eid in payload.applicable_employee_ids]
                if payload.applicable_employee_ids
                else None
            )

        db.commit()
        hol = db.scalar(
            select(Holiday)
            .where(Holiday.id == holiday_id)
            .options(selectinload(Holiday.department))
        )
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error updating holiday.",
            details=str(exc.__class__.__name__),
        ) from exc

    assert hol is not None
    return _to_holiday_read(hol)


@router.delete(
    "/{holiday_id}",
    response_model=MessageResponse,
    summary="Delete Holiday",
)
def delete_holiday(
    holiday_id: uuid.UUID,
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> MessageResponse:
    try:
        hol = db.scalar(select(Holiday).where(Holiday.id == holiday_id))
        if hol is None:
            raise NotFoundError("Holiday not found.")
        name = hol.name
        db.delete(hol)
        db.commit()
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error deleting holiday.",
            details=str(exc.__class__.__name__),
        ) from exc

    return MessageResponse(message=f"Holiday '{name}' deleted.")
