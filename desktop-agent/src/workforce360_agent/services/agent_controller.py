import logging
import threading
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Callable

from PySide6.QtCore import QObject, QTimer, Signal

from workforce360_agent.api.client import AgentApiError, BackendClient, HealthCheckResult
from workforce360_agent.core.config import (
    AgentConfig,
    DeviceIdentity,
    get_stable_machine_identifier,
)
from workforce360_agent.core.secure_storage import (
    is_autostart_enabled,
    protect_secret,
    set_autostart_enabled,
    unprotect_secret,
)
from workforce360_agent.monitors.screenshot_monitor import ScreenshotMonitor
from workforce360_agent.monitors.windows_apps import WindowsForegroundAppTracker
from workforce360_agent.monitors.windows_idle import WindowsIdleDetector
from workforce360_agent.monitors.windows_websites import WindowsWebsiteDomainTracker
from workforce360_agent.storage.local_store import LocalStore

logger = logging.getLogger("workforce360_agent.controller")


@dataclass
class AgentStateSnapshot:
    authenticated: bool = False
    backend_online: bool = False
    offline_mode: bool = False
    device_registered: bool = False
    device_identifier: str = ""
    device_name: str = ""
    employee_name: str = ""
    employee_code: str = ""
    employee_email: str = ""
    department_name: str = ""
    tracking_policy: str = "standard"
    idle_threshold_seconds: int = 300
    heartbeat_interval_seconds: int = 30
    screenshots_enabled: bool = True
    screenshot_interval_seconds: int = 300
    screenshot_image_format: str = "jpeg"
    screenshot_image_quality: int = 75
    allow_privacy_pause: bool = True
    privacy_paused: bool = False
    work_status: str = "not_started"  # not_started | active | idle | on_break | offline
    session_id: str | None = None
    session_started_at: str | None = None
    session_seconds: int = 0
    active_seconds: int = 0
    idle_seconds: int = 0
    break_seconds: int = 0
    current_break_type: str | None = None
    current_application: str | None = None
    current_process_id: int | None = None
    current_app_classification: str = "unclassified"
    current_website_domain: str | None = None
    current_website_classification: str = "unclassified"
    track_websites: bool = True
    pending_sync_count: int = 0
    last_synced_at: str | None = None
    last_screenshot_status: str = "Inactive outside work session"
    breaks_history: list[dict[str, Any]] = field(default_factory=list)
    notifications_enabled: bool = True
    autostart_enabled: bool = False
    excluded_app_keywords: list[str] = field(default_factory=list)
    app_classifications: dict[str, str] = field(default_factory=dict)
    website_classifications: dict[str, str] = field(default_factory=dict)
    assigned_tasks: list[dict[str, Any]] = field(default_factory=list)
    active_task_id: str | None = None
    active_task_title: str | None = None
    active_task_project_id: str | None = None
    active_task_status: str = "stopped"  # stopped | running | paused
    active_task_seconds: int = 0
    active_task_started_at: str | None = None


