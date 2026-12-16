from datetime import UTC, datetime, timedelta
import os
from pathlib import Path
import uuid

from fastapi.testclient import TestClient

from app.db.session import get_session_factory
from app.models.employee_device import EmployeeDevice, EmployeeDeviceRegistrationStatus


def _setup_employee_account(client: TestClient) -> tuple[dict[str, str], dict[str, str], str]:
    boot = client.post(
        "/api/v1/auth/bootstrap-admin",
        json={
            "email": "admin@example.com",
            "full_name": "Admin User",
            "password": "AdminPassword!123",
        },
    )
    assert boot.status_code == 201
    admin_headers = {"Authorization": f"Bearer {boot.json()['access_token']}"}

    dept = client.post(
        "/api/v1/departments",
        headers=admin_headers,
        json={"name": "Product Engineering"},
    ).json()

    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "worker@example.com",
            "full_name": "Neha Kapoor",
            "password": "WorkerPassword!123",
        },
    )
    assert reg.status_code == 201

    emp = client.post(
        "/api/v1/employees",
        headers=admin_headers,
        json={
            "employee_code": "EMP-7001",
            "first_name": "Neha",
            "last_name": "Kapoor",
            "email": "worker@example.com",
            "login_email": "worker@example.com",
            "department_id": dept["id"],
            "designation": "Desktop QA Engineer",
            "joining_date": "2026-01-10",
        },
    )
    assert emp.status_code == 201

    login = client.post(
        "/api/v1/auth/login",
        json={"email": "worker@example.com", "password": "WorkerPassword!123"},
    )
    assert login.status_code == 200
    worker_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    return admin_headers, worker_headers, emp.json()["id"]


