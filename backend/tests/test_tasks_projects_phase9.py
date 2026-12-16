from datetime import UTC, date, datetime, timedelta

from fastapi.testclient import TestClient

from app.db.session import get_session_factory
from app.models.user import User, UserRole


def _setup_team(client: TestClient):
    boot = client.post(
        "/api/v1/auth/bootstrap-admin",
        json={
            "email": "admin9@example.com",
            "full_name": "Admin Nine",
            "password": "AdminPassword!123",
        },
    )
    assert boot.status_code == 201
    admin_hdr = {"Authorization": f"Bearer {boot.json()['access_token']}"}

    dept = client.post(
        "/api/v1/departments", headers=admin_hdr, json={"name": "Platform"}
    ).json()

    # Manager
    client.post(
        "/api/v1/auth/register",
        json={
            "email": "mgr9@example.com",
            "full_name": "Manager Nine",
            "password": "ManagerPassword!123",
        },
    )
    with get_session_factory()() as db:
        mgr = db.query(User).filter(User.email == "mgr9@example.com").first()
        assert mgr is not None
        mgr.role = UserRole.MANAGER
        db.commit()
    mgr_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "mgr9@example.com", "password": "ManagerPassword!123"},
    ).json()["access_token"]
    mgr_hdr = {"Authorization": f"Bearer {mgr_tok}"}

    # Employee 1
    client.post(
        "/api/v1/auth/register",
        json={
            "email": "emp9a@example.com",
            "full_name": "Aarav Mehta",
            "password": "EmpPassword!123",
        },
    )
    emp1 = client.post(
        "/api/v1/employees",
        headers=admin_hdr,
        json={
            "employee_code": "EMP-9101",
            "first_name": "Aarav",
            "last_name": "Mehta",
            "email": "emp9a@example.com",
            "login_email": "emp9a@example.com",
            "department_id": dept["id"],
            "designation": "Backend Engineer",
            "joining_date": "2026-01-10",
        },
    ).json()
    emp1_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "emp9a@example.com", "password": "EmpPassword!123"},
    ).json()["access_token"]
    emp1_hdr = {"Authorization": f"Bearer {emp1_tok}"}

    # Employee 2
    client.post(
        "/api/v1/auth/register",
        json={
            "email": "emp9b@example.com",
            "full_name": "Rohan Verma",
            "password": "EmpPassword!123",
        },
    )
    emp2 = client.post(
        "/api/v1/employees",
        headers=admin_hdr,
        json={
            "employee_code": "EMP-9102",
            "first_name": "Rohan",
            "last_name": "Verma",
            "email": "emp9b@example.com",
            "login_email": "emp9b@example.com",
            "department_id": dept["id"],
            "designation": "QA Engineer",
            "joining_date": "2026-01-11",
        },
    ).json()
    emp2_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "emp9b@example.com", "password": "EmpPassword!123"},
    ).json()["access_token"]
    emp2_hdr = {"Authorization": f"Bearer {emp2_tok}"}

    return admin_hdr, mgr_hdr, emp1_hdr, emp2_hdr, dept, emp1, emp2


