from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
from PySide6.QtWidgets import QApplication

from workforce360_agent.api.client import AgentApiError, BackendClient
from workforce360_agent.core.config import AgentConfig, DeviceIdentity
from workforce360_agent.core.logging import MemoryRingLogHandler
from workforce360_agent.core.secure_storage import protect_secret, unprotect_secret
from workforce360_agent.monitors.screenshot_monitor import ScreenshotMonitor
from workforce360_agent.monitors.windows_apps import (
    ForegroundAppSample,
    WindowsForegroundAppTracker,
    is_privacy_excluded,
)
from workforce360_agent.monitors.windows_idle import (
    WindowsIdleDetector,
    get_windows_idle_milliseconds,
)
from workforce360_agent.storage.local_store import LocalStore
from workforce360_agent.ui.main_window import MainWindow


def test_dpapi_token_round_trip() -> None:
    secret = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.sample.signature"
    protected = protect_secret(secret)
    assert protected != secret
    assert unprotect_secret(protected) == secret
    assert unprotect_secret("corrupted-value") is None


def test_windows_idle_detector_transitions() -> None:
    fake_idle_ms = 0
    detector = WindowsIdleDetector(idle_ms_provider=lambda: fake_idle_ms)

    # Active at t=1..3
    for _ in range(3):
        r = detector.poll(idle_threshold_seconds=10, step_seconds=1)
        assert r.is_idle is False
        assert r.transitioned is False

    # Cross threshold -> Idle transition
    fake_idle_ms = 12_000
    r_idle = detector.poll(idle_threshold_seconds=10, step_seconds=1)
    assert r_idle.is_idle is True
    assert r_idle.transitioned is True
    assert r_idle.previous_state_duration_seconds == 3

    # Input resumes -> Active transition
    fake_idle_ms = 200
    r_back = detector.poll(idle_threshold_seconds=10, step_seconds=1)
    assert r_back.is_idle is False
    assert r_back.transitioned is True

    # Real Windows API call returns a non-negative integer safely
    assert get_windows_idle_milliseconds() >= 0


def test_foreground_app_tracker_and_privacy_exclusion() -> None:
    samples = [
        ForegroundAppSample("Visual Studio Code", "code.exe", "main.py - Workforce360"),
        ForegroundAppSample("Visual Studio Code", "code.exe", "client.py - Workforce360"),
        ForegroundAppSample("1Password", "1password.exe", "1Password Vault"),
    ]
    idx = {"i": 0}

    def sampler() -> ForegroundAppSample:
        return samples[idx["i"]]

    tracker = WindowsForegroundAppTracker(sampler=sampler)
    t0 = datetime(2026, 12, 16, 9, 0, 0, tzinfo=UTC)
    assert tracker.poll(t0) is None
    idx["i"] = 1
    assert tracker.poll(t0 + timedelta(seconds=15)) is None

    idx["i"] = 2
    finished = tracker.poll(t0 + timedelta(seconds=45))
    assert finished is not None
    assert finished.executable_name == "code.exe"
    assert finished.duration_seconds == 45

    assert is_privacy_excluded(samples[2], ["1password", "login"]) is True
    assert is_privacy_excluded(samples[0], ["1password", "login"]) is False


def test_screenshot_monitor_respects_session_policy_and_privacy(tmp_path: Path) -> None:
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
    mon = ScreenshotMonitor(
        staging_dir=tmp_path / "shots",
        screen_capturer=lambda: png_bytes,
    )
    app_ok = ForegroundAppSample("VS Code", "code.exe", "editor")
    app_secret = ForegroundAppSample("Chrome", "chrome.exe", "Sign in to Banking")

    # Blocked outside work session
    r1 = mon.attempt_capture(
        session_active=False,
        screenshots_enabled=True,
        privacy_paused=False,
        foreground_sample=app_ok,
        excluded_keywords=["sign in"],
        client_event_id="s1",
    )
    assert r1.captured is False

    # Blocked when privacy paused
    r2 = mon.attempt_capture(
        session_active=True,
        screenshots_enabled=True,
        privacy_paused=True,
        foreground_sample=app_ok,
        excluded_keywords=["sign in"],
        client_event_id="s2",
    )
    assert r2.captured is False

    # Blocked on login/excluded title
    r3 = mon.attempt_capture(
        session_active=True,
        screenshots_enabled=True,
        privacy_paused=False,
        foreground_sample=app_secret,
        excluded_keywords=["sign in"],
        client_event_id="s3",
    )
    assert r3.captured is False

    # Allowed during active session on non-excluded app
    r4 = mon.attempt_capture(
        session_active=True,
        screenshots_enabled=True,
        privacy_paused=False,
        foreground_sample=app_ok,
        excluded_keywords=["sign in"],
        client_event_id="s4",
    )
    assert r4.captured is True
    assert r4.file_path is not None and r4.file_path.exists()


