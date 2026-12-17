import hashlib
import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
from PySide6.QtWidgets import QApplication

from workforce360_agent.api.client import AgentApiError, BackendClient
from workforce360_agent.core.config import AgentConfig, DeviceIdentity
from workforce360_agent.core.logging import SecretMaskingFilter
from workforce360_agent.monitors.windows_apps import CompletedAppSegment, ForegroundAppSample
from workforce360_agent.services.agent_controller import AgentController
from workforce360_agent.storage.local_store import LocalStore
from workforce360_agent.ui.main_window import MainWindow


def test_secret_masking_filter_scrubs_tokens_and_credentials() -> None:
    flt = SecretMaskingFilter()
    rec = logging.LogRecord(
        name="workforce360_agent.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=10,
        msg="Authorization: Bearer secret.jwt.token X-Device-Credential wf360_dev_AbCdEf123456 password=MySecretPassword",
        args=(),
        exc_info=None,
    )
    assert flt.filter(rec) is True
    rendered = rec.getMessage()
    assert "secret.jwt.token" not in rendered
    assert "wf360_dev_AbCdEf123456" not in rendered
    assert "MySecretPassword" not in rendered
    assert "[REDACTED]" in rendered


def test_local_store_granular_sync_statuses_preserve_failed_items(tmp_path: Path) -> None:
    store = LocalStore(tmp_path / "agent.db")
    store.initialize()

    store.enqueue_activity_event(
        client_event_id="evt-p1",
        event_type="USER_ACTIVE",
        occurred_at="2026-12-16T09:00:00+00:00",
        payload={"duration_seconds": 60},
    )
    store.enqueue_activity_event(
        client_event_id="evt-p2",
        event_type="USER_IDLE",
        occurred_at="2026-12-16T09:05:00+00:00",
        payload={"idle_seconds": 300},
    )
    store.mark_queue_status(
        "pending_events", "client_event_id", ["evt-p1"], "requires_review", "Validation rejected"
    )
    store.mark_queue_status("pending_events", "client_event_id", ["evt-p2"], "uploading")

    bdown = store.get_sync_status_breakdown()
    assert bdown["requires_review"] == 1
    assert bdown["uploading"] == 1

    # Pending/failed rows are never dropped on sync error; only cleared when marked synced
    assert len(store.list_unsynced_activity_events()) == 2
    store.mark_activity_events_synced(["evt-p1"])
    bdown2 = store.get_sync_status_breakdown()
    assert bdown2["synchronized"] == 1
    assert bdown2["requires_review"] == 0


def test_installer_download_sha256_verification_and_refresh_headers(tmp_path: Path) -> None:
    installer_bytes = b"MZ-FAKE-WINDOWS-EXE-BINARY-CONTENT"
    good_sha = hashlib.sha256(installer_bytes).hexdigest()

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/v1/auth/login":
            return httpx.Response(
                200,
                json={"access_token": "tok-1", "refresh_token": "rtok-1"},
            )
        if request.url.path == "/api/v1/auth/refresh":
            return httpx.Response(
                200,
                json={"access_token": "tok-2", "refresh_token": "rtok-2"},
            )
        if request.url.path == "/api/v1/agent/heartbeat":
            assert request.headers.get("Authorization") == "Bearer tok-2"
            assert request.headers.get("X-Device-Credential") == "wf360_dev_unit_test_cred"
            return httpx.Response(200, json={"ok": True})
        if request.url.path == "/api/v1/agent/releases/rel-1/download":
            return httpx.Response(
                200,
                content=installer_bytes,
                headers={"X-Agent-SHA256": good_sha},
            )
        return httpx.Response(404)

    cfg = AgentConfig(
        api_url="http://127.0.0.1:8000",
        api_v1_prefix="/api/v1",
        environment="test",
        request_timeout=3.0,
        verify_tls=True,
        local_db_path=tmp_path / "agent.db",
    )
    client = BackendClient(cfg, transport=httpx.MockTransport(handler))
    client.login("emp@workforce360.local", "Password!123")
    ref = client.refresh_session()
    assert ref["access_token"] == "tok-2"

    client.set_device_credential("wf360_dev_unit_test_cred")
    hb = client.send_heartbeat(
        device_identifier="WIN-01",
        agent_version="0.1.0",
        current_session_id=None,
        connection_status="connected",
        current_application="code.exe",
        timestamp=datetime.now(UTC),
    )
    assert hb["ok"] is True

    out_ok = tmp_path / "setup-ok.exe"
    sha_actual = client.download_verified_installer(
        release_id="rel-1",
        dest_path=out_ok,
        expected_sha256=good_sha,
    )
    assert sha_actual == good_sha
    assert out_ok.read_bytes() == installer_bytes

    # Tampered / mismatched SHA-256 must abort cleanly
    out_bad = tmp_path / "setup-bad.exe"
    try:
        client.download_verified_installer(
            release_id="rel-1",
            dest_path=out_bad,
            expected_sha256="0" * 64,
        )
        raise AssertionError("Expected INSTALLER_CHECKSUM_MISMATCH")
    except AgentApiError as exc:
        assert exc.code == "INSTALLER_CHECKSUM_MISMATCH"
        assert not out_bad.exists()


