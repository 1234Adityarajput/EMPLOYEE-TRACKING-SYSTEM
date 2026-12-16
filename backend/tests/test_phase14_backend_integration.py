from fastapi.testclient import TestClient


def test_phase14_desktop_agent_device_approval_session_update_and_revocation(
    client: TestClient,
) -> None:
    boot = client.post(
        "/api/v1/auth/bootstrap-admin",
        json={
            "email": "admin@example.com",
            "full_name": "Super Admin",
            "password": "AdminPassword!123",
        },
    )
    assert boot.status_code == 201
    admin_hdr = {"Authorization": f"Bearer {boot.json()['access_token']}"}

    dept = client.post(
        "/api/v1/departments",
        headers=admin_hdr,
        json={"name": "Engineering"},
    )
    assert dept.status_code == 201
    dept_id = dept.json()["id"]

    reg_user = client.post(
        "/api/v1/auth/register",
        json={
            "email": "desktop.emp@example.com",
            "full_name": "Rohan Nair",
            "password": "WorkerPassword!123",
            "department": "Engineering",
        },
    )
    assert reg_user.status_code == 201

    emp = client.post(
        "/api/v1/employees",
        headers=admin_hdr,
        json={
            "employee_code": "EMP-1401",
            "first_name": "Rohan",
            "last_name": "Nair",
            "email": "desktop.emp@example.com",
            "login_email": "desktop.emp@example.com",
            "department_id": dept_id,
            "designation": "Windows QA",
            "joining_date": "2026-01-01",
        },
    )
    assert emp.status_code == 201

    login = client.post(
        "/api/v1/auth/login",
        json={"email": "desktop.emp@example.com", "password": "WorkerPassword!123"},
    )
    assert login.status_code == 200
    emp_hdr = {"Authorization": f"Bearer {login.json()['access_token']}"}
    rtok = login.json()["refresh_token"]

    # Enable mandatory admin approval for device registration
    upd_org = client.put(
        "/api/v1/settings/organization",
        headers=admin_hdr,
        json={"require_device_approval": True},
    )
    assert upd_org.status_code == 200

    # Check initial device status -> not_registered
    st0 = client.get(
        "/api/v1/devices/status",
        headers=emp_hdr,
        params={"device_identifier": "WIN-ROHAN-01"},
    )
    assert st0.status_code == 200
    assert st0.json()["approval_status"] == "not_registered"

    # Register Windows device while approval is required -> pending_approval
    reg_dev = client.post(
        "/api/v1/devices/register",
        headers=emp_hdr,
        json={
            "device_name": "ROHAN-WIN11",
            "device_identifier": "WIN-ROHAN-01",
            "os_name": "Windows",
            "os_version": "11 Pro",
            "agent_version": "0.1.0",
        },
    )
    assert reg_dev.status_code == 201
    dev_id = reg_dev.json()["device"]["id"]
    assert reg_dev.json()["approval_required"] is True
    assert reg_dev.json()["device"]["approval_status"] in ("pending", "pending_approval")
    assert reg_dev.json()["device"]["effective_status"] == "pending_approval"

    # Cannot start work session before admin approval
    blocked_start = client.post(
        "/api/v1/sessions/start",
        headers=emp_hdr,
        json={"device_identifier": "WIN-ROHAN-01"},
    )
    assert blocked_start.status_code in (403, 404)

    # Admin approves device -> desktop polls & claims credential
    appr = client.put(f"/api/v1/devices/{dev_id}/approve", headers=admin_hdr)
    assert appr.status_code == 200
    assert appr.json()["device"]["approval_status"] == "active"

    claim = client.post(
        "/api/v1/devices/register",
        headers=emp_hdr,
        json={
            "device_name": "ROHAN-WIN11",
            "device_identifier": "WIN-ROHAN-01",
            "os_name": "Windows",
            "os_version": "11 Pro",
            "agent_version": "0.1.0",
        },
    )
    assert claim.status_code == 201
    dev_cred = claim.json()["device_credential_token"]
    assert dev_cred and dev_cred.startswith("wf360_dev_")

    # Check employee's /devices/me and /agent/policy
    me_devs = client.get("/api/v1/devices/me", headers=emp_hdr)
    assert me_devs.status_code == 200
    assert len(me_devs.json()) == 1

    pol = client.get("/api/v1/agent/policy", headers=emp_hdr)
    assert pol.status_code == 200
    assert "assigned_shift" in pol.json()
    assert "break_allowance_minutes" in pol.json()

    # Start work session & send heartbeat with X-Device-Credential
    ws = client.post(
        "/api/v1/sessions/start",
        headers=emp_hdr,
        json={"device_identifier": "WIN-ROHAN-01"},
    )
    assert ws.status_code == 201
    sid = ws.json()["id"]

    hb = client.post(
        "/api/v1/agent/heartbeat",
        headers={**emp_hdr, "X-Device-Credential": dev_cred},
        json={
            "device_identifier": "WIN-ROHAN-01",
            "agent_version": "0.1.0",
            "current_session_id": sid,
            "connection_status": "connected",
            "current_application": "Code",
        },
    )
    assert hb.status_code == 200

    # Publish a Windows release and check /api/v1/agent/version + /agent/update-status
    rel = client.post(
        "/api/v1/agent/releases",
        headers=admin_hdr,
        json={
            "version": "1.2.0",
            "platform": "windows",
            "min_os_version": "Windows 10",
            "release_notes": "Phase 14 release",
            "is_stable": True,
            "status": "published",
        },
    )
    assert rel.status_code == 201
    ver = client.get(
        "/api/v1/agent/version",
        headers=emp_hdr,
        params={"current_version": "0.1.0"},
    )
    assert ver.status_code == 200
    assert ver.json()["update_available"] is True
    assert ver.json()["recommended_version"] == "1.2.0"

    upd = client.post(
        "/api/v1/agent/update-status",
        headers=emp_hdr,
        json={
            "device_identifier": "WIN-ROHAN-01",
            "installed_version": "0.1.0",
            "target_version": "1.2.0",
            "state": "update_available",
        },
    )
    assert upd.status_code == 200

    # Revoking device blocks subsequent heartbeats immediately
    rev = client.put(f"/api/v1/devices/{dev_id}/revoke", headers=admin_hdr)
    assert rev.status_code == 200
    blocked_hb = client.post(
        "/api/v1/agent/heartbeat",
        headers={**emp_hdr, "X-Device-Credential": dev_cred},
        json={
            "device_identifier": "WIN-ROHAN-01",
            "agent_version": "0.1.0",
            "current_session_id": sid,
            "connection_status": "connected",
        },
    )
    assert blocked_hb.status_code in (401, 403)

    # Refresh token rotation + logout revokes session
    ref = client.post("/api/v1/auth/refresh", json={"refresh_token": rtok})
    assert ref.status_code == 200
    new_tok = ref.json()["access_token"]
    lo = client.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {new_tok}"})
    assert lo.status_code == 200
