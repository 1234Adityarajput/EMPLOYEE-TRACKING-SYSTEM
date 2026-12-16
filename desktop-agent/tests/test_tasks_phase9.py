from pathlib import Path
from unittest.mock import MagicMock

import httpx

from workforce360_agent.api.client import BackendClient
from workforce360_agent.core.config import AgentConfig, DeviceIdentity
from workforce360_agent.core.secure_storage import protect_secret
from workforce360_agent.services.agent_controller import AgentController
from workforce360_agent.storage.local_store import LocalStore


def test_local_store_task_time_queue_and_dedup(tmp_path: Path) -> None:
    store = LocalStore(tmp_path / "agent.db")
    store.initialize()

    store.enqueue_task_time_entry(
        entry_uuid="tentry-1",
        task_id="task-uuid-1",
        task_title="Build Offline Queue",
        project_id="proj-1",
        work_session_id="sess-1",
        started_at="2026-12-16T09:00:00Z",
        ended_at="2026-12-16T09:05:00Z",
        duration_seconds=300,
        notes="Segment 1",
        created_at="2026-12-16T09:05:00Z",
    )
    # Duplicate entry_uuid is ignored
    store.enqueue_task_time_entry(
        entry_uuid="tentry-1",
        task_id="task-uuid-1",
        task_title="Build Offline Queue",
        project_id="proj-1",
        work_session_id="sess-1",
        started_at="2026-12-16T09:00:00Z",
        ended_at="2026-12-16T09:05:00Z",
        duration_seconds=300,
        notes="Segment 1",
        created_at="2026-12-16T09:05:00Z",
    )

    stats = store.get_stats()
    assert stats.pending_task_time_count == 1
    pending = store.list_unsynced_task_time_entries()
    assert len(pending) == 1
    assert pending[0]["duration_seconds"] == 300

    store.mark_task_time_entries_synced(["tentry-1"])
    assert store.get_stats().pending_task_time_count == 0


def test_backend_client_agent_tasks_and_time_sync() -> None:
    sent_payloads: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/v1/agent/tasks":
            return httpx.Response(
                200,
                json=[
                    {
                        "id": "task-1",
                        "task_code": "TSK-1",
                        "title": "Verify Telemetry",
                        "project_id": "proj-1",
                        "project_name": "Telemetry",
                        "status": "in_progress",
                        "priority": "high",
                        "due_date": "2026-12-20",
                        "estimated_hours": 4.0,
                        "actual_seconds": 0,
                    }
                ],
            )
        if request.url.path == "/api/v1/agent/task-time-entries":
            import json

            body = json.loads(request.content.decode())
            sent_payloads.append(body)
            return httpx.Response(
                200,
                json={
                    "accepted": len(body["entries"]),
                    "deduplicated": 0,
                    "synced_event_ids": [e["client_event_id"] for e in body["entries"]],
                },
            )
        return httpx.Response(404)

    cfg = AgentConfig(
        api_url="http://127.0.0.1:8000",
        api_v1_prefix="/api/v1",
        environment="test",
        request_timeout=5.0,
        verify_tls=False,
        local_db_path=Path("ignored.db"),
    )
    client = BackendClient(cfg, transport=httpx.MockTransport(handler))
    client.set_access_token("tok")

    tasks = client.get_agent_tasks()
    assert len(tasks) == 1
    assert tasks[0]["task_code"] == "TSK-1"

    res = client.sync_task_time_entries(
        device_identifier="DEV-9",
        entries=[
            {
                "client_event_id": "tentry-99",
                "task_id": "task-1",
                "work_session_id": None,
                "started_at": "2026-12-16T09:00:00Z",
                "ended_at": "2026-12-16T09:02:00Z",
                "duration_seconds": 120,
                "notes": "Test sync",
            }
        ],
    )
    assert res["accepted"] == 1
    assert sent_payloads[0]["entries"][0]["client_event_id"] == "tentry-99"


def test_agent_controller_task_timer_lifecycle_conflict_and_restart(
    tmp_path: Path,
) -> None:
    store = LocalStore(tmp_path / "ctrl.db")
    store.initialize()
    cfg = AgentConfig(
        api_url="http://127.0.0.1:8000",
        api_v1_prefix="/api/v1",
        environment="test",
        request_timeout=5.0,
        verify_tls=False,
        local_db_path=tmp_path / "ctrl.db",
    )
    identity = DeviceIdentity(
        hostname="TEST-HOST", os_name="Windows", os_version="11", machine="x86_64"
    )
    mock_client = MagicMock(spec=BackendClient)
    mock_client.sync_task_time_entries.return_value = {
        "accepted": 1,
        "deduplicated": 0,
        "synced_event_ids": [],
    }

    ctrl = AgentController(config=cfg, identity=identity, client=mock_client, local_store=store)
    ctrl.state.authenticated = True
    ctrl.state.session_id = "sess-live-1"
    ctrl.state.work_status = "active"
    ctrl.state.assigned_tasks = [
        {"id": "task-a", "title": "Task Alpha", "project_id": "proj-1"},
        {"id": "task-b", "title": "Task Beta", "project_id": "proj-1"},
    ]

    # Start task A
    assert ctrl.start_task_timer("task-a", "Task Alpha", "proj-1") is True
    assert ctrl.state.active_task_status == "running"

    # Conflicting task B must be blocked
    assert ctrl.start_task_timer("task-b", "Task Beta", "proj-1") is False
    assert ctrl.state.active_task_id == "task-a"

    # Simulate 5 active seconds then pause
    ctrl.state.active_task_seconds += 5
    ctrl._active_task_segment_seconds += 5
    assert ctrl.pause_task_timer("Manual pause") is True
    assert ctrl.state.active_task_status == "paused"
    assert store.get_stats().pending_task_time_count == 1

    # Persist snapshot and verify crash/restart recovery on a fresh controller
    ctrl._persist_session_snapshot()
    # Force fallback token decode when DPAPI mock isn't needed by checking protected_token directly
    store.set_kv("auth_token_dpapi", protect_secret("tok-test"))

    ctrl2 = AgentController(config=cfg, identity=identity, client=mock_client, local_store=store)
    restored = ctrl2.try_restore_authentication()
    assert restored is True
    assert ctrl2.state.active_task_id == "task-a"
    assert ctrl2.state.active_task_seconds == 5
    assert ctrl2.state.active_task_status == "paused"
    ctrl2._tick_timer.stop()

    # Resume and stop cleanly -> flushes remaining segment & resets
    assert ctrl.resume_task_timer() is True
    ctrl.state.active_task_seconds += 3
    ctrl._active_task_segment_seconds += 3
    assert ctrl.stop_task_timer() is True
    assert ctrl.state.active_task_id is None
    assert store.get_stats().pending_task_time_count == 2
