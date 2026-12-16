import asyncio
import logging
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import WebSocket
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.core.exceptions import AuthorizationError, NotFoundError
from app.models.employee import Employee
from app.models.employee_device import (
    EmployeeDevice,
    EmployeeDeviceConnectionStatus,
    EmployeeDeviceRegistrationStatus,
)
from app.models.employee_work_config import TrackingPolicy
from app.models.monitoring import (
    ActivityEvent,
    ActivityEventType,
    EmployeeLiveStatus,
    LiveWorkStatus,
)
from app.models.user import User
from app.models.work_session import SessionStatus, WorkSession
from app.schemas.monitoring import (
    LiveEmployeeBoardItem,
    LiveEmployeeDeviceInfo,
    MonitoringKpiOverview,
    WorkSessionRead,
)

logger = logging.getLogger(__name__)


def ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


class MonitoringWebSocketManager:
    """Manages authenticated admin/manager WebSocket subscriptions for live updates."""

    def __init__(self) -> None:
        self._connections: dict[WebSocket, uuid.UUID] = {}
        self._lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket, user_id: uuid.UUID) -> None:
        await websocket.accept()
        async with self._lock:
            self._connections[websocket] = user_id

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._connections.pop(websocket, None)

    @property
    def active_count(self) -> int:
        return len(self._connections)

    async def broadcast(self, event: str, data: dict[str, Any]) -> None:
        async with self._lock:
            targets = list(self._connections.keys())
        if not targets:
            return

        message = {
            "event": event,
            "timestamp": datetime.now(UTC).isoformat(),
            "data": data,
        }
        stale: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(message)
            except Exception:
                stale.append(ws)
        if stale:
            async with self._lock:
                for ws in stale:
                    self._connections.pop(ws, None)


ws_manager = MonitoringWebSocketManager()


def get_idle_threshold_seconds(employee: Employee) -> int:
    settings = get_settings()
    if employee.work_configuration is None:
        return settings.DEFAULT_IDLE_THRESHOLD_SECONDS
    policy = employee.work_configuration.tracking_policy
    if policy == TrackingPolicy.STRICT_WFH:
        return 180
    if policy == TrackingPolicy.FLEXIBLE:
        return 600
    if policy == TrackingPolicy.DISABLED:
        return 0
    return settings.DEFAULT_IDLE_THRESHOLD_SECONDS


def resolve_employee_for_user(db: Session, user: User) -> Employee:
    emp = db.scalar(
        select(Employee)
        .where(
            or_(
                Employee.user_id == user.id,
                func.lower(Employee.login_email) == user.email.lower(),
            )
        )
        .options(
            selectinload(Employee.department),
            selectinload(Employee.work_configuration),
            selectinload(Employee.devices),
        )
    )
    if emp is None:
        raise NotFoundError(
            "No employee profile is linked to this authenticated user."
        )
    if not emp.is_account_active:
        raise AuthorizationError("Employee account is deactivated.")
    return emp


def resolve_active_device(
    db: Session,
    employee: Employee,
    device_id: uuid.UUID | None = None,
    device_identifier: str | None = None,
) -> EmployeeDevice:
    stmt = select(EmployeeDevice).where(EmployeeDevice.employee_id == employee.id)
    if device_id is not None:
        device = db.scalar(select(EmployeeDevice).where(EmployeeDevice.id == device_id))
    elif device_identifier and device_identifier.strip():
        device = db.scalar(
            select(EmployeeDevice).where(
                func.lower(EmployeeDevice.device_identifier)
                == device_identifier.strip().lower()
            )
        )
    else:
        device = db.scalar(
            stmt.where(
                EmployeeDevice.registration_status
                == EmployeeDeviceRegistrationStatus.ACTIVE
            ).order_by(EmployeeDevice.created_at.desc())
        )

    if device is None:
        raise NotFoundError(
            "No registered desktop device found for this employee."
        )
    if device.employee_id != employee.id:
        raise AuthorizationError(
            "Unauthorized cross-employee device access rejected."
        )
    if device.registration_status != EmployeeDeviceRegistrationStatus.ACTIVE:
        raise AuthorizationError(
            f"Device '{device.device_identifier}' is {device.registration_status.value} and cannot submit events."
        )
    return device