def test_agent_device_registration_policy_breaks_usage_and_sync(
    client: TestClient, tmp_path: Path, monkeypatch
) -> None:
    monkeypatch.setenv("WORKFORCE360_UPLOAD_DIR", str(tmp_path))
    admin_headers, worker_headers, emp_id = _setup_employee_account(client)

    # 1. Self-register desktop device
    reg_dev = client.post(
        "/api/v1/agent/register-device",
        headers=worker_headers,
        json={
            "device_identifier": "WIN-DESK-NEHA-01",
            "device_name": "NEHA-WORKSTATION",
            "os_name": "Windows",
            "os_version": "11 Pro (26100)",
            "agent_version": "0.1.0",
        },
    )
    assert reg_dev.status_code == 200
    device_data = reg_dev.json()
    assert device_data["device_identifier"] == "WIN-DESK-NEHA-01"
    assert device_data["employee_id"] == emp_id
    assert device_data["registration_status"] == "active"

    # Cross-employee device hijack blocked
    client.post(
        "/api/v1/auth/register",
        json={
            "email": "other@example.com",
            "full_name": "Other Emp",
            "password": "OtherPassword!123",
        },
    )
    dept_id = client.get("/api/v1/departments", headers=admin_headers).json()["items"][0]["id"]
    client.post(
        "/api/v1/employees",
        headers=admin_headers,
        json={
            "employee_code": "EMP-7002",
            "first_name": "Other",
            "last_name": "Emp",
            "email": "other@example.com",
            "login_email": "other@example.com",
            "department_id": dept_id,
            "designation": "Analyst",
            "joining_date": "2026-01-10",
        },
    )
    other_login = client.post(
        "/api/v1/auth/login",
        json={"email": "other@example.com", "password": "OtherPassword!123"},
    ).json()["access_token"]
    hijack = client.post(
        "/api/v1/agent/register-device",
        headers={"Authorization": f"Bearer {other_login}"},
        json={
            "device_identifier": "WIN-DESK-NEHA-01",
            "device_name": "HIJACK-PC",
            "os_name": "Windows",
            "agent_version": "0.1.0",
        },
    )
    assert hijack.status_code == 403

    # 2. Policy retrieval
    pol = client.get("/api/v1/agent/policy", headers=worker_headers)
    assert pol.status_code == 200
    pol_data = pol.json()
    assert pol_data["employee_code"] == "EMP-7001"
    assert pol_data["idle_threshold_seconds"] >= 180
    assert pol_data["screenshots_enabled"] is True
    assert "1password" in pol_data["excluded_app_keywords"]

    # Screenshot rejected before active work session
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
    early_shot = client.post(
        "/api/v1/agent/screenshots",
        headers=worker_headers,
        data={"device_identifier": "WIN-DESK-NEHA-01"},
        files={"file": ("screen.png", png_bytes, "image/png")},
    )
    assert early_shot.status_code == 409

    # 3. Start session and verify GET /sessions/active
    started = client.post(
        "/api/v1/sessions/start",
        headers=worker_headers,
        json={"device_identifier": "WIN-DESK-NEHA-01", "application_name": "VS Code"},
    )
    assert started.status_code == 201
    session_id = started.json()["id"]

    active_res = client.get("/api/v1/sessions/active", headers=worker_headers)
    assert active_res.status_code == 200
    assert active_res.json()["id"] == session_id

    # 4. Break with explicit type & history
    brk = client.post(
        "/api/v1/sessions/break/start",
        headers=worker_headers,
        json={
            "session_id": session_id,
            "break_type": "tea",
            "reason": "Evening chai break",
        },
    )
    assert brk.status_code == 200
    assert brk.json()["status"] == "on_break"

    brk_end = client.post(
        "/api/v1/sessions/break/end",
        headers=worker_headers,
        json={"session_id": session_id},
    )
    assert brk_end.status_code == 200
    assert brk_end.json()["status"] == "active"

    breaks_list = client.get("/api/v1/sessions/breaks", headers=worker_headers)
    assert breaks_list.status_code == 200
    assert len(breaks_list.json()) == 1
    assert breaks_list.json()[0]["break_type"] == "tea"
    assert breaks_list.json()[0]["ended_at"] is not None

    # 5. Batch application usage + idempotency
    now = datetime.now(UTC)
    usage_req = {
        "device_identifier": "WIN-DESK-NEHA-01",
        "session_id": session_id,
        "items": [
            {
                "application_name": "Visual Studio Code",
                "executable_name": "code.exe",
                "started_at": (now - timedelta(minutes=10)).isoformat(),
                "ended_at": now.isoformat(),
                "duration_seconds": 600,
                "client_event_id": "app-evt-1",
            }
        ],
    }
    u1 = client.post("/api/v1/agent/app-usage", headers=worker_headers, json=usage_req)
    assert u1.status_code == 200
    assert u1.json()["saved_count"] == 1
    assert u1.json()["classifications"]["code.exe"] == "productive"

    u2 = client.post("/api/v1/agent/app-usage", headers=worker_headers, json=usage_req)
    assert u2.status_code == 200
    assert u2.json()["saved_count"] == 0
    assert u2.json()["deduplicated_count"] == 1

    # 6. Screenshot upload + invalid binary check + deduplication
    bad_shot = client.post(
        "/api/v1/agent/screenshots",
        headers=worker_headers,
        data={"device_identifier": "WIN-DESK-NEHA-01", "session_id": session_id},
        files={"file": ("bad.txt", b"not-an-image", "text/plain")},
    )
    assert bad_shot.status_code == 422

    shot_cid = f"shot-{uuid.uuid4()}"
    shot1 = client.post(
        "/api/v1/agent/screenshots",
        headers=worker_headers,
        data={
            "device_identifier": "WIN-DESK-NEHA-01",
            "session_id": session_id,
            "active_application": "Visual Studio Code",
            "client_event_id": shot_cid,
        },
        files={"file": ("shot.png", png_bytes, "image/png")},
    )
    assert shot1.status_code == 201
    assert shot1.json()["deduplicated"] is False
    assert os.path.isdir(tmp_path / "screenshots" / emp_id)

    shot2 = client.post(
        "/api/v1/agent/screenshots",
        headers=worker_headers,
        data={
            "device_identifier": "WIN-DESK-NEHA-01",
            "session_id": session_id,
            "client_event_id": shot_cid,
        },
        files={"file": ("shot.png", png_bytes, "image/png")},
    )
    assert shot2.status_code == 201
    assert shot2.json()["deduplicated"] is True

    # 7. Idempotent offline event sync
    sync_payload = {
        "device_identifier": "WIN-DESK-NEHA-01",
        "events": [
            {
                "client_event_id": "offline-act-1",
                "event_type": "USER_ACTIVE",
                "occurred_at": (now - timedelta(seconds=30)).isoformat(),
                "session_id": session_id,
                "duration_seconds": 30,
                "application_name": "Visual Studio Code",
            },
            {
                "client_event_id": "offline-idle-1",
                "event_type": "USER_IDLE",
                "occurred_at": (now - timedelta(seconds=10)).isoformat(),
                "session_id": session_id,
                "duration_seconds": 20,
                "idle_seconds": 20,
                "application_name": "Visual Studio Code",
            },
        ],
    }
    sync1 = client.post("/api/v1/agent/sync-events", headers=worker_headers, json=sync_payload)
    assert sync1.status_code == 200
    assert sync1.json()["accepted"] == 2
    assert sync1.json()["deduplicated"] == 0

    sync2 = client.post("/api/v1/agent/sync-events", headers=worker_headers, json=sync_payload)
    assert sync2.status_code == 200
    assert sync2.json()["accepted"] == 0
    assert sync2.json()["deduplicated"] == 2

    # 8. Revoked device rejected from heartbeat/registration
    with get_session_factory()() as db:
        dev_row = db.query(EmployeeDevice).filter(
            EmployeeDevice.device_identifier == "WIN-DESK-NEHA-01"
        ).first()
        assert dev_row is not None
        dev_row.registration_status = EmployeeDeviceRegistrationStatus.REVOKED
        db.commit()

    revoked_reg = client.post(
        "/api/v1/agent/register-device",
        headers=worker_headers,
        json={
            "device_identifier": "WIN-DESK-NEHA-01",
            "device_name": "NEHA-WORKSTATION",
            "os_name": "Windows",
            "agent_version": "0.1.0",
        },
    )
    assert revoked_reg.status_code == 403
