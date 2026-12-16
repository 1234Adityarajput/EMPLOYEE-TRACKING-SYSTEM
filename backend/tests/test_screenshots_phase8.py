from datetime import UTC, datetime, timedelta
from pathlib import Path
import struct
import uuid

from fastapi.testclient import TestClient

from app.db.session import get_session_factory
from app.models.agent_tracking import ScreenshotRecord


def _build_valid_png(width: int = 320, height: int = 180) -> bytes:
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + b"IHDR" + ihdr + b"\x00\x00\x00\x00"


def _setup_org_users(client: TestClient):
    boot = client.post(
        "/api/v1/auth/bootstrap-admin",
        json={"email": "admin8@example.com", "full_name": "Admin 8", "password": "AdminPassword!123"},
    )
    assert boot.status_code == 201
    admin_hdr = {"Authorization": f"Bearer {boot.json()['access_token']}"}

    dept = client.post("/api/v1/departments", headers=admin_hdr, json={"name": "Design"}).json()

    # Manager user
    client.post(
        "/api/v1/auth/register",
        json={"email": "mgr8@example.com", "full_name": "Manager 8", "password": "ManagerPassword!123"},
    )
    users_list = client.get("/api/v1/employees", headers=admin_hdr)  # sanity
    assert users_list.status_code == 200
    # Promote manager directly via DB
    from app.models.user import User, UserRole
    with get_session_factory()() as db:
        mgr = db.query(User).filter(User.email == "mgr8@example.com").first()
        mgr.role = UserRole.MANAGER
        db.commit()
    mgr_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "mgr8@example.com", "password": "ManagerPassword!123"},
    ).json()["access_token"]
    mgr_hdr = {"Authorization": f"Bearer {mgr_tok}"}

    # Employee user
    client.post(
        "/api/v1/auth/register",
        json={"email": "emp8@example.com", "full_name": "Priya Nair", "password": "EmpPassword!123"},
    )
    emp = client.post(
        "/api/v1/employees",
        headers=admin_hdr,
        json={
            "employee_code": "EMP-9001",
            "first_name": "Priya",
            "last_name": "Nair",
            "email": "emp8@example.com",
            "login_email": "emp8@example.com",
            "department_id": dept["id"],
            "designation": "UI Designer",
            "joining_date": "2026-01-12",
        },
    ).json()
    emp_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "emp8@example.com", "password": "EmpPassword!123"},
    ).json()["access_token"]
    emp_hdr = {"Authorization": f"Bearer {emp_tok}"}

    client.post(
        "/api/v1/agent/register-device",
        headers=emp_hdr,
        json={
            "device_identifier": "WIN-PRIYA-08",
            "device_name": "PRIYA-STUDIO",
            "os_name": "Windows",
            "agent_version": "0.1.0",
        },
    )
    return admin_hdr, mgr_hdr, emp_hdr, emp["id"], dept["id"]