class AgentController(QObject):
    """Central desktop agent orchestrator coordinating auth, monitors, offline queue, and sync."""

    state_changed = Signal(object)
    auth_succeeded = Signal()
    auth_failed = Signal(str)
    session_expired = Signal(str)
    notify_user = Signal(str, str)  # title, message
    health_checked = Signal(object)
    logs_updated = Signal()
    _bg_result = Signal(object)

    def __init__(
        self,
        *,
        config: AgentConfig,
        identity: DeviceIdentity,
        client: BackendClient,
        local_store: LocalStore,
        idle_detector: WindowsIdleDetector | None = None,
        app_tracker: WindowsForegroundAppTracker | None = None,
        website_tracker: WindowsWebsiteDomainTracker | None = None,
        screenshot_monitor: ScreenshotMonitor | None = None,
    ) -> None:
        super().__init__()
        self._config = config
        self._identity = identity
        self._client = client
        self._store = local_store
        self._idle_detector = idle_detector or WindowsIdleDetector()
        self._app_tracker = app_tracker or WindowsForegroundAppTracker()
        self._website_tracker = website_tracker or WindowsWebsiteDomainTracker()
        self._screenshot_monitor = screenshot_monitor or ScreenshotMonitor(
            config.screenshot_staging_dir
        )

        self.state = AgentStateSnapshot()
        device_id = self._store.get_kv("device_identifier") or get_stable_machine_identifier()
        self._store.set_kv("device_identifier", device_id)
        self.state.device_identifier = device_id
        self.state.device_name = identity.hostname
        self.state.notifications_enabled = (
            self._store.get_kv("pref_notifications", "true") == "true"
        )
        self.state.autostart_enabled = is_autostart_enabled()

        self._heartbeat_elapsed = 0
        self._app_poll_elapsed = 0
        self._sync_elapsed = 0
        self._screenshot_elapsed = 0
        self._policy_refresh_elapsed = 0
        self._active_task_segment_seconds = 0
        self._task_segment_started_at: str | None = None
        self._sync_in_flight = False
        self._was_offline = False

        self._tick_timer = QTimer(self)
        self._tick_timer.setInterval(1000)
        self._tick_timer.timeout.connect(self._on_second_tick)
        self._bg_result.connect(self._handle_bg_callback)

    def _run_bg(self, fn: Callable[[], Any], on_done: Callable[[Any], None] | None = None) -> None:
        def worker() -> None:
            result = fn()
            self._bg_result.emit((on_done, result))

        t = threading.Thread(target=worker, daemon=True)
        t.start()

    def _handle_bg_callback(self, payload: tuple[Callable[[Any], None] | None, Any]) -> None:
        cb, res = payload
        if cb is not None:
            cb(res)

    def _emit_notification(self, title: str, message: str) -> None:
        if self.state.notifications_enabled:
            self.notify_user.emit(title, message)

    def _emit_state(self) -> None:
        stats = self._store.get_stats()
        self.state.pending_sync_count = (
            stats.pending_events_count
            + stats.pending_app_usage_count
            + stats.pending_website_usage_count
            + stats.pending_screenshots_count
            + stats.pending_task_time_count
        )
        self._persist_session_snapshot()
        self.state_changed.emit(self.state)

    def _persist_session_snapshot(self) -> None:
        self._store.set_json(
            "session_snapshot",
            {
                "authenticated": self.state.authenticated,
                "employee_name": self.state.employee_name,
                "employee_code": self.state.employee_code,
                "employee_email": self.state.employee_email,
                "department_name": self.state.department_name,
                "device_registered": self.state.device_registered,
                "work_status": self.state.work_status,
                "session_id": self.state.session_id,
                "session_started_at": self.state.session_started_at,
                "session_seconds": self.state.session_seconds,
                "active_seconds": self.state.active_seconds,
                "idle_seconds": self.state.idle_seconds,
                "break_seconds": self.state.break_seconds,
                "current_break_type": self.state.current_break_type,
                "active_task_id": self.state.active_task_id,
                "active_task_title": self.state.active_task_title,
                "active_task_project_id": self.state.active_task_project_id,
                "active_task_status": self.state.active_task_status,
                "active_task_seconds": self.state.active_task_seconds,
                "active_task_started_at": self.state.active_task_started_at,
                "active_task_segment_seconds": self._active_task_segment_seconds,
                "task_segment_started_at": self._task_segment_started_at,
            },
        )

    def get_remembered_email(self) -> str:
        return self._store.get_kv("remembered_email", "") or ""

    def set_notifications_enabled(self, enabled: bool) -> None:
        self.state.notifications_enabled = enabled
        self._store.set_kv("pref_notifications", "true" if enabled else "false")
        self._emit_state()

    def set_autostart_preference(self, enabled: bool) -> bool:
        actual = set_autostart_enabled(enabled)
        self.state.autostart_enabled = actual
        self._emit_state()
        return actual

    def toggle_privacy_pause(self) -> None:
        if not self.state.allow_privacy_pause:
            return
        self.state.privacy_paused = not self.state.privacy_paused
        self.state.last_screenshot_status = (
            "Paused by privacy control" if self.state.privacy_paused else "Active monitoring"
        )
        self._emit_state()

    def check_backend_health(self) -> None:
        def work() -> HealthCheckResult:
            return self._client.check_health()

        def done(res: HealthCheckResult) -> None:
            self.state.backend_online = res.ok
            self.health_checked.emit(res)
            self._emit_state()

        self._run_bg(work, done)

    def try_restore_authentication(self) -> bool:
        """Restore DPAPI-encrypted session token and active work session on startup."""
        enc_token = self._store.get_kv("auth_token_dpapi")
        token = unprotect_secret(enc_token)
        if not token:
            return False

        self._client.set_access_token(token)
        snap = self._store.get_json("session_snapshot") or {}
        if snap:
            self.state.employee_name = snap.get("employee_name", "")
            self.state.employee_code = snap.get("employee_code", "")
            self.state.employee_email = snap.get("employee_email", "")
            self.state.department_name = snap.get("department_name", "")
            self.state.device_registered = bool(snap.get("device_registered", False))
            self.state.session_id = snap.get("session_id")
            self.state.session_started_at = snap.get("session_started_at")
            self.state.session_seconds = int(snap.get("session_seconds", 0))
            self.state.active_seconds = int(snap.get("active_seconds", 0))
            self.state.idle_seconds = int(snap.get("idle_seconds", 0))
            self.state.break_seconds = int(snap.get("break_seconds", 0))
            self.state.current_break_type = snap.get("current_break_type")
            if snap.get("session_id") and snap.get("work_status") in (
                "active",
                "idle",
                "on_break",
            ):
                self.state.work_status = snap["work_status"]
            if snap.get("active_task_id"):
                self.state.active_task_id = snap.get("active_task_id")
                self.state.active_task_title = snap.get("active_task_title")
                self.state.active_task_project_id = snap.get("active_task_project_id")
                self.state.active_task_seconds = int(snap.get("active_task_seconds", 0))
                self.state.active_task_started_at = snap.get("active_task_started_at")
                self._active_task_segment_seconds = int(
                    snap.get("active_task_segment_seconds", 0)
                )
                self._task_segment_started_at = snap.get("task_segment_started_at")
                saved_task_status = str(snap.get("active_task_status", "stopped"))
                if saved_task_status == "running" and snap.get("work_status") in ("active", "idle"):
                    self.state.active_task_status = "running"
                elif saved_task_status in ("running", "paused"):
                    self.state.active_task_status = "paused"

        self.state.authenticated = True
        self.state.breaks_history = self._store.list_recent_breaks()
        self._tick_timer.start()
        self._emit_state()
        self._bootstrap_session_from_backend()
        return True

    def login(self, email: str, password: str, remember_me: bool) -> None:
        def work() -> tuple[bool, str | None]:
            try:
                self._client.login(email, password)
                if remember_me:
                    token = self._client.get_access_token() or ""
                    self._store.set_kv("auth_token_dpapi", protect_secret(token))
                    self._store.set_kv("remembered_email", email.strip())
                else:
                    self._store.delete_kv("auth_token_dpapi")
                    self._store.delete_kv("remembered_email")
                return True, None
            except AgentApiError as exc:
                return False, exc.message

        def done(res: tuple[bool, str | None]) -> None:
            ok, err = res
            if not ok:
                self.auth_failed.emit(err or "Authentication failed.")
                return
            self.state.authenticated = True
            self.state.employee_email = email.strip()
            self._tick_timer.start()
            self.auth_succeeded.emit()
            self._bootstrap_session_from_backend()

        self._run_bg(work, done)

    def _bootstrap_session_from_backend(self) -> None:
        def work() -> dict[str, Any]:
            out: dict[str, Any] = {"ok": False}
            try:
                device = self._client.register_device(
                    device_identifier=self.state.device_identifier,
                    identity=self._identity,
                    agent_version=self._config.agent_version,
                )
                policy = self._client.get_policy()
                active = self._client.get_active_session()
                breaks = self._client.get_breaks(
                    active["id"] if isinstance(active, dict) else None
                )
                try:
                    tasks = self._client.get_agent_tasks()
                except AgentApiError:
                    tasks = []
                out.update(
                    {
                        "ok": True,
                        "device": device,
                        "policy": policy,
                        "active": active,
                        "breaks": breaks,
                        "tasks": tasks,
                    }
                )
            except AgentApiError as exc:
                out["error"] = exc
            return out

        def done(res: dict[str, Any]) -> None:
            if not res.get("ok"):
                err: AgentApiError | None = res.get("error")
                if err and err.is_auth_expired:
                    self._handle_expired_token()
                    return
                if err and err.is_network_error:
                    self._mark_offline()
                else:
                    logger.warning("Device/policy bootstrap failed: %s", err)
                return

            self._mark_online()
            policy = res["policy"]
            old_policy = self.state.tracking_policy
            self.state.device_registered = True
            self.state.employee_name = policy.get("full_name", "")
            self.state.employee_code = policy.get("employee_code", "")
            self.state.employee_email = policy.get("email", self.state.employee_email)
            self.state.department_name = policy.get("department_name", "")
            self.state.tracking_policy = policy.get("tracking_policy", "standard")
            self.state.idle_threshold_seconds = int(
                policy.get("idle_threshold_seconds", 300)
            )
            self.state.heartbeat_interval_seconds = int(
                policy.get("heartbeat_interval_seconds", 30)
            )
            self.state.screenshots_enabled = bool(
                policy.get("screenshots_enabled", True)
            )
            self.state.screenshot_interval_seconds = int(
                policy.get("screenshot_interval_seconds", 300)
            )
            self.state.screenshot_image_format = str(
                policy.get("screenshot_image_format", "jpeg")
            )
            self.state.screenshot_image_quality = int(
                policy.get("screenshot_image_quality", 75)
            )
            self.state.allow_privacy_pause = bool(
                policy.get("allow_privacy_pause", True)
            )
            self.state.excluded_app_keywords = list(
                policy.get("excluded_app_keywords", [])
            )
            self.state.app_classifications = dict(
                policy.get("app_classifications", {})
            )
            self.state.website_classifications = dict(
                policy.get("website_classifications", {})
            )
            self.state.track_websites = bool(policy.get("track_websites", True))
            if old_policy and old_policy != self.state.tracking_policy:
                self._emit_notification(
                    "Tracking Policy Updated",
                    f"Active policy set to {self.state.tracking_policy}.",
                )

            active = res.get("active")
            if isinstance(active, dict):
                self._apply_backend_session(active)
                logger.info("Restored active session %s from backend.", active.get("id"))
            elif self.state.session_id is None:
                self.state.work_status = "not_started"
            if isinstance(res.get("tasks"), list):
                self.state.assigned_tasks = list(res["tasks"])

            breaks = res.get("breaks")
            if isinstance(breaks, list) and breaks:
                self.state.breaks_history = breaks[:15]
            else:
                self.state.breaks_history = self._store.list_recent_breaks()

            self._emit_state()
            self.trigger_sync_now()

        self._run_bg(work, done)

    def _apply_backend_session(self, session: dict[str, Any]) -> None:
        self.state.session_id = session.get("id")
        self.state.session_started_at = session.get("started_at")
        self.state.active_seconds = int(session.get("active_seconds", 0))
        self.state.idle_seconds = int(session.get("idle_seconds", 0))
        self.state.break_seconds = int(session.get("break_seconds", 0))
        self.state.session_seconds = max(
            int(session.get("total_duration_seconds", 0)),
            self.state.active_seconds + self.state.idle_seconds + self.state.break_seconds,
        )
        status = session.get("status", "ended")
        if status == "on_break":
            self.state.work_status = "on_break"
        elif status == "active":
            self.state.work_status = "idle" if self._idle_detector.is_idle else "active"
        else:
            self.state.work_status = "not_started"
            self.state.session_id = None
            self.state.session_started_at = None

    def start_work(self) -> None:
        if self.state.session_id is not None and self.state.work_status != "not_started":
            return

        current_app = (
            self._app_tracker.current_sample.application_name
            if self._app_tracker.current_sample
            else None
        )

        def work() -> dict[str, Any]:
            try:
                sess = self._client.start_work_session(
                    device_identifier=self.state.device_identifier,
                    application_name=current_app,
                )
                return {"ok": True, "session": sess}
            except AgentApiError as exc:
                return {"ok": False, "error": exc}

        def done(res: dict[str, Any]) -> None:
            if not res.get("ok"):
                err: AgentApiError = res["error"]
                if err.is_auth_expired:
                    self._handle_expired_token()
                    return
                if err.status_code == 409:
                    self._bootstrap_session_from_backend()
                    return
                if err.is_network_error:
                    self._mark_offline()
                    self._emit_notification(
                        "Cannot Start Work Offline",
                        "Connect to the backend to start an authorized work session.",
                    )
                else:
                    self.notify_user.emit("Start Work Failed", err.message)
                return

            self._mark_online()
            self._idle_detector.reset()
            self._app_tracker.reset()
            self._heartbeat_elapsed = 0
            self._screenshot_elapsed = 0
            self._apply_backend_session(res["session"])
            self.state.last_screenshot_status = (
                "Visible capture active" if self.state.screenshots_enabled else "Disabled by policy"
            )
            self._emit_notification(
                "Work Session Started",
                f"Tracking active on {self.state.device_name}.",
            )
            self._emit_state()

        self._run_bg(work, done)

    def stop_work(self) -> None:
        if not self.state.session_id:
            return
        sid = self.state.session_id
        self._flush_current_app_segment()
        self._stop_and_clear_task_timer(emit=False)

        def work() -> dict[str, Any]:
            try:
                self._sync_buffered_items_blocking()
                sess = self._client.end_work_session(
                    session_id=sid,
                    device_identifier=self.state.device_identifier,
                )
                return {"ok": True, "session": sess}
            except AgentApiError as exc:
                return {"ok": False, "error": exc}

        def done(res: dict[str, Any]) -> None:
            if not res.get("ok"):
                err: AgentApiError = res["error"]
                if err.is_auth_expired:
                    self._handle_expired_token()
                    return
                if err.is_network_error:
                    self._mark_offline()
                    self._queue_activity_event("SESSION_ENDED", sid, duration_seconds=self.state.active_seconds)
                    self._emit_notification(
                        "Work Session Stopped Offline",
                        "Session end queued for synchronization.",
                    )
                else:
                    self.notify_user.emit("Stop Work Error", err.message)
                    return
            else:
                self._mark_online()
                self._emit_notification(
                    "Work Session Stopped",
                    "Monitoring stopped and events synchronized.",
                )

            self.state.session_id = None
            self.state.session_started_at = None
            self.state.work_status = "not_started"
            self.state.current_break_type = None
            self.state.current_application = None
            self.state.current_process_id = None
            self.state.current_website_domain = None
            self.state.last_screenshot_status = "Inactive outside work session"
            self._idle_detector.reset()
            self._app_tracker.reset()
            self._website_tracker.reset()
            self._emit_state()

        self._run_bg(work, done)

    def start_break(self, break_type: str, reason: str | None = None) -> None:
        if not self.state.session_id or self.state.work_status == "on_break":
            return
        sid = self.state.session_id
        now_iso = datetime.now(UTC).isoformat()
        self._flush_current_app_segment()
        if self.state.active_task_status == "running":
            self.pause_task_timer(reason="Break started", emit=False)

        def work() -> dict[str, Any]:
            try:
                sess = self._client.start_break(
                    session_id=sid,
                    device_identifier=self.state.device_identifier,
                    break_type=break_type,
                    reason=reason,
                )
                return {"ok": True, "session": sess}
            except AgentApiError as exc:
                return {"ok": False, "error": exc}

        def done(res: dict[str, Any]) -> None:
            if not res.get("ok"):
                err: AgentApiError = res["error"]
                if err.is_auth_expired:
                    self._handle_expired_token()
                    return
                if err.is_network_error:
                    self._mark_offline()
                    self._queue_activity_event("BREAK_STARTED", sid, metadata={"break_type": break_type})
                else:
                    self.notify_user.emit("Start Break Failed", err.message)
                    return
            else:
                self._mark_online()
                self._apply_backend_session(res["session"])

            self.state.work_status = "on_break"
            self.state.current_break_type = break_type
            self._store.record_break_start(break_type, reason, now_iso)
            self.state.breaks_history = self._store.list_recent_breaks()
            self.state.last_screenshot_status = "Paused during break"
            self._emit_notification(
                "Break Started",
                f"{break_type.title()} break started. Monitoring paused.",
            )
            self._emit_state()

        self._run_bg(work, done)

    def end_break(self) -> None:
        if not self.state.session_id or self.state.work_status != "on_break":
            return
        sid = self.state.session_id
        now_iso = datetime.now(UTC).isoformat()

        def work() -> dict[str, Any]:
            try:
                sess = self._client.end_break(
                    session_id=sid,
                    device_identifier=self.state.device_identifier,
                )
                return {"ok": True, "session": sess}
            except AgentApiError as exc:
                return {"ok": False, "error": exc}

        def done(res: dict[str, Any]) -> None:
            if not res.get("ok"):
                err: AgentApiError = res["error"]
                if err.is_auth_expired:
                    self._handle_expired_token()
                    return
                if err.is_network_error:
                    self._mark_offline()
                    self._queue_activity_event("BREAK_ENDED", sid)
                else:
                    self.notify_user.emit("End Break Failed", err.message)
                    return
            else:
                self._mark_online()
                self._apply_backend_session(res["session"])

            self._store.record_break_end(now_iso, 0)
            self.state.breaks_history = self._store.list_recent_breaks()
            self.state.work_status = "active"
            self.state.current_break_type = None
            self.state.last_screenshot_status = (
                "Visible capture active" if self.state.screenshots_enabled else "Disabled by policy"
            )
            self._emit_notification("Break Ended", "Work session resumed.")
            self._emit_state()

        self._run_bg(work, done)

    def logout(self) -> None:
        self._tick_timer.stop()
        self._client.set_access_token(None)
        self._store.delete_kv("auth_token_dpapi")
        self._store.delete_kv("session_snapshot")
        self.state.authenticated = False
        self.state.session_id = None
        self.state.session_started_at = None
        self.state.work_status = "not_started"
        self.state.session_seconds = 0
        self.state.active_seconds = 0
        self.state.idle_seconds = 0
        self.state.break_seconds = 0
        self.state.current_application = None
        self.state.assigned_tasks = []
        self.state.active_task_id = None
        self.state.active_task_title = None
        self.state.active_task_project_id = None
        self.state.active_task_status = "stopped"
        self.state.active_task_seconds = 0
        self.state.active_task_started_at = None
        self._active_task_segment_seconds = 0
        self._task_segment_started_at = None
        self._emit_state()

    def refresh_assigned_tasks(self) -> None:
        if not self.state.authenticated:
            return

        def work() -> dict[str, Any]:
            try:
                tasks = self._client.get_agent_tasks()
                return {"ok": True, "tasks": tasks}
            except AgentApiError as exc:
                return {"ok": False, "error": exc}

        def done(res: dict[str, Any]) -> None:
            if res.get("ok"):
                self._mark_online()
                self.state.assigned_tasks = list(res.get("tasks", []))
                self._emit_state()
                return
            err: AgentApiError | None = res.get("error")
            if err and err.is_auth_expired:
                self._handle_expired_token()
            elif err and err.is_network_error:
                self._mark_offline()
                self._emit_state()

        self._run_bg(work, done)

    def start_task_timer(
        self,
        task_id: str,
        task_title: str = "",
        project_id: str | None = None,
    ) -> bool:
        if not self.state.session_id or self.state.work_status == "not_started":
            self.notify_user.emit(
                "Task Timer Blocked",
                "Start an authorized work session before tracking task time.",
            )
            return False
        if self.state.work_status == "on_break":
            self.notify_user.emit(
                "Task Timer Blocked",
                "End your break before starting a task timer.",
            )
            return False
        if (
            self.state.active_task_status in ("running", "paused")
            and self.state.active_task_id
            and self.state.active_task_id != task_id
        ):
            self.notify_user.emit(
                "Conflicting Task Timer",
                f"Stop '{self.state.active_task_title or self.state.active_task_id}' before starting another task.",
            )
            return False
        if self.state.active_task_id == task_id and self.state.active_task_status == "paused":
            return self.resume_task_timer()
        if self.state.active_task_id == task_id and self.state.active_task_status == "running":
            return True

        resolved_title = task_title
        resolved_project = project_id
        for item in self.state.assigned_tasks:
            if str(item.get("id")) == str(task_id):
                if not resolved_title:
                    resolved_title = str(item.get("title") or task_id)
                if resolved_project is None:
                    resolved_project = item.get("project_id")
                break

        now_iso = datetime.now(UTC).isoformat()
        self.state.active_task_id = task_id
        self.state.active_task_title = resolved_title or task_id
        self.state.active_task_project_id = resolved_project
        self.state.active_task_status = "running"
        self.state.active_task_seconds = 0
        self.state.active_task_started_at = now_iso
        self._active_task_segment_seconds = 0
        self._task_segment_started_at = now_iso
        self._emit_notification(
            "Task Timer Started",
            f"Tracking time for '{self.state.active_task_title}'.",
        )
        self._emit_state()
        return True

    def pause_task_timer(self, reason: str | None = None, *, emit: bool = True) -> bool:
        if self.state.active_task_status != "running" or not self.state.active_task_id:
            return False
        self._flush_active_task_segment(notes=reason)
        self.state.active_task_status = "paused"
        if emit:
            self._emit_notification(
                "Task Timer Paused",
                f"Paused timer for '{self.state.active_task_title or self.state.active_task_id}'.",
            )
            self._emit_state()
        return True

    def resume_task_timer(self) -> bool:
        if not self.state.active_task_id or self.state.active_task_status != "paused":
            return False
        if not self.state.session_id or self.state.work_status in ("not_started", "on_break"):
            self.notify_user.emit(
                "Cannot Resume Task Timer",
                "Ensure your work session is active and not on break.",
            )
            return False
        now_iso = datetime.now(UTC).isoformat()
        self.state.active_task_status = "running"
        self._task_segment_started_at = now_iso
        self._active_task_segment_seconds = 0
        self._emit_notification(
            "Task Timer Resumed",
            f"Resumed '{self.state.active_task_title or self.state.active_task_id}'.",
        )
        self._emit_state()
        return True

    def stop_task_timer(self) -> bool:
        if not self.state.active_task_id:
            return False
        title = self.state.active_task_title or self.state.active_task_id
        self._stop_and_clear_task_timer(emit=False)
        self._emit_notification("Task Timer Stopped", f"Saved time logged on '{title}'.")
        self._emit_state()
        if self.state.backend_online and not self.state.offline_mode:
            self.trigger_sync_now()
        return True

    def _flush_active_task_segment(self, notes: str | None = None) -> None:
        if not self.state.active_task_id:
            return
        dur = max(0, int(self._active_task_segment_seconds))
        if dur <= 0:
            return
        now = datetime.now(UTC)
        ended_at = now.isoformat()
        started_at = self._task_segment_started_at or (now - timedelta(seconds=dur)).isoformat()
        entry_uuid = f"tentry-{uuid.uuid4()}"
        self._store.enqueue_task_time_entry(
            entry_uuid=entry_uuid,
            task_id=self.state.active_task_id,
            task_title=self.state.active_task_title or "",
            project_id=self.state.active_task_project_id,
            work_session_id=self.state.session_id,
            started_at=started_at,
            ended_at=ended_at,
            duration_seconds=dur,
            notes=notes,
            created_at=ended_at,
        )
        self._active_task_segment_seconds = 0
        self._task_segment_started_at = ended_at

    def _stop_and_clear_task_timer(self, *, emit: bool = True) -> None:
        self._flush_active_task_segment()
        self.state.active_task_id = None
        self.state.active_task_title = None
        self.state.active_task_project_id = None
        self.state.active_task_status = "stopped"
        self.state.active_task_seconds = 0
        self.state.active_task_started_at = None
        self._active_task_segment_seconds = 0
        self._task_segment_started_at = None
        if emit:
            self._emit_state()

    def _handle_expired_token(self) -> None:
        self._tick_timer.stop()
        self._client.set_access_token(None)
        self._store.delete_kv("auth_token_dpapi")
        self.state.authenticated = False
        self.session_expired.emit("Your login session expired. Please sign in again.")
        self._emit_state()

    def _mark_offline(self) -> None:
        if not self._was_offline:
            self._was_offline = True
            self.state.offline_mode = True
            self.state.backend_online = False
            self._emit_notification(
                "Internet Disconnected",
                "Working in offline mode. Tracking events are queued locally.",
            )

    def _mark_online(self) -> None:
        if self._was_offline:
            self._was_offline = False
            self.state.offline_mode = False
            self.state.backend_online = True
            self._emit_notification(
                "Internet Reconnected",
                "Connection restored. Synchronizing pending tracking events.",
            )
        else:
            self.state.offline_mode = False
            self.state.backend_online = True
        self.state.last_synced_at = datetime.now(UTC).isoformat()

    def _on_second_tick(self) -> None:
        if not self.state.authenticated:
            return

        if self.state.session_id is not None and self.state.work_status != "not_started":
            self.state.session_seconds += 1
            if self.state.work_status == "on_break":
                self.state.break_seconds += 1
            else:
                idle_res = self._idle_detector.poll(
                    self.state.idle_threshold_seconds, step_seconds=1
                )
                if idle_res.is_idle:
                    self.state.idle_seconds += 1
                    self.state.work_status = "idle"
                else:
                    self.state.active_seconds += 1
                    self.state.work_status = "active"
                    if self.state.active_task_id and self.state.active_task_status == "running":
                        self.state.active_task_seconds += 1
                        self._active_task_segment_seconds += 1

                if idle_res.transitioned:
                    if idle_res.is_idle:
                        # Flush active segments cleanly before entering idle so idle is never counted as productive app time
                        self._flush_current_app_segment()
                    ev_type = "USER_IDLE" if idle_res.is_idle else "USER_ACTIVE"
                    self._send_or_queue_activity(
                        event_type=ev_type,
                        duration_seconds=idle_res.previous_state_duration_seconds,
                        idle_seconds=idle_res.os_idle_seconds if idle_res.is_idle else 0,
                    )

            self._app_poll_elapsed += 1
            if self._app_poll_elapsed >= 5:
                self._app_poll_elapsed = 0
                if (
                    self.state.work_status == "active"
                    and self.state.tracking_policy != "disabled"
                ):
                    finished = self._app_tracker.poll()
                    curr = self._app_tracker.current_sample
                    if curr is not None:
                        exe = curr.executable_name
                        self.state.current_application = curr.application_name
                        self.state.current_process_id = curr.process_id
                        self.state.current_app_classification = (
                            self.state.app_classifications.get(exe, "unclassified")
                        )
                    if finished is not None:
                        self._send_or_queue_app_segment(finished)

                    finished_site = self._website_tracker.poll_from_app(
                        curr, enabled=self.state.track_websites
                    )
                    if self._website_tracker.current_site is not None:
                        dom = self._website_tracker.current_site.domain
                        self.state.current_website_domain = dom
                        self.state.current_website_classification = (
                            self.state.website_classifications.get(dom, "unclassified")
                        )
                    else:
                        self.state.current_website_domain = None
                    if finished_site is not None:
                        self._send_or_queue_website_segment(finished_site)

            self._screenshot_elapsed += 1
            if (
                self.state.work_status == "active"
                and self.state.screenshot_interval_seconds > 0
                and self._screenshot_elapsed >= self.state.screenshot_interval_seconds
            ):
                self._screenshot_elapsed = 0
                self._capture_and_queue_screenshot()

        self._heartbeat_elapsed += 1
        hb_interval = max(10, self.state.heartbeat_interval_seconds)
        if self._heartbeat_elapsed >= hb_interval:
            self._heartbeat_elapsed = 0
            self._send_heartbeat()

        self._sync_elapsed += 1
        if self._sync_elapsed >= 20:
            self._sync_elapsed = 0
            if self.state.pending_sync_count > 0:
                self.trigger_sync_now()

        self._policy_refresh_elapsed += 1
        if self._policy_refresh_elapsed >= 120:
            self._policy_refresh_elapsed = 0
            self._bootstrap_session_from_backend()

        self._emit_state()

    def _flush_current_app_segment(self) -> None:
        seg = self._app_tracker.flush()
        if seg is not None:
            self._send_or_queue_app_segment(seg)
        site_seg = self._website_tracker.flush()
        if site_seg is not None:
            self._send_or_queue_website_segment(site_seg)

    def _queue_activity_event(
        self,
        event_type: str,
        session_id: str | None,
        duration_seconds: int = 0,
        idle_seconds: int = 0,
        metadata: dict[str, Any] | None = None,
    ) -> str:
        cid = f"evt-{uuid.uuid4()}"
        now_iso = datetime.now(UTC).isoformat()
        self._store.enqueue_activity_event(
            client_event_id=cid,
            event_type=event_type,
            occurred_at=now_iso,
            payload={
                "session_id": session_id,
                "duration_seconds": duration_seconds,
                "idle_seconds": idle_seconds,
                "application_name": self.state.current_application,
                "metadata": metadata,
            },
        )
        return cid

    def _send_or_queue_activity(
        self,
        *,
        event_type: str,
        duration_seconds: int = 0,
        idle_seconds: int = 0,
    ) -> None:
        cid = f"evt-{uuid.uuid4()}"
        now = datetime.now(UTC)
        sid = self.state.session_id
        app_name = self.state.current_application

        def work() -> AgentApiError | None:
            try:
                self._client.send_activity_event(
                    device_identifier=self.state.device_identifier,
                    session_id=sid,
                    event_type=event_type,
                    occurred_at=now,
                    duration_seconds=duration_seconds,
                    idle_seconds=idle_seconds,
                    application_name=app_name,
                    client_event_id=cid,
                )
                return None
            except AgentApiError as exc:
                if exc.is_network_error or (exc.status_code and exc.status_code >= 500):
                    self._store.enqueue_activity_event(
                        client_event_id=cid,
                        event_type=event_type,
                        occurred_at=now.isoformat(),
                        payload={
                            "session_id": sid,
                            "duration_seconds": duration_seconds,
                            "idle_seconds": idle_seconds,
                            "application_name": app_name,
                        },
                    )
                return exc

        def done(err: AgentApiError | None) -> None:
            if err is None:
                self._mark_online()
            elif err.is_auth_expired:
                self._handle_expired_token()
            elif err.is_network_error:
                self._mark_offline()
            self._emit_state()

        self._run_bg(work, done)

    def _send_or_queue_app_segment(self, seg: Any) -> None:
        cid = f"app-{uuid.uuid4()}"
        sid = self.state.session_id
        item = {
            "client_event_id": cid,
            "application_name": seg.application_name,
            "executable_name": seg.executable_name,
            "process_id": getattr(seg, "process_id", None),
            "is_idle_excluded": False,
            "started_at": seg.started_at.isoformat(),
            "ended_at": seg.ended_at.isoformat(),
            "duration_seconds": seg.duration_seconds,
        }

        def work() -> AgentApiError | None:
            try:
                self._client.send_app_usage_batch(
                    device_identifier=self.state.device_identifier,
                    session_id=sid,
                    items=[item],
                )
                return None
            except AgentApiError as exc:
                if exc.is_network_error or (exc.status_code and exc.status_code >= 500):
                    self._store.enqueue_app_usage(
                        client_event_id=cid,
                        session_id=sid,
                        application_name=seg.application_name,
                        executable_name=seg.executable_name,
                        started_at=seg.started_at.isoformat(),
                        ended_at=seg.ended_at.isoformat(),
                        duration_seconds=seg.duration_seconds,
                        process_id=getattr(seg, "process_id", None),
                    )
                return exc

        def done(err: AgentApiError | None) -> None:
            if err is None:
                self._mark_online()
            elif err.is_network_error:
                self._mark_offline()
            self._emit_state()

        self._run_bg(work, done)

    def _send_or_queue_website_segment(self, seg: Any) -> None:
        cid = f"web-{uuid.uuid4()}"
        sid = self.state.session_id
        item = {
            "client_event_id": cid,
            "domain": seg.domain,
            "browser_name": seg.browser_name,
            "browser_executable": seg.browser_executable,
            "started_at": seg.started_at.isoformat(),
            "ended_at": seg.ended_at.isoformat(),
            "duration_seconds": seg.duration_seconds,
        }

        def work() -> AgentApiError | None:
            try:
                self._client.send_website_usage_batch(
                    device_identifier=self.state.device_identifier,
                    session_id=sid,
                    items=[item],
                )
                return None
            except AgentApiError as exc:
                if exc.is_network_error or (exc.status_code and exc.status_code >= 500):
                    self._store.enqueue_website_usage(
                        client_event_id=cid,
                        session_id=sid,
                        domain=seg.domain,
                        browser_name=seg.browser_name,
                        browser_executable=seg.browser_executable,
                        started_at=seg.started_at.isoformat(),
                        ended_at=seg.ended_at.isoformat(),
                        duration_seconds=seg.duration_seconds,
                    )
                return exc

        def done(err: AgentApiError | None) -> None:
            if err is None:
                self._mark_online()
            elif err.is_network_error:
                self._mark_offline()
            self._emit_state()

        self._run_bg(work, done)

    def _capture_and_queue_screenshot(self) -> None:
        if not self.state.session_id:
            return
        cid = f"shot-{uuid.uuid4()}"
        outcome = self._screenshot_monitor.attempt_capture(
            session_active=self.state.work_status == "active",
            screenshots_enabled=self.state.screenshots_enabled,
            privacy_paused=self.state.privacy_paused,
            foreground_sample=self._app_tracker.current_sample,
            excluded_keywords=self.state.excluded_app_keywords,
            client_event_id=cid,
            image_format=self.state.screenshot_image_format,
            image_quality=self.state.screenshot_image_quality,
        )
        if not outcome.captured or outcome.file_path is None:
            self.state.last_screenshot_status = (
                f"Skipped ({outcome.skipped_reason})"
                if outcome.skipped_reason
                else "Skipped"
            )
            self._emit_state()
            return

        captured_iso = (outcome.captured_at or datetime.now(UTC)).isoformat()
        sid = self.state.session_id
        app_name = outcome.active_application
        shot_path = outcome.file_path

        self._store.enqueue_screenshot(
            client_event_id=cid,
            session_id=sid,
            file_path=str(shot_path),
            captured_at=captured_iso,
            active_application=app_name,
        )
        self.state.last_screenshot_status = "Uploading..."
        self._emit_state()

        def work() -> AgentApiError | None:
            try:
                self._client.upload_screenshot(
                    file_path=shot_path,
                    device_identifier=self.state.device_identifier,
                    session_id=sid,
                    captured_at=captured_iso,
                    active_application=app_name,
                    client_event_id=cid,
                )
                self._store.mark_screenshot_synced(cid)
                try:
                    shot_path.unlink(missing_ok=True)
                except OSError:
                    pass
                return None
            except AgentApiError as exc:
                return exc

        def done(err: AgentApiError | None) -> None:
            if err is None:
                self._mark_online()
                self.state.last_screenshot_status = (
                    f"Captured & uploaded ({datetime.now().strftime('%H:%M:%S')})"
                )
            elif err.is_auth_expired:
                self._handle_expired_token()
            elif err.is_network_error:
                self._mark_offline()
                self.state.last_screenshot_status = "Queued offline for sync"
            else:
                self.state.last_screenshot_status = f"Upload warning: {err.message}"
            self._emit_state()

        self._run_bg(work, done)

    def _send_heartbeat(self) -> None:
        conn_status = (
            "idle"
            if self.state.work_status == "idle"
            else "connected"
        )
        sid = self.state.session_id
        app_name = self.state.current_application
        now = datetime.now(UTC)

        def work() -> AgentApiError | None:
            try:
                self._client.send_heartbeat(
                    device_identifier=self.state.device_identifier,
                    agent_version=self._config.agent_version,
                    current_session_id=sid,
                    connection_status=conn_status,
                    current_application=app_name,
                    timestamp=now,
                )
                return None
            except AgentApiError as exc:
                return exc

        def done(err: AgentApiError | None) -> None:
            if err is None:
                self._mark_online()
            elif err.is_auth_expired:
                self._handle_expired_token()
            elif err.is_network_error:
                self._mark_offline()
            self._emit_state()

        self._run_bg(work, done)

    def _sync_buffered_items_blocking(self) -> int:
        synced_total = 0

        events = self._store.list_unsynced_activity_events(limit=100)
        if events:
            payload_events = [
                {
                    "client_event_id": e["client_event_id"],
                    "event_type": e["event_type"],
                    "occurred_at": e["occurred_at"],
                    "session_id": e.get("session_id"),
                    "duration_seconds": int(e.get("duration_seconds", 0)),
                    "idle_seconds": int(e.get("idle_seconds", 0)),
                    "application_name": e.get("application_name"),
                    "metadata": e.get("metadata"),
                }
                for e in events
            ]
            res = self._client.sync_offline_events(
                device_identifier=self.state.device_identifier,
                events=payload_events,
            )
            synced_ids = list(res.get("synced_event_ids", []))
            self._store.mark_activity_events_synced(synced_ids)
            synced_total += len(synced_ids)

        apps = self._store.list_unsynced_app_usage(limit=100)
        if apps:
            items = [
                {
                    "client_event_id": a["client_event_id"],
                    "application_name": a["application_name"],
                    "executable_name": a["executable_name"],
                    "process_id": a.get("process_id"),
                    "started_at": a["started_at"],
                    "ended_at": a["ended_at"],
                    "duration_seconds": int(a["duration_seconds"]),
                }
                for a in apps
            ]
            self._client.send_app_usage_batch(
                device_identifier=self.state.device_identifier,
                session_id=self.state.session_id,
                items=items,
            )
            self._store.mark_app_usage_synced([a["client_event_id"] for a in apps])
            synced_total += len(apps)

        websites = self._store.list_unsynced_website_usage(limit=100)
        if websites:
            web_items = [
                {
                    "client_event_id": w["client_event_id"],
                    "domain": w["domain"],
                    "browser_name": w["browser_name"],
                    "browser_executable": w["browser_executable"],
                    "started_at": w["started_at"],
                    "ended_at": w["ended_at"],
                    "duration_seconds": int(w["duration_seconds"]),
                }
                for w in websites
            ]
            self._client.send_website_usage_batch(
                device_identifier=self.state.device_identifier,
                session_id=self.state.session_id,
                items=web_items,
            )
            self._store.mark_website_usage_synced([w["client_event_id"] for w in websites])
            synced_total += len(websites)

        shots = self._store.list_unsynced_screenshots(limit=10)
        for shot in shots:
            shot_path = Path(shot["file_path"])
            if not shot_path.exists():
                self._store.mark_screenshot_synced(shot["client_event_id"])
                continue
            self._client.upload_screenshot(
                file_path=shot_path,
                device_identifier=self.state.device_identifier,
                session_id=shot["session_id"],
                captured_at=shot["captured_at"],
                active_application=shot.get("active_application"),
                client_event_id=shot["client_event_id"],
            )
            self._store.mark_screenshot_synced(shot["client_event_id"])
            try:
                shot_path.unlink(missing_ok=True)
            except OSError:
                pass
            synced_total += 1

        task_entries = [
            t
            for t in self._store.list_unsynced_task_time_entries(limit=100)
            if int(t.get("duration_seconds", 0)) >= 1
        ]
        if task_entries:
            payload = [
                {
                    "client_event_id": t["entry_uuid"],
                    "task_id": t["task_id"],
                    "work_session_id": t.get("work_session_id"),
                    "started_at": t["started_at"],
                    "ended_at": t["ended_at"],
                    "duration_seconds": int(t["duration_seconds"]),
                    "notes": t.get("notes"),
                }
                for t in task_entries
            ]
            res = self._client.sync_task_time_entries(
                device_identifier=self.state.device_identifier,
                entries=payload,
            )
            synced_uuids = list(res.get("synced_event_ids", []))
            if not synced_uuids and res.get("accepted", 0) > 0:
                synced_uuids = [t["entry_uuid"] for t in task_entries]
            self._store.mark_task_time_entries_synced(synced_uuids)
            synced_total += len(synced_uuids)

        return synced_total

    def trigger_sync_now(self) -> None:
        if self._sync_in_flight or not self.state.authenticated:
            return
        self._sync_in_flight = True

        def work() -> tuple[int, AgentApiError | None]:
            try:
                count = self._sync_buffered_items_blocking()
                return count, None
            except AgentApiError as exc:
                return 0, exc

        def done(res: tuple[int, AgentApiError | None]) -> None:
            self._sync_in_flight = False
            count, err = res
            if err is None:
                self._mark_online()
                if count > 0:
                    self._emit_notification(
                        "Events Synchronized",
                        f"Uploaded {count} queued tracking event(s).",
                    )
            elif err.is_auth_expired:
                self._handle_expired_token()
            elif err.is_network_error:
                self._mark_offline()
            self._emit_state()

        self._run_bg(work, done)
