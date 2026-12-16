import math
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user
from app.core.exceptions import (
    AuthorizationError,
    ConflictError,
    DatabaseUnavailableError,
    NotFoundError,
)
from app.db.session import get_db
from app.models.agent_tracking import BreakType, WorkBreak
from app.models.employee import Employee
from app.models.employee_device import EmployeeDeviceConnectionStatus
from app.models.monitoring import (
    ActivityEvent,
    ActivityEventType,
    LiveWorkStatus,
)
from app.models.user import User, UserRole
from app.models.work_session import SessionStatus, WorkSession
from app.schemas.agent_tracking import WorkBreakRead
from app.schemas.monitoring import (
    SessionActionRequest,
    SessionHistoryResponse,
    SessionStartRequest,
    WorkSessionRead,
)
from app.services.attendance_calculator import recalculate_attendance_for_employee_date
from app.services.monitoring_service import (
    build_live_board_item,
    build_session_read,
    ensure_utc,
    get_or_create_live_status,
    resolve_active_device,
    resolve_employee_for_user,
    ws_manager,
)

router = APIRouter(prefix="/sessions", tags=["Work Sessions"])


def _get_target_session(
    db: Session,
    employee: Employee,
    session_id: uuid.UUID | None,
) -> WorkSession:
    if session_id is not None:
        ws = db.scalar(
            select(WorkSession)
            .where(WorkSession.id == session_id)
            .options(
                selectinload(WorkSession.employee).selectinload(Employee.department),
                selectinload(WorkSession.employee_device),
            )
        )
        if ws is None:
            raise NotFoundError("Work session not found.")
        if ws.employee_id != employee.id:
            raise AuthorizationError(
                "Unauthorized cross-employee work session access."
            )
        return ws

    ws = db.scalar(
        select(WorkSession)
        .where(
            WorkSession.employee_id == employee.id,
            WorkSession.status.in_([SessionStatus.ACTIVE, SessionStatus.ON_BREAK]),
        )
        .options(
            selectinload(WorkSession.employee).selectinload(Employee.department),
            selectinload(WorkSession.employee_device),
        )
        .order_by(WorkSession.started_at.desc())
    )
    if ws is None:
        raise NotFoundError("No active work session found for this employee.")
    return ws