def test_screenshot_policies_upload_viewer_permissions_storage_and_retention(
    client: TestClient, tmp_path: Path, monkeypatch
) -> None:
    monkeypatch.setenv("WORKFORCE360_UPLOAD_DIR", str(tmp_path))
    admin_hdr, mgr_hdr, emp_hdr, emp_id, dept_id = _setup_org_users(client)

    # 1. Invalid capture interval rejected by server validation
    bad_pol = client.post(
        "/api/v1/screenshot-policies",
        headers=admin_hdr,
        json={"name": "Too Fast", "capture_interval_seconds": 10},
    )
    assert bad_pol.status_code == 422

    # Create valid policy (admin-only viewer initially)
    pol_res = client.post(
        "/api/v1/screenshot-policies",
        headers=admin_hdr,
        json={
            "name": "Design Team 5m Policy",
            "is_enabled": True,
            "is_default": True,
            "capture_interval_seconds": 300,
            "image_format": "png",
            "image_quality": 80,
            "retention_days": 14,
            "department_id": dept_id,
            "viewer_roles": ["admin"],
        },
    )
    assert pol_res.status_code == 201
    pol_id = pol_res.json()["id"]

    # Desktop agent policy reflects configured format & interval
    agent_pol = client.get("/api/v1/agent/policy", headers=emp_hdr).json()
    assert agent_pol["screenshot_interval_seconds"] == 300
    assert agent_pol["screenshot_image_format"] == "png"

    # 2. Start work session & upload valid PNG
    sess = client.post(
        "/api/v1/sessions/start",
        headers=emp_hdr,
        json={"device_identifier": "WIN-PRIYA-08", "application_name": "Figma"},
    ).json()
    sid = sess["id"]

    png_raw = _build_valid_png(1920, 1080)
    up = client.post(
        "/api/v1/agent/screenshots",
        headers=emp_hdr,
        data={
            "device_identifier": "WIN-PRIYA-08",
            "session_id": sid,
            "active_application": "Figma Desktop",
            "client_event_id": "shot-p8-1",
        },
        files={"file": ("capture.png", png_raw, "image/png")},
    )
    assert up.status_code == 201
    shot_id = up.json()["id"]
    assert up.json()["image_width"] == 1920
    assert up.json()["image_height"] == 1080
    assert up.json()["upload_status"] == "uploaded"

    # Pause on break -> screenshot upload must be rejected
    client.post("/api/v1/sessions/break/start", headers=emp_hdr, json={"session_id": sid, "break_type": "tea"})
    paused_up = client.post(
        "/api/v1/agent/screenshots",
        headers=emp_hdr,
        data={"device_identifier": "WIN-PRIYA-08", "session_id": sid, "client_event_id": "shot-p8-brk"},
        files={"file": ("capture.png", png_raw, "image/png")},
    )
    assert paused_up.status_code == 409
    client.post("/api/v1/sessions/break/end", headers=emp_hdr, json={"session_id": sid})

    # Agent upload status endpoint
    up_status = client.get("/api/v1/agent/screenshots/upload-status", headers=emp_hdr)
    assert up_status.status_code == 200
    assert up_status.json()["uploaded_count"] == 1

    # 3. Permissions: Employee blocked, Manager blocked (policy is admin-only), Admin allowed
    assert client.get("/api/v1/screenshots", headers=emp_hdr).status_code == 403
    assert client.get(f"/api/v1/screenshots/{shot_id}/view", headers=mgr_hdr).status_code == 403

    view_ok = client.get(f"/api/v1/screenshots/{shot_id}/view", headers=admin_hdr)
    assert view_ok.status_code == 200
    assert view_ok.content == png_raw

    signed = client.get(f"/api/v1/screenshots/{shot_id}/signed-url", headers=admin_hdr)
    assert signed.status_code == 200

    dl_ok = client.get(f"/api/v1/screenshots/{shot_id}/download", headers=admin_hdr)
    assert dl_ok.status_code == 200
    assert "attachment" in dl_ok.headers["content-disposition"]

    # Update policy to permit managers -> manager can view now
    client.put(
        f"/api/v1/screenshot-policies/{pol_id}",
        headers=admin_hdr,
        json={"viewer_roles": ["admin", "manager"]},
    )
    assert client.get(f"/api/v1/screenshots/{shot_id}/view", headers=mgr_hdr).status_code == 200

    # 4. Summary, Gallery, Employee Timeline, Storage, Export & Audit logs
    gal = client.get("/api/v1/screenshots?date_range=today", headers=admin_hdr).json()
    assert gal["summary"]["total_screenshots"] == 1
    assert gal["summary"]["employees_monitored"] == 1

    tl = client.get(f"/api/v1/screenshots/employee/{emp_id}?date_range=today", headers=admin_hdr).json()
    assert tl["total_screenshots"] == 1
    assert len(tl["session_groups"]) == 1

    st = client.get("/api/v1/screenshots/storage?date_range=today", headers=admin_hdr).json()
    assert st["screenshot_count"] == 1
    assert st["total_storage_bytes"] == len(png_raw)

    csv_res = client.get("/api/v1/screenshots/export?date_range=today", headers=admin_hdr)
    assert csv_res.status_code == 200
    assert "EMP-9001" in csv_res.text

    audit = client.get("/api/v1/screenshots/audit-logs", headers=admin_hdr).json()
    actions = {a["action"] for a in audit}
    assert {"uploaded", "viewed", "downloaded", "policy_created", "policy_updated"}.issubset(actions)

    # 5. Retention Purge test: expire capture artificially in DB and verify purge deletes file + record
    with get_session_factory()() as db:
        row = db.query(ScreenshotRecord).filter(ScreenshotRecord.id == uuid.UUID(shot_id)).first()
        file_on_disk = tmp_path / "screenshots" / row.file_path
        assert file_on_disk.exists()
        row.retention_expires_at = datetime.now(UTC) - timedelta(hours=1)
        db.commit()

    purge = client.post("/api/v1/screenshots/retention/purge", headers=admin_hdr)
    assert purge.status_code == 200
    assert purge.json()["purged_count"] == 1
    assert not file_on_disk.exists()