def get_or_create_live_status(
    db: Session, employee_id: uuid.UUID
) -> EmployeeLiveStatus:
    live = db.scalar(
        select(EmployeeLiveStatus).where(EmployeeLiveStatus.employee_id == employee_id)
    )
    if live is None:
        live = EmployeeLiveStatus(
            employee_id=employee_id,
            status=LiveWorkStatus.NOT_STARTED,
            active_seconds=0,
            idle_seconds=0,
            break_seconds=0,
        )
        db.add(live)
        db.flush()
    return live


def build_session_read(
    ws: WorkSession,
    now_utc: datetime | None = None,
) -> WorkSessionRead:
    current = now_utc or datetime.now(UTC)
    started = ensure_utc(ws.started_at) or current
    ended = ensure_utc(ws.ended_at)
    total_span = int(((ended or current) - started).total_seconds())
    emp = ws.employee
    dev = ws.employee_device
    return WorkSessionRead(
        id=ws.id,
        employee_id=ws.employee_id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip() if emp else None,
        employee_code=emp.employee_code if emp else None,
        employee_device_id=ws.employee_device_id,
        device_name=dev.device_name if dev else None,
        status=ws.status,
        started_at=started,
        ended_at=ended,
        last_activity_at=ensure_utc(ws.last_activity_at),
        break_started_at=ensure_utc(ws.break_started_at),
        active_seconds=ws.active_seconds,
        idle_seconds=ws.idle_seconds,
        break_seconds=ws.break_seconds,
        total_duration_seconds=max(0, total_span),
    )


def build_live_board_item(
    emp: Employee,
    live: EmployeeLiveStatus | None,
    now_utc: datetime | None = None,
) -> LiveEmployeeBoardItem:
    current = now_utc or datetime.now(UTC)
    session = live.current_session if live else None
    device = live.current_device if live else None
    if device is None and emp.devices:
        active_devs = [
            d
            for d in emp.devices
            if d.registration_status == EmployeeDeviceRegistrationStatus.ACTIVE
        ]
        device = active_devs[0] if active_devs else emp.devices[0]

    session_started = (
        ensure_utc(live.session_started_at)
        if live and live.session_started_at
        else ensure_utc(session.started_at) if session else None
    )
    active_secs = live.active_seconds if live else (session.active_seconds if session else 0)
    idle_secs = live.idle_seconds if live else (session.idle_seconds if session else 0)
    break_secs = live.break_seconds if live else (session.break_seconds if session else 0)

    total_secs = 0
    if session_started is not None:
        end_ref = (
            ensure_utc(session.ended_at)
            if session and session.ended_at
            else current
        )
        total_secs = max(0, int((end_ref - session_started).total_seconds()))

    device_info = (
        LiveEmployeeDeviceInfo(
            id=device.id,
            device_name=device.device_name,
            device_identifier=device.device_identifier,
            os_name=device.os_name,
            os_version=device.os_version,
            agent_version=device.agent_version,
            connection_status=device.connection_status,
            registration_status=device.registration_status,
            last_seen_at=ensure_utc(device.last_seen_at),
            is_demo=device.is_demo,
        )
        if device is not None
        else None
    )

    return LiveEmployeeBoardItem(
        employee_id=emp.id,
        employee_code=emp.employee_code,
        full_name=f"{emp.first_name} {emp.last_name}".strip(),
        email=emp.email,
        profile_photo_url=emp.profile_photo_url,
        department_id=emp.department_id,
        department_name=emp.department.name if emp.department else "Unassigned",
        designation=emp.designation,
        status=live.status if live else LiveWorkStatus.NOT_STARTED,
        current_session_id=live.current_session_id if live else None,
        session_status=session.status if session else None,
        session_started_at=session_started,
        total_session_seconds=total_secs,
        active_seconds=active_secs,
        idle_seconds=idle_secs,
        break_seconds=break_secs,
        device=device_info,
        last_activity_at=ensure_utc(live.last_activity_at) if live else None,
        last_heartbeat_at=ensure_utc(live.last_heartbeat_at) if live else None,
        current_application=live.current_application if live else None,
        idle_threshold_seconds=get_idle_threshold_seconds(emp),
    )