def test_projects_tasks_workflow_rbac_comments_and_attachments(
    client: TestClient,
) -> None:
    admin_hdr, mgr_hdr, emp1_hdr, emp2_hdr, dept, emp1, emp2 = _setup_team(client)
    today = date.today()

    # Create project
    proj_res = client.post(
        "/api/v1/projects",
        headers=mgr_hdr,
        json={
            "name": "Telemetry Core v3",
            "code": "TEL-300",
            "description": "Phase 9 project management rollout",
            "start_date": today.isoformat(),
            "end_date": (today + timedelta(days=14)).isoformat(),
            "project_manager_id": emp1["id"],
            "department_id": dept["id"],
            "assigned_employee_ids": [emp1["id"], emp2["id"]],
            "priority": "high",
            "status": "active",
        },
    )
    assert proj_res.status_code == 201
    proj = proj_res.json()

    # Add milestone
    ms_res = client.post(
        f"/api/v1/projects/{proj['id']}/milestones",
        headers=mgr_hdr,
        json={
            "title": "Beta Release",
            "due_date": (today + timedelta(days=7)).isoformat(),
        },
    )
    assert ms_res.status_code == 201

    # Employee cannot create task
    deny_create = client.post(
        "/api/v1/tasks",
        headers=emp1_hdr,
        json={
            "title": "Unauthorized Task",
            "project_id": proj["id"],
            "start_date": today.isoformat(),
            "due_date": (today + timedelta(days=2)).isoformat(),
        },
    )
    assert deny_create.status_code == 403

    # Manager creates task assigned to emp1
    t1_res = client.post(
        "/api/v1/tasks",
        headers=mgr_hdr,
        json={
            "title": "Build Idempotent Offline Queue",
            "description": "Ensure UUID deduplication across retries",
            "category": "Backend",
            "project_id": proj["id"],
            "assigned_employee_id": emp1["id"],
            "department_id": dept["id"],
            "priority": "high",
            "start_date": today.isoformat(),
            "due_date": (today + timedelta(days=1)).isoformat(),
            "estimated_hours": 6.0,
        },
    )
    assert t1_res.status_code == 201
    t1 = t1_res.json()

    # Employee 2 cannot read Employee 1's task
    assert client.get(f"/api/v1/tasks/{t1['id']}", headers=emp2_hdr).status_code == 403

    # Emp1 checks notifications -> task_assigned notification delivered
    emp1_notifs = client.get("/api/v1/notifications", headers=emp1_hdr)
    assert emp1_notifs.status_code == 200
    assert emp1_notifs.json()["unread_count"] >= 1

    # Emp1 uploads attachment deliverable and posts public comment; mgr posts internal note
    att_res = client.post(
        f"/api/v1/tasks/{t1['id']}/attachments",
        headers=emp1_hdr,
        data={"is_deliverable": "true"},
        files={"file": ("report.txt", b"verification evidence payload", "text/plain")},
    )
    assert att_res.status_code == 201
    att_id = att_res.json()["id"]

    dl_ok = client.get(
        f"/api/v1/tasks/{t1['id']}/attachments/{att_id}/download", headers=emp1_hdr
    )
    assert dl_ok.status_code == 200
    assert dl_ok.content == b"verification evidence payload"

    assert (
        client.post(
            f"/api/v1/tasks/{t1['id']}/comments",
            headers=mgr_hdr,
            json={"body": "Internal audit note", "is_internal": True},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/v1/tasks/{t1['id']}/comments",
            headers=emp1_hdr,
            json={"body": "Ready for review", "is_internal": False},
        ).status_code
        == 201
    )

    # Employee detail view hides internal comments; manager sees both
    emp_detail = client.get(f"/api/v1/tasks/{t1['id']}", headers=emp1_hdr).json()
    assert len(emp_detail["comments"]) == 1
    mgr_detail = client.get(f"/api/v1/tasks/{t1['id']}", headers=mgr_hdr).json()
    assert len(mgr_detail["comments"]) == 2

    # Emp1 starts task & submits -> manager rejects -> returns to in_progress -> resubmits -> approves
    assert (
        client.put(
            f"/api/v1/tasks/{t1['id']}/status",
            headers=emp1_hdr,
            json={"status": "in_progress", "progress_percent": 50},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/tasks/{t1['id']}/submit",
            headers=emp1_hdr,
            json={"work_notes": "Initial PR"},
        ).status_code
        == 200
    )
    reject_res = client.post(
        f"/api/v1/tasks/{t1['id']}/review",
        headers=mgr_hdr,
        json={"decision": "reject", "review_comments": "Add edge-case tests"},
    )
    assert reject_res.status_code == 200
    assert reject_res.json()["status"] == "in_progress"

    assert (
        client.post(
            f"/api/v1/tasks/{t1['id']}/submit",
            headers=emp1_hdr,
            json={"work_notes": "Added tests"},
        ).status_code
        == 200
    )
    approve_res = client.post(
        f"/api/v1/tasks/{t1['id']}/review",
        headers=mgr_hdr,
        json={"decision": "approve", "review_comments": "Looks good"},
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["status"] == "completed"

    # Reassignment, Analytics, Calendar, Workload, CSV export, Deadline notifications
    t2 = client.post(
        "/api/v1/tasks",
        headers=admin_hdr,
        json={
            "title": "Regression Suite",
            "project_id": proj["id"],
            "assigned_employee_id": emp1["id"],
            "start_date": (today - timedelta(days=3)).isoformat(),
            "due_date": (today - timedelta(days=1)).isoformat(),
            "estimated_hours": 4.0,
        },
    ).json()
    reassigned = client.put(
        f"/api/v1/tasks/{t2['id']}",
        headers=mgr_hdr,
        json={"assigned_employee_id": emp2["id"]},
    )
    assert reassigned.status_code == 200
    assert reassigned.json()["assigned_employee_id"] == emp2["id"]

    assert client.post("/api/v1/notifications/check-deadlines", headers=mgr_hdr).json()[
        "created_count"
    ] >= 1
    # Calling again is deduplicated
    assert client.post("/api/v1/notifications/check-deadlines", headers=mgr_hdr).json()[
        "created_count"
    ] == 0

    analytics = client.get("/api/v1/tasks/analytics", headers=mgr_hdr)
    assert analytics.status_code == 200
    assert analytics.json()["completed_tasks"] == 1
    assert analytics.json()["overdue_tasks"] == 1

    cal = client.get("/api/v1/tasks/calendar", headers=mgr_hdr)
    assert cal.status_code == 200
    assert len(cal.json()) >= 3  # 2 tasks + 1 milestone

    workload = client.get("/api/v1/tasks/workload", headers=mgr_hdr)
    assert workload.status_code == 200
    assert len(workload.json()) == 2

    csv_res = client.get("/api/v1/tasks/export", headers=mgr_hdr)
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]

    proj_detail = client.get(f"/api/v1/projects/{proj['id']}", headers=mgr_hdr).json()
    assert proj_detail["project"]["completed_tasks"] == 1


