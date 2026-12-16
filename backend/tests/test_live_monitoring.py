from datetime import UTC, datetime, timedelta
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import select
from starlette.websockets import WebSocketDisconnect

from app.db.session import get_session_factory
from app.models.employee import Employee
from app.models.monitoring import EmployeeLiveStatus, LiveWorkStatus
from app.services.monitoring_service import sweep_expired_heartbeats


def _setup_admin_and_two_employees(
    client: TestClient,
) -> tuple[dict[str, str], dict[str, str], dict[str, str], str, str, str]:
    boot = client.post(
        "/api/v1/auth/bootstrap-admin",
        json={
            "email": "admin@example.com",
            "full_name": "Admin User",
            "password": "AdminPassword!123",
        },
    )
    assert boot.status_code == 201
    admin_token = boot.json()["access_token"]
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    dept = client.post(
        "/api/v1/departments",
        headers=admin_headers,
        json={"name": "Engineering"},
    ).json()

    # Register two standard employee users
    u1 = client.post(
        "/api/v1/auth/register",
        json={
            "email": "emp1@example.com",
            "full_name": "Aarav Mehta",
            "password": "StrongPassword!123",
        },
    ).json()
    u2 = client.post(
        "/api/v1/auth/register",
        json={
            "email": "emp2@example.com",
            "full_name": "Elena Rostova",
            "password": "StrongPassword!123",
        },
    ).json()

    emp1 = client.post(
        "/api/v1/employees",
        headers=admin_headers,
        json={
            "employee_code": "EMP-6001",
            "first_name": "Aarav",
            "last_name": "Mehta",
            "email": "emp1@example.com",
            "login_email": "emp1@example.com",
            "department_id": dept["id"],
            "designation": "Backend Engineer",
            "joining_date": "2026-01-01",
        },
    ).json()

    emp2 = client.post(
        "/api/v1/employees",
        headers=admin_headers,
        json={
            "employee_code": "EMP-6002",
            "first_name": "Elena",
            "last_name": "Rostova",
            "email": "emp2@example.com",
            "login_email": "emp2@example.com",
            "department_id": dept["id"],
            "designation": "Designer",
            "joining_date": "2026-01-01",
        },
    ).json()

    dev1 = client.post(
        f"/api/v1/employees/{emp1['id']}/devices",
        headers=admin_headers,
        json={
            "device_name": "WIN11-6001",
            "device_identifier": "DEV-6001",
            "os_name": "Windows 11 Pro",
        },
    ).json()

    return (
        admin_headers,
        {"Authorization": f"Bearer {u1['access_token']}"},
        {"Authorization": f"Bearer {u2['access_token']}"},
        emp1["id"],
        emp2["id"],
        dev1["id"],
    )


def test_session_lifecycle_transitions_and_isolation(client: TestClient) -> None:
    admin_headers, emp1_headers, emp2_headers, emp1_id, _, dev1_id = (
        _setup_admin_and_two_employees(client)
    )

    # Start session
    start_res = client.post(
        "/api/v1/sessions/start",
        headers=emp1_headers,
        json={"device_identifier": "DEV-6001", "application_name": "VS Code"},
    )
    assert start_res.status_code == 201
    session_id = start_res.json()["id"]
    assert start_res.json()["status"] == "active"

    # Prevent duplicate active session
    dup_res = client.post(
        "/api/v1/sessions/start",
        headers=emp1_headers,
        json={"device_identifier": "DEV-6001"},
    )
    assert dup_res.status_code == 409
    assert dup_res.json()["error"]["code"] == "ACTIVE_SESSION_EXISTS"

    # Cross-employee session manipulation rejected
    cross_end = client.post(
        "/api/v1/sessions/end",
        headers=emp2_headers,
        json={"session_id": session_id},
    )
    assert cross_end.status_code == 403

    cross_read = client.get(f"/api/v1/sessions/{session_id}", headers=emp2_headers)
    assert cross_read.status_code == 403

    # Invalid break end while active -> 409
    bad_break_end = client.post(
        "/api/v1/sessions/break/end",
        headers=emp1_headers,
        json={"session_id": session_id},
    )
    assert bad_break_end.status_code == 409

    # Pause session for break -> Resume -> Activity events -> End
    brk_start = client.post(
        "/api/v1/sessions/break/start",
        headers=emp1_headers,
        json={"session_id": session_id},
    )
    assert brk_start.status_code == 200
    assert brk_start.json()["status"] == "on_break"

    brk_end = client.post(
        "/api/v1/sessions/break/end",
        headers=emp1_headers,
        json={"session_id": session_id},
    )
    assert brk_end.status_code == 200
    assert brk_end.json()["status"] == "active"

    # Agent idle event
    idle_evt = client.post(
        "/api/v1/agent/activity-event",
        headers=emp1_headers,
        json={
            "device_id": dev1_id,
            "event_type": "USER_IDLE",
            "idle_seconds": 320,
        },
    )
    assert idle_evt.status_code == 200
    assert idle_evt.json()["live_status"] == "idle"

    # Agent active event with app label
    active_evt = client.post(
        "/api/v1/agent/activity-event",
        headers=emp1_headers,
        json={
            "device_id": dev1_id,
            "event_type": "USER_ACTIVE",
            "duration_seconds": 600,
            "application_name": "VS Code",
        },
    )
    assert active_evt.status_code == 200
    assert active_evt.json()["live_status"] == "active"

    # Admin inspects monitoring detail & timeline
    detail = client.get(
        f"/api/v1/monitoring/employees/{emp1_id}",
        headers=admin_headers,
    )
    assert detail.status_code == 200
    assert detail.json()["employee"]["status"] == "active"
    assert len(detail.json()["timeline"]) >= 4
    assert detail.json()["recent_applications"][0]["application_name"] == "VS Code"

    # End session
    end_res = client.post(
        "/api/v1/sessions/end",
        headers=emp1_headers,
        json={"session_id": session_id},
    )
    assert end_res.status_code == 200
    assert end_res.json()["status"] == "ended"

    history = client.get("/api/v1/sessions/history", headers=emp1_headers)
    assert history.status_code == 200
    assert history.json()["total"] == 1


