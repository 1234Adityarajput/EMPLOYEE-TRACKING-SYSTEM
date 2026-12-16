from datetime import UTC, datetime

from fastapi.testclient import TestClient

from app.db.session import get_session_factory
from app.models.department import Department
from app.models.employee import Employee
from app.models.user import User, UserRole


def test_phase13_devices_credentials_windows_agent_releases_and_policies(client: TestClient):
    # 1. Bootstrap Super Admin
    boot = client.post(
        "/api/v1/auth/bootstrap-admin",
        json={
            "email": "super13@example.com",
            "full_name": "Super Thirteen",
            "password": "SuperPassword!123",
        },
    )
    assert boot.status_code == 201
    admin_tok = boot.json()["access_token"]
    admin_hdr = {"Authorization": f"Bearer {admin_tok}"}

    # 2. Organization settings: require explicit device approval
    org_upd = client.put(
        "/api/v1/settings/organization",
        json={
            "organization_name": "Workforce360 Global",
            "require_device_approval": True,
            "max_failed_login_attempts": 3,
            "lockout_duration_minutes": 10,
        },
        headers=admin_hdr,
    )
    assert org_upd.status_code == 200
    assert org_upd.json()["require_device_approval"] is True

    # Create employee & user
    dept = client.post(
        "/api/v1/departments", headers=admin_hdr, json={"name": "Security Ops"}
    ).json()
    emp_reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "winemp13@example.com",
            "full_name": "Windows Worker",
            "password": "EmpPassword!123",
        },
    )
    assert emp_reg.status_code == 201
    emp_tok = emp_reg.json()["access_token"]
    emp_hdr = {"Authorization": f"Bearer {emp_tok}"}
    emp_uid = emp_reg.json()["user"]["id"]

    with get_session_factory()() as db:
        import uuid as _uuid

        emp = Employee(
            employee_code="EMP-WIN-13",
            first_name="Windows",
            last_name="Worker",
            email="winemp13@example.com",
            login_email="winemp13@example.com",
            department_id=_uuid.UUID(dept["id"]),
            designation="Endpoint Analyst",
            joining_date=datetime.now(UTC).date(),
            user_id=_uuid.UUID(emp_uid),
        )
        db.add(emp)
        db.commit()

    # 3. Non-Windows registration rejected cleanly (Windows-only scope)
    mac_attempt = client.post(
        "/api/v1/devices/register",
        json={
            "device_name": "MacBook-Pro",
            "device_identifier": "MAC-001",
            "os_name": "macOS",
            "agent_version": "1.0.0",
        },
        headers=emp_hdr,
    )
    assert mac_attempt.status_code == 422

    # 4. Windows device enrollment -> Pending Approval
    reg_res = client.post(
        "/api/v1/devices/register",
        json={
            "device_name": "WIN11-DESK-13",
            "device_identifier": "WIN-ID-1300",
            "os_name": "Windows 11",
            "os_version": "23H2",
            "agent_version": "1.0.0",
        },
        headers=emp_hdr,
    )
    assert reg_res.status_code == 201
    assert reg_res.json()["approval_required"] is True
    assert reg_res.json()["device_credential_token"] is None
    dev_id = reg_res.json()["device"]["id"]

    # Pending device blocked from submitting heartbeats
    pending_hb = client.post(
        "/api/v1/agent/heartbeat",
        json={
            "device_id": dev_id,
            "agent_version": "1.0.0",
            "connection_status": "connected",
        },
        headers=emp_hdr,
    )
    assert pending_hb.status_code == 403

    # Admin approves device -> revocable device credential issued
    app_res = client.put(
        f"/api/v1/devices/{dev_id}/approve",
        json={"notes": "Verified corporate Windows laptop"},
        headers=admin_hdr,
    )
    assert app_res.status_code == 200
    cred_tok = app_res.json()["device_credential_token"]
    assert cred_tok is not None and cred_tok.startswith("wf360_dev_")

    # Valid device credential succeeds on heartbeat
    ok_hb = client.post(
        "/api/v1/agent/heartbeat",
        json={
            "device_id": dev_id,
            "agent_version": "1.0.0",
            "connection_status": "connected",
        },
        headers={**emp_hdr, "X-Device-Credential": cred_tok},
    )
    assert ok_hb.status_code == 200

    # Bogus device credential rejected with 401 + security event logged
    bad_hb = client.post(
        "/api/v1/agent/heartbeat",
        json={
            "device_id": dev_id,
            "agent_version": "1.0.0",
            "connection_status": "connected",
        },
        headers={**emp_hdr, "X-Device-Credential": "wf360_dev_invalid_token"},
    )
    assert bad_hb.status_code == 401

    # Revoke device -> rejects heartbeat with both old cred & no cred
    rev_res = client.put(
        f"/api/v1/devices/{dev_id}/revoke",
        json={"notes": "Device compromised / decommissioned"},
        headers=admin_hdr,
    )
    assert rev_res.status_code == 200
    assert rev_res.json()["effective_status"] == "revoked"
    rev_hb = client.post(
        "/api/v1/agent/heartbeat",
        json={
            "device_id": dev_id,
            "agent_version": "1.0.0",
            "connection_status": "connected",
        },
        headers={**emp_hdr, "X-Device-Credential": cred_tok},
    )
    assert rev_hb.status_code == 403

    dev_hist = client.get(f"/api/v1/devices/{dev_id}/history", headers=admin_hdr)
    assert dev_hist.status_code == 200
    assert len(dev_hist.json()["credentials"]) >= 1
    assert len(dev_hist.json()["security_events"]) >= 2

    # 5. Windows Agent Release Management + Installer upload + checksum download
    mac_rel = client.post(
        "/api/v1/agent/releases",
        json={"version": "2.0.0", "platform": "macos"},
        headers=admin_hdr,
    )
    assert mac_rel.status_code == 422

    win_rel = client.post(
        "/api/v1/agent/releases",
        json={
            "version": "1.2.0",
            "platform": "windows",
            "min_os_version": "Windows 10",
            "release_notes": "Added SHA-256 device credential headers.",
            "is_stable": True,
            "status": "draft",
        },
        headers=admin_hdr,
    )
    assert win_rel.status_code == 201
    rel_id = win_rel.json()["id"]

    up_inst = client.post(
        f"/api/v1/agent/releases/{rel_id}/installer",
        files={"file": ("workforce360-agent-1.2.0.exe", b"MZ_FAKE_WINDOWS_PE_BINARY", "application/octet-stream")},
        headers=admin_hdr,
    )
    assert up_inst.status_code == 200
    assert up_inst.json()["sha256_checksum"] is not None

    pub_rel = client.put(
        f"/api/v1/agent/releases/{rel_id}",
        json={"status": "published", "is_stable": True},
        headers=admin_hdr,
    )
    assert pub_rel.status_code == 200
    assert pub_rel.json()["status"] == "published"

    dl_inst = client.get(f"/api/v1/agent/releases/{rel_id}/download", headers=emp_hdr)
    assert dl_inst.status_code == 200
    assert dl_inst.headers.get("X-Agent-SHA256") == up_inst.json()["sha256_checksum"]

    # 6. Versioned Monitoring Policy (transparent guardrails enforced)
    pub_pol = client.post(
        "/api/v1/settings/monitoring/publish",
        json={
            "idle_threshold_seconds": 420,
            "screenshot_interval_seconds": 900,
            "change_notes": "Increased idle threshold to 7 minutes.",
        },
        headers=admin_hdr,
    )
    assert pub_pol.status_code == 200
    assert pub_pol.json()["current_version"] == 2
    assert pub_pol.json()["active_version"]["covert_monitoring_blocked"] is True
    assert pub_pol.json()["active_version"]["keylogging_blocked"] is True
    assert pub_pol.json()["active_version"]["visible_tray_indicator_required"] is True


