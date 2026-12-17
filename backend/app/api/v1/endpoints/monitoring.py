import asyncio
import math
import time
import uuid
from datetime import UTC, datetime

import jwt
from fastapi import (
    APIRouter,
    Depends,
    Query,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import require_roles
from app.core.exceptions import DatabaseUnavailableError, NotFoundError
from app.core.security import decode_access_token
from app.db.session import get_db, get_session_factory
from app.models.agent_tracking import ApplicationUsageLog
from app.models.employee import Employee
from app.models.employee_device import EmployeeDeviceConnectionStatus
from app.models.monitoring import (
    ActivityEvent,
    EmployeeLiveStatus,
    LiveWorkStatus,
)
from app.models.user import User, UserRole
from app.models.work_session import SessionStatus, WorkSession
from app.schemas.monitoring import (
    ActivityEventRead,
    LiveEmployeeBoardItem,
    LiveEmployeeBoardResponse,
    LiveEmployeeDetailResponse,
    MonitoringKpiOverview,
    RecentApplicationActivityRead,
    WorkSessionRead,
)
from app.services.monitoring_service import (
    build_live_board_item,
    build_monitoring_overview,
    build_session_read,
    ensure_utc,
    sweep_expired_heartbeats,
    ws_manager,
)

router = APIRouter(prefix="/monitoring", tags=["Live Monitoring"])
ws_router = APIRouter(tags=["Live Monitoring WebSocket"])


_last_auto_sweep_ts: float = 0.0


async def _run_sweep_and_broadcast(db: Session, *, force: bool = True) -> list[dict]:
    global _last_auto_sweep_ts
    now_mono = time.monotonic()
    if not force and (now_mono - _last_auto_sweep_ts) < 30.0:
        return []
    changes = await asyncio.to_thread(sweep_expired_heartbeats, db)
    _last_auto_sweep_ts = time.monotonic()
    for change in changes:
        await ws_manager.broadcast("device_status_changed", change)
        await ws_manager.broadcast("employee_status_updated", change)
    return changes


@router.get(
    "/overview",
    response_model=MonitoringKpiOverview,
    summary="Live Workforce Monitoring KPI Summary",
)
async def get_monitoring_overview(
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> MonitoringKpiOverview:
    try:
        await _run_sweep_and_broadcast(db, force=False)
        return await asyncio.to_thread(build_monitoring_overview, db)
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to query live monitoring overview.",
            details=str(exc.__class__.__name__),
        ) from exc


@router.post(
    "/sweep-offline",
    summary="Detect Expired Device Heartbeats and Mark Offline",
)
async def trigger_offline_sweep(
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> dict:
    try:
        changes = await _run_sweep_and_broadcast(db)
        return {"offlined_count": len(changes), "changes": changes}
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to sweep expired heartbeats.",
            details=str(exc.__class__.__name__),
        ) from exc


def _query_monitoring_board_sync(
    db: Session,
    *,
    now: datetime,
    search: str | None,
    department_id: uuid.UUID | None,
    status_filter: LiveWorkStatus | None,
    device_status: EmployeeDeviceConnectionStatus | None,
    sort_by: str,
    sort_order: str,
    page: int,
    page_size: int,
) -> LiveEmployeeBoardResponse:
    employees = db.scalars(
        select(Employee)
        .where(Employee.is_account_active.is_(True))
        .options(
            selectinload(Employee.department),
            selectinload(Employee.work_configuration),
            selectinload(Employee.devices),
        )
    ).all()

    live_rows = db.scalars(
        select(EmployeeLiveStatus).options(
            selectinload(EmployeeLiveStatus.current_session),
            selectinload(EmployeeLiveStatus.current_device),
        )
    ).all()
    live_map = {r.employee_id: r for r in live_rows}

    board: list[LiveEmployeeBoardItem] = [
        build_live_board_item(emp, live_map.get(emp.id), now)
        for emp in employees
    ]

    if search and search.strip():
        q = search.strip().lower()
        board = [
            item
            for item in board
            if q in item.full_name.lower()
            or q in item.employee_code.lower()
            or q in item.department_name.lower()
        ]
    if department_id is not None:
        board = [item for item in board if item.department_id == department_id]
    if status_filter is not None:
        board = [item for item in board if item.status == status_filter]
    if device_status is not None:
        board = [
            item
            for item in board
            if item.device is not None
            and item.device.connection_status == device_status
        ]

    reverse = sort_order == "desc"
    if sort_by == "full_name":
        board.sort(key=lambda x: x.full_name.lower(), reverse=reverse)
    elif sort_by == "session_started_at":
        board.sort(
            key=lambda x: x.session_started_at.timestamp()
            if x.session_started_at
            else 0.0,
            reverse=reverse,
        )
    elif sort_by == "last_activity_at":
        board.sort(
            key=lambda x: x.last_activity_at.timestamp()
            if x.last_activity_at
            else 0.0,
            reverse=reverse,
        )
    else:
        board.sort(key=lambda x: x.active_seconds, reverse=reverse)

    total = len(board)
    total_pages = max(1, math.ceil(total / page_size))
    start = (page - 1) * page_size
    paged = board[start : start + page_size]
    overview = build_monitoring_overview(db, now)
    return LiveEmployeeBoardResponse(
        items=paged,
        overview=overview,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get(
    "/employees",
    response_model=LiveEmployeeBoardResponse,
    summary="List Live Employee Monitoring Board",
)
async def list_live_monitoring_employees(
    search: str | None = Query(default=None, max_length=120),
    department_id: uuid.UUID | None = Query(default=None),
    status_filter: LiveWorkStatus | None = Query(default=None, alias="status"),
    device_status: EmployeeDeviceConnectionStatus | None = Query(default=None),
    sort_by: str = Query(
        default="active_seconds",
        pattern="^(active_seconds|session_started_at|full_name|last_activity_at)$",
    ),
    sort_order: str = Query(default="desc", pattern="^(asc|desc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=100),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> LiveEmployeeBoardResponse:
    now = datetime.now(UTC)
    try:
        await _run_sweep_and_broadcast(db, force=False)
        return await asyncio.to_thread(
            _query_monitoring_board_sync,
            db,
            now=now,
            search=search,
            department_id=department_id,
            status_filter=status_filter,
            device_status=device_status,
            sort_by=sort_by,
            sort_order=sort_order,
            page=page,
            page_size=page_size,
        )
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to load live monitoring board.",
            details=str(exc.__class__.__name__),
        ) from exc


@router.get(
    "/active-sessions",
    response_model=list[WorkSessionRead],
    summary="List Active and On-Break Work Sessions",
)
def list_active_sessions(
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[WorkSessionRead]:
    try:
        rows = db.scalars(
            select(WorkSession)
            .where(
                WorkSession.status.in_(
                    [SessionStatus.ACTIVE, SessionStatus.ON_BREAK]
                )
            )
            .options(
                selectinload(WorkSession.employee),
                selectinload(WorkSession.employee_device),
            )
            .order_by(WorkSession.started_at.desc())
        ).all()
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to query active work sessions.",
            details=str(exc.__class__.__name__),
        ) from exc

    return [build_session_read(r) for r in rows]


@router.get(
    "/employees/{employee_id}/timeline",
    response_model=list[ActivityEventRead],
    summary="Get Employee Live Activity Event Timeline",
)
def get_employee_monitoring_timeline(
    employee_id: uuid.UUID,
    limit: int = Query(default=50, ge=1, le=200),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[ActivityEventRead]:
    try:
        emp = db.scalar(select(Employee.id).where(Employee.id == employee_id))
        if emp is None:
            raise NotFoundError("Employee not found.")
        events = db.scalars(
            select(ActivityEvent)
            .where(ActivityEvent.employee_id == employee_id)
            .order_by(ActivityEvent.occurred_at.desc())
            .limit(limit)
        ).all()
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to load employee timeline.",
            details=str(exc.__class__.__name__),
        ) from exc

    return [ActivityEventRead.model_validate(e) for e in events]


@router.get(
    "/employees/{employee_id}",
    response_model=LiveEmployeeDetailResponse,
    summary="Get Live Employee Detail Panel Data",
)
def get_employee_live_detail(
    employee_id: uuid.UUID,
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> LiveEmployeeDetailResponse:
    now = datetime.now(UTC)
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

        live = db.scalar(
            select(EmployeeLiveStatus)
            .where(EmployeeLiveStatus.employee_id == employee_id)
            .options(
                selectinload(EmployeeLiveStatus.current_session).selectinload(
                    WorkSession.employee
                ),
                selectinload(EmployeeLiveStatus.current_session).selectinload(
                    WorkSession.employee_device
                ),
                selectinload(EmployeeLiveStatus.current_device),
            )
        )

        events = db.scalars(
            select(ActivityEvent)
            .where(ActivityEvent.employee_id == employee_id)
            .order_by(ActivityEvent.occurred_at.desc())
            .limit(40)
        ).all()

        # Aggregate actual agent-reported application activity (no fabricated apps)
        app_map: dict[str, RecentApplicationActivityRead] = {}
        usage_logs = db.scalars(
            select(ApplicationUsageLog)
            .where(ApplicationUsageLog.employee_id == employee_id)
            .order_by(ApplicationUsageLog.ended_at.desc())
            .limit(80)
        ).all()
        for log in usage_logs:
            ev_time = ensure_utc(log.ended_at) or now
            existing = app_map.get(log.application_name)
            if existing is None:
                app_map[log.application_name] = RecentApplicationActivityRead(
                    application_name=log.application_name,
                    usage_duration_seconds=log.duration_seconds,
                    last_activity_at=ev_time,
                    events_count=1,
                )
            else:
                existing.usage_duration_seconds += log.duration_seconds
                existing.events_count += 1
                if ev_time > existing.last_activity_at:
                    existing.last_activity_at = ev_time

        if not app_map:
            for ev in events:
                if not ev.application_name:
                    continue
                ev_time = ensure_utc(ev.occurred_at) or now
                existing = app_map.get(ev.application_name)
                if existing is None:
                    app_map[ev.application_name] = RecentApplicationActivityRead(
                        application_name=ev.application_name,
                        usage_duration_seconds=ev.duration_seconds,
                        last_activity_at=ev_time,
                        events_count=1,
                    )
                else:
                    existing.usage_duration_seconds += ev.duration_seconds
                    existing.events_count += 1
                    if ev_time > existing.last_activity_at:
                        existing.last_activity_at = ev_time

        board_item = build_live_board_item(emp, live, now)
        curr_session = (
            build_session_read(live.current_session, now)
            if live and live.current_session
            else None
        )
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to load live employee detail.",
            details=str(exc.__class__.__name__),
        ) from exc

    recent_apps = sorted(
        app_map.values(),
        key=lambda a: a.usage_duration_seconds,
        reverse=True,
    )

    return LiveEmployeeDetailResponse(
        employee=board_item,
        current_session=curr_session,
        timeline=[ActivityEventRead.model_validate(e) for e in events],
        recent_applications=recent_apps,
    )


def _authenticate_ws_admin(token: str | None) -> User | None:
    if not token:
        return None
    try:
        payload = decode_access_token(token)
        subject = payload.get("sub")
        if not subject or payload.get("type") != "access":
            return None
        user_id = uuid.UUID(subject)
    except (jwt.PyJWTError, ValueError):
        return None

    session_factory = get_session_factory()
    with session_factory() as db:
        user = db.scalar(select(User).where(User.id == user_id))
        if (
            user is None
            or not user.is_active
            or user.role not in (UserRole.ADMIN, UserRole.MANAGER)
        ):
            return None
        return user


@ws_router.websocket("/ws/monitoring")
async def monitoring_websocket(websocket: WebSocket) -> None:
    token = websocket.query_params.get("token")
    if not token:
        auth_header = websocket.headers.get("authorization", "")
        if auth_header.lower().startswith("bearer "):
            token = auth_header[7:].strip()

    user = await asyncio.to_thread(_authenticate_ws_admin, token)
    if user is None:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    await ws_manager.connect(websocket, user.id)
    await websocket.send_json(
        {
            "event": "connected",
            "timestamp": datetime.now(UTC).isoformat(),
            "data": {"user_id": str(user.id), "role": user.role.value},
        }
    )

    try:
        while True:
            msg = await websocket.receive_json()
            if isinstance(msg, dict) and msg.get("type") == "ping":
                await websocket.send_json(
                    {"event": "pong", "timestamp": datetime.now(UTC).isoformat()}
                )
    except WebSocketDisconnect:
        await ws_manager.disconnect(websocket)
    except Exception:
        await ws_manager.disconnect(websocket)
