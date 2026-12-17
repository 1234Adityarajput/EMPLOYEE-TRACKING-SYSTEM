from fastapi.testclient import TestClient


def _bootstrap_admin_headers(client: TestClient) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/bootstrap-admin",
        json={
            "email": "admin@example.com",
            "full_name": "Workforce Admin",
            "password": "AdminPassword!123",
            "department": "Administration",
        },
    )
    assert res.status_code == 201
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_department_crud_and_reassignment_protection(client: TestClient) -> None:
    headers = _bootstrap_admin_headers(client)

    # Create two departments
    eng_res = client.post(
        "/api/v1/departments",
        headers=headers,
        json={
            "name": "Engineering",
            "description": "Core platform engineering",
            "head_name": "Priya Nair",
            "status": "active",
        },
    )
    assert eng_res.status_code == 201
    eng_id = eng_res.json()["id"]

    ops_res = client.post(
        "/api/v1/departments",
        headers=headers,
        json={
            "name": "Operations",
            "description": "Cloud & IT ops",
            "head_name": "Lucas Ferreira",
            "status": "active",
        },
    )
    assert ops_res.status_code == 201
    ops_id = ops_res.json()["id"]

    # Duplicate department name blocked
    dup_res = client.post(
        "/api/v1/departments",
        headers=headers,
        json={"name": "engineering"},
    )
    assert dup_res.status_code == 409
    assert dup_res.json()["error"]["code"] == "DUPLICATE_DEPARTMENT_NAME"

    # Assign an employee to Engineering
    emp_res = client.post(
        "/api/v1/employees",
        headers=headers,
        json={
            "employee_code": "EMP-2001",
            "first_name": "Aarav",
            "last_name": "Mehta",
            "email": "aarav.mehta@example.com",
            "designation": "Backend Engineer",
            "department_id": eng_id,
            "joining_date": "2026-01-15",
            "work_location": "remote",
        },
    )
    assert emp_res.status_code == 201

    # Deleting Engineering without reassignment must fail with 409
    blocked = client.delete(f"/api/v1/departments/{eng_id}", headers=headers)
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "DEPARTMENT_HAS_EMPLOYEES"

    # Deleting Engineering WITH reassignment to Operations succeeds
    reassigned = client.delete(
        f"/api/v1/departments/{eng_id}?reassign_to_department_id={ops_id}",
        headers=headers,
    )
    assert reassigned.status_code == 200

    # Verify employee now belongs to Operations
    emp_list = client.get("/api/v1/employees", headers=headers)
    assert emp_list.status_code == 200
    assert emp_list.json()["items"][0]["department_name"] == "Operations"