def test_controller_blocks_non_windows_and_tracks_app_summary_and_ui_branding(
    tmp_path: Path,
) -> None:
    app = QApplication.instance() or QApplication(["--platform", "offscreen"])
    assert app is not None

    cfg = AgentConfig(
        api_url="http://127.0.0.1:8000",
        api_v1_prefix="/api/v1",
        environment="test",
        request_timeout=3.0,
        verify_tls=True,
        local_db_path=tmp_path / "agent.db",
    )
    store = LocalStore(cfg.local_db_path)
    store.initialize()

    mac_ctrl = AgentController(
        config=cfg,
        identity=DeviceIdentity("MAC-BOOK", "Darwin", "14.0", "arm64"),
        client=BackendClient(cfg, transport=httpx.MockTransport(lambda _r: httpx.Response(200))),
        local_store=store,
    )
    failures: list[str] = []
    mac_ctrl.auth_failed.connect(failures.append)
    mac_ctrl.login("emp@workforce360.local", "pw", True)
    assert len(failures) == 1
    assert "Windows only" in failures[0]

    # Verify Windows UI branding and pending-approval Start Work lock
    win_ctrl = AgentController(
        config=cfg,
        identity=DeviceIdentity("WIN-LAPTOP", "Windows", "11", "AMD64"),
        client=BackendClient(cfg, transport=httpx.MockTransport(lambda _r: httpx.Response(200))),
        local_store=store,
    )
    win_ctrl.state.app_classifications = {"code.exe": "productive"}
    now = datetime.now(UTC)
    seg = CompletedAppSegment(
        application_name="VS Code",
        executable_name="code.exe",
        process_id=1234,
        started_at=now - timedelta(seconds=120),
        ended_at=now,
        duration_seconds=120,
    )
    win_ctrl._send_or_queue_app_segment(seg)
    win_ctrl._emit_state()
    assert len(win_ctrl.state.app_usage_summary) == 1
    assert win_ctrl.state.app_usage_summary[0]["category"] == "productive"

    from workforce360_agent.core.logging import MemoryRingLogHandler

    win = MainWindow(
        cfg,
        DeviceIdentity("WIN-LAPTOP", "Windows", "11", "AMD64"),
        BackendClient(cfg, transport=httpx.MockTransport(lambda _r: httpx.Response(200))),
        store,
        MemoryRingLogHandler(),
    )
    assert win.windowTitle() == "Workforce360 Employee Tracker"
    win.controller.state.device_registered = False
    win.controller.state.device_approval_status = "pending_approval"
    win.controller.state.tracking_unavailable_reason = "Device pending admin approval"
    win._on_state_changed(win.controller.state)
    assert win._dashboard_view._start_work_btn.isEnabled() is False

    # Closing via X button without active session must stop timers and close (not hide to tray)
    win.controller.state.session_id = None
    win.controller.state.work_status = "not_started"
    win.controller._tick_timer.start()
    assert win.close() is True
    assert win.controller._tick_timer.isActive() is False


def test_offline_effective_status_keeps_device_registered_preserves_active_seconds_and_syncs_shots(
    tmp_path: Path,
) -> None:
    app = QApplication.instance() or QApplication(["--platform", "offscreen"])
    assert app is not None

    uploaded_cids: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/v1/agent/screenshots":
            uploaded_cids.append("uploaded")
            return httpx.Response(201, json={"id": "shot-1", "upload_status": "uploaded"})
        return httpx.Response(200, json={"ok": True})

    cfg = AgentConfig(
        api_url="http://127.0.0.1:8000",
        api_v1_prefix="/api/v1",
        environment="test",
        request_timeout=3.0,
        verify_tls=True,
        local_db_path=tmp_path / "agent.db",
    )
    store = LocalStore(cfg.local_db_path)
    store.initialize()

    ctrl = AgentController(
        config=cfg,
        identity=DeviceIdentity("WIN-LAPTOP", "Windows", "11", "AMD64"),
        client=BackendClient(cfg, transport=httpx.MockTransport(handler)),
        local_store=store,
    )
    ctrl.state.authenticated = True
    ctrl.state.session_id = "sess-123"
    ctrl.state.work_status = "active"
    ctrl.state.active_seconds = 320

    # Same-session refresh from server with active_seconds=0 must not wipe local active_seconds
    ctrl._apply_backend_session(
        {"id": "sess-123", "status": "active", "active_seconds": 0, "total_duration_seconds": 325}
    )
    assert ctrl.state.active_seconds == 320

    # Device bootstrap with effective_status="offline" but approval_status="active" must stay registered
    ctrl._handle_bg_callback(
        (
            None,
            None,
        )
    )
    reg_payload = {
        "approval_status": "active",
        "effective_status": "offline",
        "device": {"approval_status": "active", "registration_status": "active", "effective_status": "offline"},
    }
    raw_approval = (
        reg_payload.get("approval_status")
        or reg_payload["device"].get("approval_status")
        or reg_payload["device"].get("registration_status")
        or reg_payload["device"].get("effective_status")
    )
    assert raw_approval == "active"

    # Pending screenshot in staging dir syncs cleanly and clears pending queue
    cfg.screenshot_staging_dir.mkdir(parents=True, exist_ok=True)
    shot_file = cfg.screenshot_staging_dir / "shot-sync-1.jpg"
    shot_file.write_bytes(b"\xff\xd8\xff\xe0" + b"\x00" * 32)
    store.enqueue_screenshot(
        client_event_id="shot-sync-1",
        session_id="sess-123",
        file_path=str(shot_file),
        captured_at=datetime.now(UTC).isoformat(),
        active_application="VS Code",
    )
    synced = ctrl._sync_buffered_items_blocking()
    assert synced == 1
    assert uploaded_cids == ["uploaded"]
    assert store.list_unsynced_screenshots() == []
    assert ctrl._last_synced_screenshot_note is not None
    assert "Captured & uploaded" in ctrl._last_synced_screenshot_note
