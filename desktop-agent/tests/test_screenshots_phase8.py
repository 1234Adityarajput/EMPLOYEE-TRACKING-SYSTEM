from pathlib import Path

import httpx

from workforce360_agent.api.client import BackendClient
from workforce360_agent.core.config import AgentConfig
from workforce360_agent.monitors.screenshot_monitor import ScreenshotMonitor
from workforce360_agent.monitors.windows_apps import ForegroundAppSample


def test_screenshot_monitor_supports_jpeg_compression_and_privacy(tmp_path: Path) -> None:
    fake_jpeg = b"\xff\xd8\xff\xe0" + b"\x00" * 40
    captured_args: list[tuple[str, int]] = []

    def fake_capturer(image_format: str = "jpeg", quality: int = 75) -> bytes:
        captured_args.append((image_format, quality))
        return fake_jpeg

    mon = ScreenshotMonitor(staging_dir=tmp_path / "shots", screen_capturer=fake_capturer)
    ok_app = ForegroundAppSample("Visual Studio Code", "code.exe", "editor")

    res = mon.attempt_capture(
        session_active=True,
        screenshots_enabled=True,
        privacy_paused=False,
        foreground_sample=ok_app,
        excluded_keywords=["1password"],
        client_event_id="shot-jpeg-1",
        image_format="jpeg",
        image_quality=70,
    )
    assert res.captured is True
    assert res.image_format == "jpeg"
    assert res.file_path is not None and res.file_path.suffix == ".jpg"
    assert captured_args == [("jpeg", 70)]


def test_backend_client_screenshot_jpeg_upload_and_status(tmp_path: Path) -> None:
    sent_mimes: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/v1/agent/screenshots":
            sent_mimes.append(request.headers.get("content-type", ""))
            return httpx.Response(
                201,
                json={
                    "id": "shot-id-1",
                    "work_session_id": "sess-1",
                    "captured_at": "2026-12-16T10:00:00Z",
                    "file_size_bytes": 44,
                    "content_type": "image/jpeg",
                    "image_format": "jpeg",
                    "image_width": 1920,
                    "image_height": 1080,
                    "upload_status": "uploaded",
                },
            )
        if request.url.path == "/api/v1/agent/screenshots/upload-status":
            return httpx.Response(
                200,
                json={"uploaded_count": 1, "pending_count": 0, "failed_count": 0, "recent": []},
            )
        return httpx.Response(404)

    img_file = tmp_path / "shot.jpg"
    img_file.write_bytes(b"\xff\xd8\xff\xe0" + b"\x00" * 40)

    cfg = AgentConfig(
        api_url="http://127.0.0.1:8000",
        api_v1_prefix="/api/v1",
        environment="test",
        request_timeout=3.0,
        verify_tls=True,
        local_db_path=tmp_path / "agent.db",
    )
    client = BackendClient(cfg, transport=httpx.MockTransport(handler))
    client.set_access_token("tok")

    res = client.upload_screenshot(
        file_path=img_file,
        device_identifier="WIN-01",
        session_id="sess-1",
        captured_at="2026-12-16T10:00:00Z",
        active_application="VS Code",
        client_event_id="cid-shot-1",
    )
    assert res["upload_status"] == "uploaded"
    assert res["image_format"] == "jpeg"
    assert len(sent_mimes) == 1

    st = client.get_screenshot_upload_status()
    assert st["uploaded_count"] == 1