def sweep_expired_heartbeats(
    db: Session,
    now_utc: datetime | None = None,
) -> list[dict[str, Any]]:
    """
    Detect devices/employees whose heartbeat exceeded HEARTBEAT_TIMEOUT_SECONDS
    and mark them OFFLINE without ending their underlying session prematurely.
    """
    settings = get_settings()
    current = now_utc or datetime.now(UTC)
    cutoff = current - timedelta(seconds=settings.HEARTBEAT_TIMEOUT_SECONDS)

    live_rows = db.scalars(
        select(EmployeeLiveStatus)
        .where(
            EmployeeLiveStatus.status.in_(
                [LiveWorkStatus.ACTIVE, LiveWorkStatus.IDLE, LiveWorkStatus.ON_BREAK]
            ),
            EmployeeLiveStatus.last_heartbeat_at.is_not(None),
        )
        .options(selectinload(EmployeeLiveStatus.current_device))
    ).all()

    changes: list[dict[str, Any]] = []
    for live in live_rows:
        hb = ensure_utc(live.last_heartbeat_at)
        if hb is not None and hb < cutoff:
            live.status = LiveWorkStatus.OFFLINE
            if live.current_device is not None:
                live.current_device.connection_status = (
                    EmployeeDeviceConnectionStatus.OFFLINE
                )
            db.add(
                ActivityEvent(
                    employee_id=live.employee_id,
                    work_session_id=live.current_session_id,
                    employee_device_id=live.current_device_id,
                    event_type=ActivityEventType.DEVICE_DISCONNECTED,
                    occurred_at=current,
                    metadata_json={"reason": "heartbeat_timeout"},
                )
            )
            changes.append(
                {
                    "employee_id": str(live.employee_id),
                    "device_id": (
                        str(live.current_device_id) if live.current_device_id else None
                    ),
                    "status": LiveWorkStatus.OFFLINE.value,
                    "connection_status": EmployeeDeviceConnectionStatus.OFFLINE.value,
                }
            )
            from app.models.phase12_notifications_alerts import AlertEventCategory
            from app.services.phase12_service import trigger_operational_alert

            emp_obj = db.scalar(select(Employee).where(Employee.id == live.employee_id))
            if emp_obj is not None:
                trigger_operational_alert(
                    db,
                    event_category=AlertEventCategory.AGENT_OFFLINE,
                    title=f"Tracking Agent Disconnected ({emp_obj.first_name} {emp_obj.last_name})",
                    description=(
                        f"Workstation agent for {emp_obj.first_name} {emp_obj.last_name} "
                        f"({emp_obj.employee_code}) stopped sending heartbeats within timeout window."
                    ),
                    employee=emp_obj,
                    device_id=live.current_device_id,
                    work_session_id=live.current_session_id,
                    related_entity_type="device",
                    related_entity_id=str(live.current_device_id) if live.current_device_id else None,
                    commit=False,
                )

    if changes:
        db.commit()
    return changes


def build_monitoring_overview(
    db: Session,
    now_utc: datetime | None = None,
) -> MonitoringKpiOverview:
    settings = get_settings()
    current = now_utc or datetime.now(UTC)

    employees = db.scalars(
        select(Employee).where(Employee.is_account_active.is_(True))
    ).all()
    total = len(employees)

    live_rows = db.scalars(select(EmployeeLiveStatus)).all()
    live_map = {r.employee_id: r.status for r in live_rows}

    active = 0
    idle = 0
    on_break = 0
    offline = 0
    not_started = 0

    for emp in employees:
        st = live_map.get(emp.id, LiveWorkStatus.NOT_STARTED)
        if st == LiveWorkStatus.ACTIVE:
            active += 1
        elif st == LiveWorkStatus.IDLE:
            idle += 1
        elif st == LiveWorkStatus.ON_BREAK:
            on_break += 1
        elif st == LiveWorkStatus.OFFLINE:
            offline += 1
        else:
            not_started += 1

    active_sessions = int(
        db.scalar(
            select(func.count())
            .select_from(WorkSession)
            .where(
                WorkSession.status.in_(
                    [SessionStatus.ACTIVE, SessionStatus.ON_BREAK]
                )
            )
        )
        or 0
    )

    denom = max(1, total)
    return MonitoringKpiOverview(
        total_employees=total,
        currently_active=active,
        currently_idle=idle,
        on_break=on_break,
        offline_employees=offline,
        not_started_employees=not_started,
        active_work_sessions=active_sessions,
        active_pct=round((active / denom) * 100.0, 1) if total else 0.0,
        idle_pct=round((idle / denom) * 100.0, 1) if total else 0.0,
        break_pct=round((on_break / denom) * 100.0, 1) if total else 0.0,
        offline_pct=round((offline / denom) * 100.0, 1) if total else 0.0,
        heartbeat_timeout_seconds=settings.HEARTBEAT_TIMEOUT_SECONDS,
        default_idle_threshold_seconds=settings.DEFAULT_IDLE_THRESHOLD_SECONDS,
        last_synced_at=current,
    )