def test_heartbeat_expiration_and_revoked_device_blocking(client: TestClient) -> None:
    admin_headers, emp1_headers, emp2_headers, emp1_id, _, dev1_id = (
        _setup_admin_and_two_employees(client)
    )

    # Start session & send heartbeat
    client.post(
        "/api/v1/sessions/start",
        headers=emp1_headers,
        json={"device_id": dev1_id},
    )
    hb = client.post(
        "/api/v1/agent/heartbeat",
        headers=emp1_headers,
        json={"device_id": dev1_id, "agent_version": "0.1.0"},
    )
    assert hb.status_code == 200
    assert hb.json()["live_status"] == "active"

    # Cross-employee heartbeat blocked
    cross_hb = client.post(
        "/api/v1/agent/heartbeat",
        headers=emp2_headers,
        json={"device_id": dev1_id},
    )
    assert cross_hb.status_code == 403

    # Expire heartbeat timestamp manually and run sweep
    session_factory = get_session_factory()
    with session_factory() as db:
        live = db.scalar(
            select(EmployeeLiveStatus).where(
                EmployeeLiveStatus.employee_id == uuid.UUID(emp1_id)
            )
        )
        assert live is not None
        live.last_heartbeat_at = datetime.now(UTC) - timedelta(seconds=300)
        db.commit()

        changes = sweep_expired_heartbeats(db)
        assert len(changes) == 1
        assert changes[0]["status"] == "offline"

    board = client.get(
        "/api/v1/monitoring/employees?status=offline",
        headers=admin_headers,
    )
    assert board.status_code == 200
    assert board.json()["total"] == 1
    assert board.json()["overview"]["offline_employees"] == 1

    # Revoke device -> further heartbeats blocked
    client.post(
        f"/api/v1/employees/{emp1_id}/devices/{dev1_id}/revoke",
        headers=admin_headers,
    )
    revoked_hb = client.post(
        "/api/v1/agent/heartbeat",
        headers=emp1_headers,
        json={"device_id": dev1_id},
    )
    assert revoked_hb.status_code == 403


def test_websocket_auth_and_multi_client_broadcasts(client: TestClient) -> None:
    admin_headers, emp1_headers, _, _, _, dev1_id = _setup_admin_and_two_employees(
        client
    )
    admin_token = admin_headers["Authorization"].split(" ", 1)[1]
    emp_token = emp1_headers["Authorization"].split(" ", 1)[1]

    # Standard employee rejected from /ws/monitoring
    try:
        with client.websocket_connect(f"/ws/monitoring?token={emp_token}"):
            assert False, "Employee token should not connect to admin WS"
    except WebSocketDisconnect as exc:
        assert exc.code == 1008

    # Multiple admin clients connect and receive real-time session broadcast
    with client.websocket_connect(
        f"/ws/monitoring?token={admin_token}"
    ) as ws1, client.websocket_connect(
        f"/ws/monitoring?token={admin_token}"
    ) as ws2:
        hello1 = ws1.receive_json()
        hello2 = ws2.receive_json()
        assert hello1["event"] == "connected"
        assert hello2["event"] == "connected"

        # Ping/pong check
        ws1.send_json({"type": "ping"})
        pong = ws1.receive_json()
        assert pong["event"] == "pong"

        # Start session triggers real-time broadcast to BOTH admin clients
        start_res = client.post(
            "/api/v1/sessions/start",
            headers=emp1_headers,
            json={"device_id": dev1_id, "application_name": "VS Code"},
        )
        assert start_res.status_code == 201

        msg1 = ws1.receive_json()
        msg2 = ws2.receive_json()
        assert msg1["event"] == "work_session_updated"
        assert msg2["event"] == "work_session_updated"

        status1 = ws1.receive_json()
        status2 = ws2.receive_json()
        assert status1["event"] == "employee_status_updated"
        assert status2["event"] == "employee_status_updated"
        assert status1["data"]["status"] == "active"