def test_phase13_users_rbac_lockout_sessions_audit_retention_backups(client: TestClient):
    boot = client.post(
        "/api/v1/auth/bootstrap-admin",
        json={
            "email": "root13@example.com",
            "full_name": "Root Admin",
            "password": "RootPassword!123",
        },
    )
    assert boot.status_code == 201
    admin_hdr = {"Authorization": f"Bearer {boot.json()['access_token']}"}
    root_id = boot.json()["user"]["id"]

    # Last Super Admin protection
    demote_root = client.put(
        f"/api/v1/admin/users/{root_id}",
        json={"is_active": False},
        headers=admin_hdr,
    )
    assert demote_root.status_code == 400

    # Create Admin User & Custom Role + Permission Enforcement
    matrix = client.get("/api/v1/admin/permissions", headers=admin_hdr)
    assert matrix.status_code == 200
    assert len(matrix.json()["roles"]) >= 5
    assert "audit_logs" in matrix.json()["modules"]

    auditor_role = client.post(
        "/api/v1/admin/roles",
        json={
            "code": "security_auditor",
            "name": "Security Auditor",
            "base_role": "manager",
            "permission_codes": ["dashboard_access.view", "audit_logs.view"],
        },
        headers=admin_hdr,
    )
    assert auditor_role.status_code == 201
    auditor_role_id = auditor_role.json()["id"]

    mgr_u = client.post(
        "/api/v1/admin/users",
        json={
            "email": "auditor13@example.com",
            "full_name": "Sam Auditor",
            "password": "AuditorPassword!123",
            "role": "manager",
            "role_id": auditor_role_id,
            "department": "Compliance",
        },
        headers=admin_hdr,
    )
    assert mgr_u.status_code == 201

    mgr_login = client.post(
        "/api/v1/auth/login",
        json={"email": "auditor13@example.com", "password": "AuditorPassword!123"},
    )
    assert mgr_login.status_code == 200
    mgr_tok = mgr_login.json()["access_token"]
    mgr_refresh = mgr_login.json()["refresh_token"]
    mgr_hdr = {"Authorization": f"Bearer {mgr_tok}"}

    # Auditor CAN view /audit-logs, CANNOT export /audit-logs?export_csv=true (lacks audit_logs.export)
    assert client.get("/api/v1/audit-logs", headers=mgr_hdr).status_code == 200
    assert client.get("/api/v1/audit-logs?export_csv=true", headers=mgr_hdr).status_code == 403

    # Refresh token rotation
    ref_res = client.post(
        "/api/v1/auth/refresh", json={"refresh_token": mgr_refresh}
    )
    assert ref_res.status_code == 200
    new_mgr_tok = ref_res.json()["access_token"]
    new_sess_id = ref_res.json()["session_id"]

    # Terminating active session invalidates JWT immediately
    term_res = client.delete(f"/api/v1/admin/sessions/{new_sess_id}", headers=admin_hdr)
    assert term_res.status_code == 200
    assert client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {new_mgr_tok}"}
    ).status_code == 401

    # Failed login lockout test (5 default failed attempts -> lock)
    for _ in range(5):
        bad = client.post(
            "/api/v1/auth/login",
            json={"email": "auditor13@example.com", "password": "WrongPassword!"},
        )
        assert bad.status_code == 401
    locked = client.post(
        "/api/v1/auth/login",
        json={"email": "auditor13@example.com", "password": "AuditorPassword!123"},
    )
    assert locked.status_code == 403

    login_hist = client.get("/api/v1/admin/login-history", headers=admin_hdr)
    assert login_hist.status_code == 200
    assert any(not x["success"] for x in login_hist.json())

    # Data retention, storage, system health, and verified backup + restore
    ret_list = client.get("/api/v1/admin/data-retention", headers=admin_hdr)
    assert ret_list.status_code == 200
    assert len(ret_list.json()) >= 8
    ret_upd = client.put(
        "/api/v1/admin/data-retention",
        json={
            "policies": [
                {
                    "category": "notifications",
                    "retention_days": 90,
                    "auto_cleanup_enabled": True,
                    "legal_hold": False,
                }
            ]
        },
        headers=admin_hdr,
    )
    assert ret_upd.status_code == 200
    cleanup_res = client.post("/api/v1/admin/data-retention/run-cleanup", headers=admin_hdr)
    assert cleanup_res.status_code == 200

    storage_res = client.get("/api/v1/admin/storage", headers=admin_hdr)
    assert storage_res.status_code == 200
    assert "total_storage_bytes" in storage_res.json()

    health_res = client.get("/api/v1/admin/system-health", headers=admin_hdr)
    assert health_res.status_code == 200
    assert health_res.json()["database_status"] == "Connected"
    assert health_res.json()["email_service_status"] == "Not Configured"

    bkp_res = client.post(
        "/api/v1/admin/backups",
        json={"notes": "Pre-release verified snapshot"},
        headers=admin_hdr,
    )
    assert bkp_res.status_code == 201
    bkp_id = bkp_res.json()["id"]
    assert bkp_res.json()["verification_status"] == "verified"

    unconf_restore = client.post(
        f"/api/v1/admin/backups/{bkp_id}/restore",
        json={"confirm_restore": False},
        headers=admin_hdr,
    )
    assert unconf_restore.status_code == 422

    ok_restore = client.post(
        f"/api/v1/admin/backups/{bkp_id}/restore",
        json={"confirm_restore": True},
        headers=admin_hdr,
    )
    assert ok_restore.status_code == 200
    assert ok_restore.json()["status"] == "restored"

    # Admin overview & Audit log CSV export
    ov_res = client.get("/api/v1/admin/overview", headers=admin_hdr)
    assert ov_res.status_code == 200
    assert ov_res.json()["total_system_users"] >= 2

    audit_csv = client.get("/api/v1/audit-logs?export_csv=true", headers=admin_hdr)
    assert audit_csv.status_code == 200
    assert "Log ID,User,Role,Action" in audit_csv.text
