import asyncio
import logging
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import WebSocket

from app.models.user import UserRole

logger = logging.getLogger(__name__)


class NotificationWebSocketManager:
    """Manages authenticated user-scoped WebSocket connections for real-time notifications & alerts."""

    def __init__(self) -> None:
        self._connections: dict[WebSocket, tuple[uuid.UUID, UserRole]] = {}
        self._lock = asyncio.Lock()
        self._loop: asyncio.AbstractEventLoop | None = None

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    async def connect(
        self, websocket: WebSocket, user_id: uuid.UUID, role: UserRole
    ) -> None:
        self._loop = asyncio.get_running_loop()
        await websocket.accept()
        async with self._lock:
            self._connections[websocket] = (user_id, role)

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._connections.pop(websocket, None)

    @property
    def active_count(self) -> int:
        return len(self._connections)

    async def send_to_user(
        self, user_id: uuid.UUID, event: str, data: dict[str, Any]
    ) -> None:
        async with self._lock:
            targets = [
                ws
                for ws, (uid, _role) in self._connections.items()
                if uid == user_id
            ]
        if not targets:
            return
        payload = {
            "event": event,
            "timestamp": datetime.now(UTC).isoformat(),
            "data": data,
        }
        stale: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)
        if stale:
            async with self._lock:
                for ws in stale:
                    self._connections.pop(ws, None)

    async def broadcast_roles(
        self, roles: set[UserRole], event: str, data: dict[str, Any]
    ) -> None:
        async with self._lock:
            targets = [
                ws
                for ws, (_uid, role) in self._connections.items()
                if role in roles
            ]
        if not targets:
            return
        payload = {
            "event": event,
            "timestamp": datetime.now(UTC).isoformat(),
            "data": data,
        }
        stale: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)
        if stale:
            async with self._lock:
                for ws in stale:
                    self._connections.pop(ws, None)

    def push_user_event_sync(
        self, user_id: uuid.UUID, event: str, data: dict[str, Any]
    ) -> None:
        """Schedule a WebSocket push from synchronous SQLAlchemy route threads safely."""
        if not self._connections or self._loop is None or self._loop.is_closed():
            return
        try:
            running = asyncio.get_running_loop()
            if running is self._loop:
                running.create_task(self.send_to_user(user_id, event, data))
                return
        except RuntimeError:
            pass
        try:
            asyncio.run_coroutine_threadsafe(
                self.send_to_user(user_id, event, data), self._loop
            )
        except Exception as exc:
            logger.debug("Notification WS push skipped: %s", exc)

    def push_roles_event_sync(
        self, roles: set[UserRole], event: str, data: dict[str, Any]
    ) -> None:
        if not self._connections or self._loop is None or self._loop.is_closed():
            return
        try:
            running = asyncio.get_running_loop()
            if running is self._loop:
                running.create_task(self.broadcast_roles(roles, event, data))
                return
        except RuntimeError:
            pass
        try:
            asyncio.run_coroutine_threadsafe(
                self.broadcast_roles(roles, event, data), self._loop
            )
        except Exception as exc:
            logger.debug("Role WS broadcast skipped: %s", exc)


ws_notification_manager = NotificationWebSocketManager()