@router.post(
    "/start",
    response_model=WorkSessionRead,
    status_code=status.HTTP_201_CREATED,
    summary="Start Employee Work Session",
)
async def start_work_session(
    payload: SessionStartRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkSessionRead:
    now = datetime.now(UTC)
    try:
        employee = resolve_employee_for_user(db, current_user)
        device = resolve_active_device(
            db,
            employee,
            device_id=payload.device_id,
            device_identifier=payload.device_identifier,
        )

        existing_active = db.scalar(
            select(WorkSession).where(
                WorkSession.employee_id == employee.id,
                WorkSession.status.in_(
                    [SessionStatus.ACTIVE, SessionStatus.ON_BREAK]
                ),
            )
        )
        if existing_active is not None:
            raise ConflictError(
                message="An active or paused work session is already running.",
                code="ACTIVE_SESSION_EXISTS",
                details={"session_id": str(existing_active.id)},
            )

        ws = WorkSession(
            user_id=current_user.id,
            employee_id=employee.id,
            employee_device_id=device.id,
            status=SessionStatus.ACTIVE,
            started_at=now,
            last_activity_at=now,
            active_seconds=0,
            idle_seconds=0,
            break_seconds=0,
        )
        db.add(ws)
        db.flush()

        device.connection_status = EmployeeDeviceConnectionStatus.CONNECTED
        device.last_seen_at = now

        live = get_or_create_live_status(db, employee.id)
        live.current_session_id = ws.id
        live.current_device_id = device.id
        live.status = LiveWorkStatus.ACTIVE
        live.session_started_at = now
        live.last_activity_at = now
        live.last_heartbeat_at = now
        live.active_seconds = 0
        live.idle_seconds = 0
        live.break_seconds = 0
        live.current_application = (
            payload.application_name.strip() if payload.application_name else None
        )

        db.add(
            ActivityEvent(
                employee_id=employee.id,
                work_session_id=ws.id,
                employee_device_id=device.id,
                event_type=ActivityEventType.SESSION_STARTED,
                occurred_at=now,
                application_name=live.current_application,
            )
        )
        db.commit()

        ws = db.scalar(
            select(WorkSession)
            .where(WorkSession.id == ws.id)
            .options(
                selectinload(WorkSession.employee).selectinload(Employee.department),
                selectinload(WorkSession.employee_device),
            )
        )
        assert ws is not None
        board_item = build_live_board_item(employee, live, now)
        session_read = build_session_read(ws, now)
    except (NotFoundError, AuthorizationError, ConflictError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error starting work session.",
            details=str(exc.__class__.__name__),
        ) from exc

    await ws_manager.broadcast(
        "work_session_updated", session_read.model_dump(mode="json")
    )
    await ws_manager.broadcast(
        "employee_status_updated", board_item.model_dump(mode="json")
    )
    return session_read


@router.post(
    "/end",
    response_model=WorkSessionRead,
    summary="End Employee Work Session",
)
async def end_work_session(
    payload: SessionActionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkSessionRead:
    now = datetime.now(UTC)
    try:
        employee = resolve_employee_for_user(db, current_user)
        ws = _get_target_session(db, employee, payload.session_id)

        if ws.status == SessionStatus.ENDED:
            raise ConflictError(
                message="Work session is already ended.",
                code="INVALID_SESSION_TRANSITION",
            )

        if ws.status == SessionStatus.ON_BREAK and ws.break_started_at is not None:
            brk_start = ensure_utc(ws.break_started_at) or now
            ws.break_seconds += max(0, int((now - brk_start).total_seconds()))
            ws.break_started_at = None

        started = ensure_utc(ws.started_at) or now
        if ws.active_seconds == 0:
            total_span = max(0, int((now - started).total_seconds()))
            ws.active_seconds = max(0, total_span - ws.break_seconds - ws.idle_seconds)

        ws.status = SessionStatus.ENDED
        ws.ended_at = now
        ws.last_activity_at = now

        live = get_or_create_live_status(db, employee.id)
        live.status = LiveWorkStatus.OFFLINE
        live.current_session_id = None
        live.active_seconds = ws.active_seconds
        live.idle_seconds = ws.idle_seconds
        live.break_seconds = ws.break_seconds
        live.last_activity_at = now
        live.current_application = None

        if ws.employee_device is not None:
            ws.employee_device.connection_status = EmployeeDeviceConnectionStatus.OFFLINE

        db.add(
            ActivityEvent(
                employee_id=employee.id,
                work_session_id=ws.id,
                employee_device_id=ws.employee_device_id,
                event_type=ActivityEventType.SESSION_ENDED,
                occurred_at=now,
                duration_seconds=ws.active_seconds,
            )
        )
        db.flush()
        recalculate_attendance_for_employee_date(
            db, employee, started.date(), now_utc=now
        )
        db.commit()
        db.refresh(ws)

        board_item = build_live_board_item(employee, live, now)
        session_read = build_session_read(ws, now)
    except (NotFoundError, AuthorizationError, ConflictError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error ending work session.",
            details=str(exc.__class__.__name__),
        ) from exc

    await ws_manager.broadcast(
        "work_session_updated", session_read.model_dump(mode="json")
    )
    await ws_manager.broadcast(
        "employee_status_updated", board_item.model_dump(mode="json")
    )
    return session_read


@router.post(
    "/break/start",
    response_model=WorkSessionRead,
    summary="Pause Session for Authorized Break",
)
async def start_break(
    payload: SessionActionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkSessionRead:
    now = datetime.now(UTC)
    try:
        employee = resolve_employee_for_user(db, current_user)
        ws = _get_target_session(db, employee, payload.session_id)

        if ws.status != SessionStatus.ACTIVE:
            raise ConflictError(
                message=f"Cannot start break from session status '{ws.status.value}'.",
                code="INVALID_SESSION_TRANSITION",
            )

        break_type_value = (payload.break_type or "lunch").strip().lower()
        try:
            break_type_enum = BreakType(break_type_value)
        except ValueError:
            break_type_enum = BreakType.OTHER

        ws.status = SessionStatus.ON_BREAK
        ws.break_started_at = now
        ws.last_activity_at = now

        live = get_or_create_live_status(db, employee.id)
        live.status = LiveWorkStatus.ON_BREAK
        live.current_session_id = ws.id
        live.last_activity_at = now

        db.add(
            WorkBreak(
                employee_id=employee.id,
                work_session_id=ws.id,
                employee_device_id=ws.employee_device_id,
                break_type=break_type_enum,
                reason=payload.reason.strip() if payload.reason else None,
                started_at=now,
                client_event_id=payload.client_event_id,
            )
        )
        db.add(
            ActivityEvent(
                employee_id=employee.id,
                work_session_id=ws.id,
                employee_device_id=ws.employee_device_id,
                event_type=ActivityEventType.BREAK_STARTED,
                occurred_at=now,
                metadata_json={
                    "break_type": break_type_enum.value,
                    "reason": payload.reason.strip() if payload.reason else None,
                },
            )
        )
        db.commit()
        db.refresh(ws)

        board_item = build_live_board_item(employee, live, now)
        session_read = build_session_read(ws, now)
    except (NotFoundError, AuthorizationError, ConflictError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error starting break.",
            details=str(exc.__class__.__name__),
        ) from exc

    await ws_manager.broadcast(
        "work_session_updated", session_read.model_dump(mode="json")
    )
    await ws_manager.broadcast(
        "employee_status_updated", board_item.model_dump(mode="json")
    )
    return session_read


@router.post(
    "/break/end",
    response_model=WorkSessionRead,
    summary="Resume Work Session from Break",
)
async def end_break(
    payload: SessionActionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkSessionRead:
    now = datetime.now(UTC)
    try:
        employee = resolve_employee_for_user(db, current_user)
        ws = _get_target_session(db, employee, payload.session_id)

        if ws.status != SessionStatus.ON_BREAK:
            raise ConflictError(
                message=f"Cannot end break from session status '{ws.status.value}'.",
                code="INVALID_SESSION_TRANSITION",
            )

        brk_duration = 0
        if ws.break_started_at is not None:
            brk_start = ensure_utc(ws.break_started_at) or now
            brk_duration = max(0, int((now - brk_start).total_seconds()))
        ws.break_seconds += brk_duration
        ws.break_started_at = None
        ws.status = SessionStatus.ACTIVE
        ws.last_activity_at = now

        live = get_or_create_live_status(db, employee.id)
        live.status = LiveWorkStatus.ACTIVE
        live.break_seconds = ws.break_seconds
        live.last_activity_at = now

        open_break = db.scalar(
            select(WorkBreak)
            .where(
                WorkBreak.work_session_id == ws.id,
                WorkBreak.ended_at.is_(None),
            )
            .order_by(WorkBreak.started_at.desc())
        )
        if open_break is not None:
            open_break.ended_at = now
            open_break.duration_seconds = brk_duration

        db.add(
            ActivityEvent(
                employee_id=employee.id,
                work_session_id=ws.id,
                employee_device_id=ws.employee_device_id,
                event_type=ActivityEventType.BREAK_ENDED,
                occurred_at=now,
                duration_seconds=brk_duration,
            )
        )
        db.commit()
        db.refresh(ws)

        board_item = build_live_board_item(employee, live, now)
        session_read = build_session_read(ws, now)
    except (NotFoundError, AuthorizationError, ConflictError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Database error resuming from break.",
            details=str(exc.__class__.__name__),
        ) from exc

    await ws_manager.broadcast(
        "work_session_updated", session_read.model_dump(mode="json")
    )
    await ws_manager.broadcast(
        "employee_status_updated", board_item.model_dump(mode="json")
    )
    return session_read


@router.get(
    "/history",
    response_model=SessionHistoryResponse,
    summary="Retrieve Work Session History",
)
def get_session_history(
    employee_id: uuid.UUID | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SessionHistoryResponse:
    try:
        is_privileged = current_user.role in (UserRole.ADMIN, UserRole.MANAGER)
        target_emp_id = employee_id

        if not is_privileged:
            own_emp = resolve_employee_for_user(db, current_user)
            if employee_id is not None and employee_id != own_emp.id:
                raise AuthorizationError(
                    "Employees may only access their own session history."
                )
            target_emp_id = own_emp.id

        stmt = select(WorkSession).options(
            selectinload(WorkSession.employee),
            selectinload(WorkSession.employee_device),
        )
        count_stmt = select(func.count()).select_from(WorkSession)

        if target_emp_id is not None:
            stmt = stmt.where(WorkSession.employee_id == target_emp_id)
            count_stmt = count_stmt.where(WorkSession.employee_id == target_emp_id)

        total = int(db.scalar(count_stmt) or 0)
        total_pages = max(1, math.ceil(total / page_size))
        offset = (page - 1) * page_size

        rows = db.scalars(
            stmt.order_by(WorkSession.started_at.desc())
            .offset(offset)
            .limit(page_size)
        ).all()
    except (NotFoundError, AuthorizationError):
        raise
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to query work session history.",
            details=str(exc.__class__.__name__),
        ) from exc

    return SessionHistoryResponse(
        items=[build_session_read(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get(
    "/active",
    response_model=WorkSessionRead | None,
    summary="Get Current Employee Active or Paused Work Session",
)
def get_active_work_session(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkSessionRead | None:
    try:
        employee = resolve_employee_for_user(db, current_user)
        ws = db.scalar(
            select(WorkSession)
            .where(
                WorkSession.employee_id == employee.id,
                WorkSession.status.in_(
                    [SessionStatus.ACTIVE, SessionStatus.ON_BREAK]
                ),
            )
            .options(
                selectinload(WorkSession.employee).selectinload(Employee.department),
                selectinload(WorkSession.employee_device),
            )
            .order_by(WorkSession.started_at.desc())
        )
        if ws is None:
            return None
        return build_session_read(ws)
    except (NotFoundError, AuthorizationError):
        raise
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to query active work session.",
            details=str(exc.__class__.__name__),
        ) from exc


@router.get(
    "/breaks",
    response_model=list[WorkBreakRead],
    summary="List Recent Employee Breaks",
)
def get_employee_breaks(
    session_id: uuid.UUID | None = Query(default=None),
    limit: int = Query(default=25, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[WorkBreakRead]:
    try:
        employee = resolve_employee_for_user(db, current_user)
        stmt = select(WorkBreak).where(WorkBreak.employee_id == employee.id)
        if session_id is not None:
            stmt = stmt.where(WorkBreak.work_session_id == session_id)
        rows = db.scalars(
            stmt.order_by(WorkBreak.started_at.desc()).limit(limit)
        ).all()
        return [WorkBreakRead.model_validate(row) for row in rows]
    except (NotFoundError, AuthorizationError):
        raise
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to load break records.",
            details=str(exc.__class__.__name__),
        ) from exc


@router.get(
    "/{session_id}",
    response_model=WorkSessionRead,
    summary="Retrieve Work Session by ID",
)
def get_session_by_id(
    session_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkSessionRead:
    try:
        ws = db.scalar(
            select(WorkSession)
            .where(WorkSession.id == session_id)
            .options(
                selectinload(WorkSession.employee),
                selectinload(WorkSession.employee_device),
            )
        )
        if ws is None:
            raise NotFoundError("Work session not found.")

        if current_user.role not in (UserRole.ADMIN, UserRole.MANAGER):
            own_emp = resolve_employee_for_user(db, current_user)
            if ws.employee_id != own_emp.id:
                raise AuthorizationError(
                    "Unauthorized cross-employee session access."
                )
    except (NotFoundError, AuthorizationError):
        raise
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Database error loading work session.",
            details=str(exc.__class__.__name__),
        ) from exc

    return build_session_read(ws)