def test_task_timer_and_agent_idempotent_sync(client: TestClient) -> None:
    admin_hdr, mgr_hdr, emp1_hdr, _, dept, emp1, _ = _setup_team(client)
    today = date.today()

    proj = client.post(
        "/api/v1/projects",
        headers=mgr_hdr,
        json={
            "name": "Agent Sync Project",
            "code": "SYNC-9",
            "start_date": today.isoformat(),
            "department_id": dept["id"],
        },
    ).json()

    task_a = client.post(
        "/api/v1/tasks",
        headers=mgr_hdr,
        json={
            "title": "Task A",
            "project_id": proj["id"],
            "assigned_employee_id": emp1["id"],
            "start_date": today.isoformat(),
            "due_date": (today + timedelta(days=3)).isoformat(),
            "estimated_hours": 3.0,
        },
    ).json()
    task_b = client.post(
        "/api/v1/tasks",
        headers=mgr_hdr,
        json={
            "title": "Task B",
            "project_id": proj["id"],
            "assigned_employee_id": emp1["id"],
            "start_date": today.isoformat(),
            "due_date": (today + timedelta(days=4)).isoformat(),
            "estimated_hours": 2.0,
        },
    ).json()

    # Register desktop device and start work session for emp1
    dev = client.post(
        "/api/v1/agent/register-device",
        headers=emp1_hdr,
        json={
            "device_identifier": "DEV-TASK-901",
            "device_name": "WIN-TASK-901",
            "os_name": "Windows",
            "os_version": "11",
            "agent_version": "0.9.0",
        },
    )
    assert dev.status_code in (200, 201)
    sess = client.post(
        "/api/v1/sessions/start",
        headers=emp1_hdr,
        json={"device_identifier": "DEV-TASK-901"},
    )
    assert sess.status_code in (200, 201)
    session_id = sess.json()["id"]

    # Web timer start/conflict/pause/resume/stop
    assert (
        client.post(
            f"/api/v1/tasks/{task_a['id']}/timer/start?work_session_id={session_id}",
            headers=emp1_hdr,
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/v1/tasks/{task_b['id']}/timer/start", headers=emp1_hdr
        ).status_code
        == 409
    )
    assert (
        client.post(f"/api/v1/tasks/{task_a['id']}/timer/pause", headers=emp1_hdr)
        .json()["is_paused"]
        is True
    )
    assert (
        client.post(f"/api/v1/tasks/{task_a['id']}/timer/resume", headers=emp1_hdr)
        .json()["is_paused"]
        is False
    )
    assert (
        client.post(f"/api/v1/tasks/{task_a['id']}/timer/stop", headers=emp1_hdr)
        .json()["ended_at"]
        is not None
    )

    # Desktop agent /agent/tasks and idempotent /agent/task-time-entries sync
    agent_tasks = client.get("/api/v1/agent/tasks", headers=emp1_hdr)
    assert agent_tasks.status_code == 200
    assert len(agent_tasks.json()) == 2

    now = datetime.now(UTC)
    sync_payload = {
        "device_identifier": "DEV-TASK-901",
        "entries": [
            {
                "client_event_id": "tentry-unique-1",
                "task_id": task_b["id"],
                "work_session_id": session_id,
                "started_at": (now - timedelta(minutes=10)).isoformat(),
                "ended_at": now.isoformat(),
                "duration_seconds": 600,
                "notes": "Offline desktop segment",
            }
        ],
    }
    first_sync = client.post(
        "/api/v1/agent/task-time-entries", headers=emp1_hdr, json=sync_payload
    )
    assert first_sync.status_code == 200
    assert first_sync.json()["accepted"] == 1

    # Duplicate retry must deduplicate cleanly
    dup_sync = client.post(
        "/api/v1/agent/task-time-entries", headers=emp1_hdr, json=sync_payload
    )
    assert dup_sync.status_code == 200
    assert dup_sync.json()["accepted"] == 0
    assert dup_sync.json()["deduplicated"] == 1

    # Task B actual_seconds reflects exactly 600s
    t_b_after = client.get(f"/api/v1/tasks/{task_b['id']}", headers=emp1_hdr).json()
    assert t_b_after["task"]["actual_seconds"] == 600
