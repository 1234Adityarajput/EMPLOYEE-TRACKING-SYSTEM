from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx

from workforce360_agent.api.client import BackendClient
from workforce360_agent.core.config import AgentConfig
from workforce360_agent.monitors.windows_apps import (
    ForegroundAppSample,
    WindowsForegroundAppTracker,
)
from workforce360_agent.monitors.windows_websites import (
    WindowsWebsiteDomainTracker,
    extract_approved_browser_domain,
)
from workforce360_agent.storage.local_store import LocalStore


def test_app_tracker_preserves_process_id() -> None:
    samples = [
        ForegroundAppSample("Visual Studio Code", "code.exe", "main.py", process_id=5501),
        ForegroundAppSample("Microsoft Edge", "msedge.exe", "GitHub - Microsoft Edge", process_id=7702),
    ]
    idx = {"i": 0}

    tracker = WindowsForegroundAppTracker(sampler=lambda: samples[idx["i"]])
    t0 = datetime(2026, 12, 16, 11, 0, 0, tzinfo=UTC)
    assert tracker.poll(t0) is None
    idx["i"] = 1
    seg = tracker.poll(t0 + timedelta(seconds=25))
    assert seg is not None
    assert seg.process_id == 5501
    assert seg.duration_seconds == 25


def test_website_domain_tracker_privacy_and_transitions() -> None:
    # Private browsing windows must never emit domains
    private_tab = ForegroundAppSample(
        "Google Chrome",
        "chrome.exe",
        "github.com - Incognito",
        process_id=9001,
    )
    assert extract_approved_browser_domain(private_tab) is None

    # Approved hostname-only extraction without query strings or paths
    gh_tab = ForegroundAppSample(
        "Microsoft Edge",
        "msedge.exe",
        "Pull Requests · github.com - Microsoft Edge",
        process_id=9002,
    )
    fig_tab = ForegroundAppSample(
        "Microsoft Edge",
        "msedge.exe",
        "Wireframes – Figma",
        process_id=9002,
    )
    tracker = WindowsWebsiteDomainTracker()
    t0 = datetime(2026, 12, 16, 12, 0, 0, tzinfo=UTC)
    assert tracker.poll_from_app(gh_tab, now=t0) is None
    assert tracker.current_site is not None
    assert tracker.current_site.domain == "github.com"

    seg = tracker.poll_from_app(fig_tab, now=t0 + timedelta(seconds=40))
    assert seg is not None
    assert seg.domain == "github.com"
    assert seg.browser_name == "Microsoft Edge"
    assert seg.duration_seconds == 40
    assert tracker.current_site.domain == "figma.com"


def test_local_store_queues_website_usage_and_process_id(tmp_path: Path) -> None:
    store = LocalStore(tmp_path / "agent7.db")
    store.initialize()

    store.enqueue_app_usage(
        client_event_id="app-p7-1",
        session_id="sess-7",
        application_name="Visual Studio Code",
        executable_name="code.exe",
        started_at="2026-12-16T10:00:00+00:00",
        ended_at="2026-12-16T10:02:00+00:00",
        duration_seconds=120,
        process_id=1234,
    )
    store.enqueue_website_usage(
        client_event_id="web-p7-1",
        session_id="sess-7",
        domain="github.com",
        browser_name="Google Chrome",
        browser_executable="chrome.exe",
        started_at="2026-12-16T10:00:00+00:00",
        ended_at="2026-12-16T10:01:00+00:00",
        duration_seconds=60,
    )
    # Duplicate ignored
    store.enqueue_website_usage(
        client_event_id="web-p7-1",
        session_id="sess-7",
        domain="github.com",
        browser_name="Google Chrome",
        browser_executable="chrome.exe",
        started_at="2026-12-16T10:00:00+00:00",
        ended_at="2026-12-16T10:01:00+00:00",
        duration_seconds=60,
    )

    stats = store.get_stats()
    assert stats.pending_app_usage_count == 1
    assert stats.pending_website_usage_count == 1
    assert store.list_unsynced_app_usage()[0]["process_id"] == 1234

    store.mark_website_usage_synced(["web-p7-1"])
    assert store.get_stats().pending_website_usage_count == 0


def test_backend_client_application_and_website_usage(tmp_path: Path) -> None:
    paths: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        paths.append(request.url.path)
        return httpx.Response(
            200,
            json={"saved_count": 1, "deduplicated_count": 0, "classifications": {}},
        )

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

    r1 = client.send_app_usage_batch(
        device_identifier="WIN-01",
        session_id="s1",
        items=[{"application_name": "VS Code", "executable_name": "code.exe", "process_id": 100, "started_at": "2026-12-16T10:00:00Z", "ended_at": "2026-12-16T10:01:00Z", "duration_seconds": 60}],
    )
    r2 = client.send_website_usage_batch(
        device_identifier="WIN-01",
        session_id="s1",
        items=[{"domain": "github.com", "browser_name": "Chrome", "browser_executable": "chrome.exe", "started_at": "2026-12-16T10:00:00Z", "ended_at": "2026-12-16T10:01:00Z", "duration_seconds": 60}],
    )
    assert r1["saved_count"] == 1
    assert r2["saved_count"] == 1
    assert "/api/v1/agent/application-usage" in paths
    assert "/api/v1/agent/website-usage" in paths