def test_offline_queue_deduplication_and_session_restore(tmp_path: Path) -> None:
    db_path = tmp_path / "agent_local.db"
    store = LocalStore(db_path)
    store.initialize()

    store.enqueue_activity_event(
        client_event_id="cid-1",
        event_type="USER_ACTIVE",
        occurred_at="2026-12-16T10:00:00+00:00",
        payload={"duration_seconds": 60},
    )
    # Duplicate ignored
    store.enqueue_activity_event(
        client_event_id="cid-1",
        event_type="USER_ACTIVE",
        occurred_at="2026-12-16T10:00:00+00:00",
        payload={"duration_seconds": 60},
    )
    store.enqueue_app_usage(
        client_event_id="app-1",
        session_id="sess-1",
        application_name="VS Code",
        executable_name="code.exe",
        started_at="2026-12-16T10:00:00+00:00",
        ended_at="2026-12-16T10:05:00+00:00",
        duration_seconds=300,
    )
    stats = store.get_stats()
    assert stats.pending_events_count == 1
    assert stats.pending_app_usage_count == 1

    store.mark_activity_events_synced(["cid-1"])
    store.mark_app_usage_synced(["app-1"])
    stats_after = store.get_stats()
    assert stats_after.pending_events_count == 0
    assert stats_after.pending_app_usage_count == 0


def test_backend_client_login_register_session_and_sync(tmp_path: Path) -> None:
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(f"{request.method} {request.url.path}")
        if request.url.path == "/api/v1/auth/login":
            return httpx.Response(200, json={"access_token": "tok-abc"})
        if request.url.path == "/api/v1/agent/register-device":
            assert request.headers.get("Authorization") == "Bearer tok-abc"
            return httpx.Response(200, json={"id": "dev-1", "registration_status": "active"})
        if request.url.path == "/api/v1/sessions/start":
            return httpx.Response(201, json={"id": "sess-1", "status": "active"})
        if request.url.path == "/api/v1/agent/sync-events":
            return httpx.Response(
                200,
                json={"accepted": 1, "deduplicated": 0, "synced_event_ids": ["evt-1"], "live_status": "active"},
            )
        return httpx.Response(404, json={"detail": "Not found"})

    cfg = AgentConfig(
        api_url="http://127.0.0.1:8000",
        api_v1_prefix="/api/v1",
        environment="test",
        request_timeout=3.0,
        verify_tls=True,
        local_db_path=tmp_path / "agent.db",
    )
    client = BackendClient(cfg, transport=httpx.MockTransport(handler))
    client.login("emp@example.com", "pw")
    dev = client.register_device(
        device_identifier="WIN-TEST-01",
        identity=DeviceIdentity("HOST", "Windows", "11", "AMD64"),
        agent_version="0.1.0",
    )
    assert dev["id"] == "dev-1"
    sess = client.start_work_session(device_identifier="WIN-TEST-01", application_name="Code")
    assert sess["status"] == "active"
    sync = client.sync_offline_events(
        device_identifier="WIN-TEST-01",
        events=[{"client_event_id": "evt-1", "event_type": "USER_ACTIVE", "occurred_at": "2026-12-16T10:00:00Z"}],
    )
    assert sync["accepted"] == 1


def test_main_window_offscreen_launch_and_restore(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("QT_QPA_PLATFORM", "offscreen")
    app = QApplication.instance() or QApplication([])

    db_path = tmp_path / "ui_agent.db"
    store = LocalStore(db_path)
    store.initialize()
    store.set_kv("auth_token_dpapi", protect_secret("tok-restored"))
    store.set_json(
        "session_snapshot",
        {
            "authenticated": True,
            "employee_name": "Neha Kapoor",
            "employee_code": "EMP-7001",
            "work_status": "active",
            "session_id": "sess-99",
            "session_seconds": 120,
            "active_seconds": 100,
            "idle_seconds": 20,
            "break_seconds": 0,
        },
    )

    def offline_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Offline for unit test")

    cfg = AgentConfig(
        api_url="http://127.0.0.1:8000",
        api_v1_prefix="/api/v1",
        environment="test",
        request_timeout=1.0,
        verify_tls=True,
        local_db_path=db_path,
    )
    client = BackendClient(cfg, transport=httpx.MockTransport(offline_handler))
    win = MainWindow(
        config=cfg,
        identity=DeviceIdentity("QA-PC", "Windows", "11", "AMD64"),
        client=client,
        local_store=store,
        ring_handler=MemoryRingLogHandler(),
    )
    assert win.controller.state.authenticated is True
    assert win.controller.state.session_id == "sess-99"
    assert win.controller.state.work_status == "active"
    win.prepare_exit()
    assert app is not None