def test_employee_lifecycle_search_export_and_devices(client: TestClient) -> None:
    headers = _bootstrap_admin_headers(client)

    dept = client.post(
        "/api/v1/departments",
        headers=headers,
        json={"name": "Product Design", "status": "active"},
    ).json()

    # Create employee
    create_res = client.post(
        "/api/v1/employees",
        headers=headers,
        json={
            "employee_code": "EMP-3001",
            "first_name": "Elena",
            "last_name": "Rostova",
            "email": "elena.rostova@example.com",
            "phone_number": "+49 30 123456",
            "department_id": dept["id"],
            "designation": "Staff Product Designer",
            "employment_type": "full_time",
            "reporting_manager_name": "Sophia Chen",
            "joining_date": "2025-11-01",
            "work_location": "remote",
            "employment_status": "active",
            "work_configuration": {
                "work_schedule": "Mon-Fri · 09:00 - 17:30",
                "daily_working_hours": 8.0,
                "timezone": "Europe/Berlin",
                "tracking_policy": "standard",
            },
            "login_email": "elena.rostova@example.com",
            "is_account_active": True,
        },
    )
    assert create_res.status_code == 201
    emp = create_res.json()
    emp_id = emp["id"]
    assert "hashed_password" not in emp
    assert "password" not in emp
    assert emp["work_configuration"]["timezone"] == "Europe/Berlin"

    # Duplicate employee_code prevented
    dup_code = client.post(
        "/api/v1/employees",
        headers=headers,
        json={
            "employee_code": "emp-3001",
            "first_name": "Duplicate",
            "last_name": "User",
            "email": "other@example.com",
            "department_id": dept["id"],
            "designation": "Designer",
            "joining_date": "2026-01-01",
        },
    )
    assert dup_code.status_code == 409
    assert dup_code.json()["error"]["code"] == "DUPLICATE_EMPLOYEE_CODE"

    # Search and filter
    search_res = client.get(
        "/api/v1/employees?search=Rostova&sort_by=full_name&sort_order=asc",
        headers=headers,
    )
    assert search_res.status_code == 200
    assert search_res.json()["total"] == 1
    assert search_res.json()["summary"]["remote_employees"] == 1

    # Update employee
    patch_res = client.patch(
        f"/api/v1/employees/{emp_id}",
        headers=headers,
        json={"designation": "Principal Designer"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["designation"] == "Principal Designer"

    # Deactivate & reactivate
    deact = client.post(f"/api/v1/employees/{emp_id}/deactivate", headers=headers)
    assert deact.status_code == 200
    assert deact.json()["is_account_active"] is False
    assert deact.json()["employment_status"] == "inactive"

    react = client.post(f"/api/v1/employees/{emp_id}/reactivate", headers=headers)
    assert react.status_code == 200
    assert react.json()["is_account_active"] is True
    assert react.json()["employment_status"] == "active"

    # Device assignment & revocation
    dev_res = client.post(
        f"/api/v1/employees/{emp_id}/devices",
        headers=headers,
        json={
            "device_name": "WIN11-DSN-011",
            "device_identifier": "DEV-WIN11-011",
            "os_name": "Windows 11 Pro",
            "os_version": "24H2",
            "agent_version": "0.1.0",
        },
    )
    assert dev_res.status_code == 201
    dev_id = dev_res.json()["id"]
    assert dev_res.json()["is_demo"] is False

    revoke_res = client.post(
        f"/api/v1/employees/{emp_id}/devices/{dev_id}/revoke",
        headers=headers,
    )
    assert revoke_res.status_code == 200
    assert revoke_res.json()["registration_status"] == "revoked"

    # Export CSV
    csv_res = client.get("/api/v1/employees/export", headers=headers)
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    assert "EMP-3001" in csv_res.text


def test_rbac_blocks_standard_employee_from_employee_management(
    client: TestClient,
) -> None:
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "worker@example.com",
            "full_name": "Regular Worker",
            "password": "StrongPassword!123",
        },
    )
    token = reg.json()["access_token"]
    res = client.get(
        "/api/v1/employees",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 403


def test_create_and_update_employee_provisions_login_account(
    client: TestClient,
) -> None:
    headers = _bootstrap_admin_headers(client)

    dept_res = client.post(
        "/api/v1/departments",
        headers=headers,
        json={"name": "Support", "status": "active"},
    )
    assert dept_res.status_code == 201
    dept_id = dept_res.json()["id"]

    emp_res = client.post(
        "/api/v1/employees",
        headers=headers,
        json={
            "employee_code": "EMP-4001",
            "first_name": "Neha",
            "last_name": "Verma",
            "email": "neha.verma@example.com",
            "login_email": "neha.login@example.com",
            "password": "AgentLogin!123",
            "designation": "Support Specialist",
            "department_id": dept_id,
            "joining_date": "2026-02-01",
            "work_location": "remote",
            "is_account_active": True,
        },
    )
    assert emp_res.status_code == 201
    emp_data = emp_res.json()
    emp_id = emp_data["id"]
    assert emp_data["login_email"] == "neha.login@example.com"

    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "neha.login@example.com", "password": "AgentLogin!123"},
    )
    assert login_res.status_code == 200
    assert login_res.json()["user"]["role"] == "employee"

    patch_res = client.patch(
        f"/api/v1/employees/{emp_id}",
        headers=headers,
        json={"password": "NewAgentPass!456"},
    )
    assert patch_res.status_code == 200

    old_login = client.post(
        "/api/v1/auth/login",
        json={"email": "neha.login@example.com", "password": "AgentLogin!123"},
    )
    assert old_login.status_code == 401

    new_login = client.post(
        "/api/v1/auth/login",
        json={"email": "neha.login@example.com", "password": "NewAgentPass!456"},
    )
    assert new_login.status_code == 200
