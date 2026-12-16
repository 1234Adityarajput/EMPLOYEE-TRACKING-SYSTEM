import csv
import io
import uuid
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app.db.session import get_session_factory
from app.models.agent_tracking import (
    ApplicationCategory,
    ApplicationUsageLog,
    BreakType,
    WorkBreak,
)
from app.models.attendance import Attendance, AttendanceStatus
from app.models.employee_device import (
    EmployeeDevice,
    EmployeeDeviceConnectionStatus,
    EmployeeDeviceRegistrationStatus,
)
from app.models.monitoring import (
    ActivityEvent,
    ActivityEventType,
    EmployeeLiveStatus,
    LiveWorkStatus,
)
from app.models.task_management import Project, ProjectStatus, Task, TaskPriority, TaskStatus
from app.models.usage_monitoring import WebsiteUsageLog
from app.models.user import User, UserRole
from app.models.work_session import SessionStatus, WorkSession


def _bootstrap_org(client: TestClient, tmp_path: Path):
    import os

    os.environ["WORKFORCE360_UPLOAD_DIR"] = str(tmp_path / "uploads")

    boot = client.post(
        "/api/v1/auth/bootstrap-admin",
        json={
            "email": "admin10@example.com",
            "full_name": "Admin Ten",
            "password": "AdminPassword!123",
        },
    )
    assert boot.status_code == 201
    admin_hdr = {"Authorization": f"Bearer {boot.json()['access_token']}"}

    dept_eng = client.post(
        "/api/v1/departments", headers=admin_hdr, json={"name": "Engineering"}
    ).json()
    dept_sales = client.post(
        "/api/v1/departments", headers=admin_hdr, json={"name": "Sales"}
    ).json()

    # Manager scoped strictly to Engineering
    client.post(
        "/api/v1/auth/register",
        json={
            "email": "mgr.eng@example.com",
            "full_name": "Eng Manager",
            "password": "ManagerPassword!123",
            "department": "Engineering",
        },
    )
    with get_session_factory()() as db:
        mgr = db.query(User).filter(User.email == "mgr.eng@example.com").first()
        assert mgr is not None
        mgr.role = UserRole.MANAGER
        db.commit()
    mgr_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "mgr.eng@example.com", "password": "ManagerPassword!123"},
    ).json()["access_token"]
    mgr_hdr = {"Authorization": f"Bearer {mgr_tok}"}

    # Employee 1 in Engineering
    client.post(
        "/api/v1/auth/register",
        json={
            "email": "emp10a@example.com",
            "full_name": "Alice Dev",
            "password": "EmpPassword!123",
        },
    )
    emp1 = client.post(
        "/api/v1/employees",
        headers=admin_hdr,
        json={
            "employee_code": "EMP-1001",
            "first_name": "Alice",
            "last_name": "Dev",
            "email": "emp10a@example.com",
            "login_email": "emp10a@example.com",
            "department_id": dept_eng["id"],
            "designation": "Senior Engineer",
            "joining_date": "2026-01-05",
        },
    ).json()
    emp1_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "emp10a@example.com", "password": "EmpPassword!123"},
    ).json()["access_token"]
    emp1_hdr = {"Authorization": f"Bearer {emp1_tok}"}

    # Employee 2 in Sales (no tracking data initially -> tests missing tracking vs zero activity)
    client.post(
        "/api/v1/auth/register",
        json={
            "email": "emp10b@example.com",
            "full_name": "Bob Sales",
            "password": "EmpPassword!123",
        },
    )
    emp2 = client.post(
        "/api/v1/employees",
        headers=admin_hdr,
        json={
            "employee_code": "EMP-1002",
            "first_name": "Bob",
            "last_name": "Sales",
            "email": "emp10b@example.com",
            "login_email": "emp10b@example.com",
            "department_id": dept_sales["id"],
            "designation": "Account Executive",
            "joining_date": "2026-01-06",
        },
    ).json()

    return admin_hdr, mgr_hdr, emp1_hdr, dept_eng, dept_sales, emp1, emp2


def _seed_telemetry_and_tasks(emp1_id: str, dept_eng_id: str):
    now = datetime.now(UTC)
    today = now.date()
    start_1 = now - timedelta(hours=5)
    end_1 = now - timedelta(hours=1)
    # Overlapping second session (overlaps 2 hours with session 1 -> total merged span must be 5h, NOT 8h!)
    start_2 = now - timedelta(hours=3)
    end_2 = now

    e1_uuid = uuid.UUID(emp1_id)
    d1_uuid = uuid.UUID(dept_eng_id)

    with get_session_factory()() as db:
        dev = EmployeeDevice(
            employee_id=e1_uuid,
            device_name="ALICE-LAPTOP",
            device_identifier="DEV-1001",
            os_name="Windows 11",
            registration_status=EmployeeDeviceRegistrationStatus.ACTIVE,
            connection_status=EmployeeDeviceConnectionStatus.CONNECTED,
            last_seen_at=now,
        )
        db.add(dev)
        db.flush()

        s1 = WorkSession(
            employee_id=e1_uuid,
            employee_device_id=dev.id,
            status=SessionStatus.ENDED,
            started_at=start_1,
            ended_at=end_1,
            last_activity_at=end_1,
            active_seconds=10800,
            idle_seconds=1800,
            break_seconds=1800,
        )
        s2 = WorkSession(
            employee_id=e1_uuid,
            employee_device_id=dev.id,
            status=SessionStatus.ACTIVE,
            started_at=start_2,
            ended_at=None,
            last_activity_at=end_2,
            active_seconds=7200,
            idle_seconds=900,
            break_seconds=0,
        )
        db.add_all([s1, s2])
        db.flush()

        db.add(
            EmployeeLiveStatus(
                employee_id=e1_uuid,
                current_session_id=s2.id,
                current_device_id=dev.id,
                status=LiveWorkStatus.ACTIVE,
                session_started_at=start_2,
                last_activity_at=now,
                last_heartbeat_at=now,
                active_seconds=7200,
            )
        )

        # Declared 30m lunch break
        db.add(
            WorkBreak(
                employee_id=e1_uuid,
                work_session_id=s1.id,
                employee_device_id=dev.id,
                break_type=BreakType.LUNCH,
                reason="Lunch",
                started_at=start_1 + timedelta(hours=2),
                ended_at=start_1 + timedelta(hours=2, minutes=30),
                duration_seconds=1800,
            )
        )

        # Activity events: 3h active, 30m idle
        db.add_all(
            [
                ActivityEvent(
                    employee_id=e1_uuid,
                    work_session_id=s1.id,
                    employee_device_id=dev.id,
                    event_type=ActivityEventType.USER_ACTIVE,
                    occurred_at=start_1 + timedelta(hours=2),
                    duration_seconds=7200,
                    idle_seconds=0,
                    application_name="VS Code",
                ),
                ActivityEvent(
                    employee_id=e1_uuid,
                    work_session_id=s2.id,
                    employee_device_id=dev.id,
                    event_type=ActivityEventType.USER_ACTIVE,
                    occurred_at=end_2,
                    duration_seconds=3600,
                    idle_seconds=0,
                    application_name="VS Code",
                ),
                ActivityEvent(
                    employee_id=e1_uuid,
                    work_session_id=s1.id,
                    employee_device_id=dev.id,
                    event_type=ActivityEventType.USER_IDLE,
                    occurred_at=start_1 + timedelta(hours=3),
                    duration_seconds=1800,
                    idle_seconds=1800,
                ),
            ]
        )

        # Application usage: 3h productive (VS Code), 1h unproductive (Discord) -> 75.0% productivity
        db.add_all(
            [
                ApplicationUsageLog(
                    employee_id=e1_uuid,
                    work_session_id=s1.id,
                    employee_device_id=dev.id,
                    application_name="Visual Studio Code",
                    executable_name="code.exe",
                    category=ApplicationCategory.PRODUCTIVE,
                    started_at=now - timedelta(hours=4),
                    ended_at=now - timedelta(hours=1),
                    duration_seconds=10800,
                ),
                ApplicationUsageLog(
                    employee_id=e1_uuid,
                    work_session_id=s2.id,
                    employee_device_id=dev.id,
                    application_name="Discord",
                    executable_name="discord.exe",
                    category=ApplicationCategory.UNPRODUCTIVE,
                    started_at=now - timedelta(hours=1),
                    ended_at=now,
                    duration_seconds=3600,
                ),
            ]
        )

        # Website usage: 1h GitHub (productive)
        db.add(
            WebsiteUsageLog(
                employee_id=e1_uuid,
                work_session_id=s1.id,
                employee_device_id=dev.id,
                domain="github.com",
                browser_name="Chrome",
                browser_executable="chrome.exe",
                category=ApplicationCategory.PRODUCTIVE,
                started_at=now - timedelta(hours=2),
                ended_at=now - timedelta(hours=1),
                duration_seconds=3600,
            )
        )

        # Attendance: today PRESENT, yesterday LATE
        db.add_all(
            [
                Attendance(
                    employee_id=e1_uuid,
                    attendance_date=today,
                    check_in_at=start_1,
                    check_out_at=now,
                    total_working_minutes=270,
                    break_duration_minutes=30,
                    late_duration_minutes=0,
                    status=AttendanceStatus.PRESENT,
                ),
                Attendance(
                    employee_id=e1_uuid,
                    attendance_date=today - timedelta(days=1),
                    check_in_at=start_1 - timedelta(days=1),
                    check_out_at=end_1 - timedelta(days=1),
                    total_working_minutes=240,
                    break_duration_minutes=30,
                    late_duration_minutes=25,
                    status=AttendanceStatus.LATE,
                ),
            ]
        )

        # Project & Tasks: 1 completed, 1 overdue
        proj = Project(
            name="Core Analytics",
            code="CORE-10",
            start_date=today - timedelta(days=10),
            department_id=d1_uuid,
            status=ProjectStatus.ACTIVE,
        )
        db.add(proj)
        db.flush()

        db.add_all(
            [
                Task(
                    task_code="TSK-1001",
                    title="Implement interval dedup",
                    project_id=proj.id,
                    assigned_employee_id=e1_uuid,
                    department_id=d1_uuid,
                    priority=TaskPriority.HIGH,
                    status=TaskStatus.COMPLETED,
                    start_date=today - timedelta(days=5),
                    due_date=today,
                    estimated_hours=4.0,
                    actual_seconds=10800,
                    progress_percent=100,
                    reviewed_at=now,
                ),
                Task(
                    task_code="TSK-1002",
                    title="Prepare Q4 report",
                    project_id=proj.id,
                    assigned_employee_id=e1_uuid,
                    department_id=d1_uuid,
                    priority=TaskPriority.MEDIUM,
                    status=TaskStatus.IN_PROGRESS,
                    start_date=today - timedelta(days=4),
                    due_date=today - timedelta(days=1),
                    estimated_hours=3.0,
                    actual_seconds=3600,
                    progress_percent=50,
                ),
            ]
        )
        db.commit()
        return str(proj.id)


def test_phase10_analytics_calculations_dedup_and_rbac(
    client: TestClient, tmp_path: Path
) -> None:
    admin_hdr, mgr_hdr, emp1_hdr, dept_eng, dept_sales, emp1, emp2 = _bootstrap_org(
        client, tmp_path
    )
    proj_id = _seed_telemetry_and_tasks(emp1["id"], dept_eng["id"])

    # 1. Overview analytics (Admin)
    ov_res = client.get(
        "/api/v1/analytics/overview?date_range=7d", headers=admin_hdr
    )
    assert ov_res.status_code == 200, ov_res.text
    ov = ov_res.json()
    kpis = {k["key"]: k for k in ov["kpis"]}
    assert set(kpis.keys()) == {
        "total_working_hours",
        "total_active_hours",
        "total_idle_hours",
        "total_break_hours",
        "avg_productivity_pct",
        "completed_tasks",
        "overdue_tasks",
        "employees_currently_active",
    }
    # Overlapping 5h total span minus 0.5h break = 4.5h working time (NOT 8h!)
    assert 4.4 <= kpis["total_working_hours"]["value"] <= 4.6
    assert abs(kpis["total_active_hours"]["value"] - 3.0) < 0.1
    assert abs(kpis["total_idle_hours"]["value"] - 0.5) < 0.1
    assert abs(kpis["total_break_hours"]["value"] - 0.5) < 0.1
    # Productive 3h / (3h + 1h) = 75.0%
    assert kpis["avg_productivity_pct"]["value"] == 75.0
    assert kpis["completed_tasks"]["value"] == 1.0
    assert kpis["overdue_tasks"]["value"] == 1.0
    assert kpis["employees_currently_active"]["value"] == 1.0

    # 2. Employee list & missing tracking data check
    emp_list_res = client.get(
        "/api/v1/analytics/employees?date_range=7d", headers=admin_hdr
    )
    assert emp_list_res.status_code == 200
    emp_items = {item["employee_id"]: item for item in emp_list_res.json()["items"]}
    assert emp_items[emp1["id"]]["has_tracking_data"] is True
    assert emp_items[emp1["id"]]["productivity_percentage"] == 75.0
    assert emp_items[emp2["id"]]["has_tracking_data"] is False
    # Missing tracking data must be None, NOT 0% productivity!
    assert emp_items[emp2["id"]]["productivity_percentage"] is None

    # 3. Employee detail analytics (self access allowed, cross-employee blocked)
    self_detail = client.get(
        f"/api/v1/analytics/employees/{emp1['id']}?date_range=7d",
        headers=emp1_hdr,
    )
    assert self_detail.status_code == 200
    detail_json = self_detail.json()
    assert len(detail_json["application_distribution"]) == 2
    assert len(detail_json["break_history"]) == 1
    assert len(detail_json["attendance_history"]) == 2
    assert len(detail_json["project_contributions"]) == 1
    assert detail_json["project_contributions"][0]["project_id"] == proj_id

    cross_emp = client.get(
        f"/api/v1/analytics/employees/{emp2['id']}?date_range=7d",
        headers=emp1_hdr,
    )
    assert cross_emp.status_code == 403

    # Employee blocked from org-wide overview and reports
    assert (
        client.get("/api/v1/analytics/overview", headers=emp1_hdr).status_code == 403
    )
    assert (
        client.get("/api/v1/reports/working-hours", headers=emp1_hdr).status_code
        == 403
    )

    # 4. Manager scoping: Engineering allowed, Sales denied
    mgr_depts = client.get("/api/v1/analytics/departments", headers=mgr_hdr)
    assert mgr_depts.status_code == 200
    dept_ids_seen = [d["department_id"] for d in mgr_depts.json()["items"]]
    assert dept_eng["id"] in dept_ids_seen
    assert dept_sales["id"] not in dept_ids_seen

    assert (
        client.get(
            f"/api/v1/analytics/departments/{dept_sales['id']}", headers=mgr_hdr
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/analytics/departments/{dept_eng['id']}", headers=mgr_hdr
        ).status_code
        == 200
    )

    # 5. Configurable productivity rules
    rules_put = client.put(
        "/api/v1/analytics/rules",
        headers=admin_hdr,
        json={"exclude_breaks_from_working_time": False},
    )
    assert rules_put.status_code == 200
    ov_no_break_excl = client.get(
        "/api/v1/analytics/overview?date_range=7d", headers=admin_hdr
    ).json()
    kpis_2 = {k["key"]: k for k in ov_no_break_excl["kpis"]}
    assert 4.9 <= kpis_2["total_working_hours"]["value"] <= 5.1


def test_phase10_reports_exports_history_scheduler_and_audit(
    client: TestClient, tmp_path: Path
) -> None:
    admin_hdr, mgr_hdr, emp1_hdr, dept_eng, _, emp1, _ = _bootstrap_org(
        client, tmp_path
    )
    _seed_telemetry_and_tasks(emp1["id"], dept_eng["id"])

    # 1. Verify all dedicated report endpoints
    for path in [
        "/api/v1/reports/working-hours?date_range=7d&grouping=employee",
        "/api/v1/reports/working-hours?date_range=7d&grouping=daily",
        "/api/v1/reports/working-hours?date_range=7d&grouping=weekly",
        "/api/v1/reports/working-hours?date_range=7d&grouping=monthly",
        "/api/v1/reports/working-hours?date_range=7d&grouping=department",
        "/api/v1/reports/active-idle?date_range=7d",
        "/api/v1/reports/breaks?date_range=7d",
        "/api/v1/reports/attendance?date_range=7d",
        "/api/v1/reports/application-usage?date_range=7d",
        "/api/v1/reports/website-usage?date_range=7d",
        "/api/v1/reports/tasks?date_range=7d",
        "/api/v1/reports/projects?date_range=7d",
    ]:
        res = client.get(path, headers=admin_hdr)
        assert res.status_code == 200, f"Failed {path}: {res.text}"

    # 2. Preview custom report
    prev_res = client.post(
        "/api/v1/reports/preview",
        headers=admin_hdr,
        json={
            "report_name": "Weekly Productivity Preview",
            "report_category": "productivity_analytics",
            "file_format": "pdf",
            "date_range": "7d",
            "grouping": "employee",
        },
    )
    assert prev_res.status_code == 200
    assert prev_res.json()["total_rows"] == 2

    # 3. Generate & download PDF, XLSX, CSV
    generated_ids: dict[str, str] = {}
    for fmt in ("pdf", "xlsx", "csv"):
        gen = client.post(
            "/api/v1/reports/generate",
            headers=admin_hdr,
            json={
                "report_name": f"Q4 Export {fmt.upper()}",
                "report_category": "working_hours",
                "file_format": fmt,
                "date_range": "7d",
                "grouping": "employee",
            },
        )
        assert gen.status_code == 201, gen.text
        rep_id = gen.json()["id"]
        generated_ids[fmt] = rep_id
        assert gen.json()["file_size_bytes"] > 0

        dl = client.get(f"/api/v1/reports/{rep_id}/download", headers=admin_hdr)
        assert dl.status_code == 200
        if fmt == "pdf":
            assert dl.content[:4] == b"%PDF"
        elif fmt == "xlsx":
            wb = load_workbook(io.BytesIO(dl.content))
            assert "Summary" in wb.sheetnames
            assert "Report Data" in wb.sheetnames
        elif fmt == "csv":
            rows = list(csv.reader(io.StringIO(dl.content.decode("utf-8"))))
            assert len(rows) >= 2

    # 4. Manager cannot download Admin's org-wide report (no dept filter)
    assert (
        client.get(
            f"/api/v1/reports/{generated_ids['pdf']}/download", headers=mgr_hdr
        ).status_code
        == 403
    )

    # 5. Report History, Regenerate, Delete
    hist = client.get("/api/v1/reports/history", headers=admin_hdr)
    assert hist.status_code == 200
    assert hist.json()["total"] == 3

    regen = client.post(
        f"/api/v1/reports/{generated_ids['csv']}/regenerate", headers=admin_hdr
    )
    assert regen.status_code == 200

    dele = client.delete(
        f"/api/v1/reports/{generated_ids['csv']}", headers=admin_hdr
    )
    assert dele.status_code == 200

    # 6. Scheduled Reports & honest unconfigured SMTP status
    sched_create = client.post(
        "/api/v1/reports/scheduled",
        headers=admin_hdr,
        json={
            "report_name": "Weekly Digest",
            "report_category": "productivity_analytics",
            "date_range_rule": "last_7_days",
            "frequency": "weekly",
            "export_format": "pdf",
            "recipients": ["hr@example.com"],
            "is_enabled": True,
        },
    )
    assert sched_create.status_code == 201
    sched_id = sched_create.json()["id"]

    run_res = client.post(
        f"/api/v1/reports/scheduled/{sched_id}/run", headers=admin_hdr
    )
    assert run_res.status_code == 200
    run_data = run_res.json()
    # Since SMTP is not configured in test env, status must be "unconfigured", never simulated as "sent"
    assert run_data["last_delivery_status"] == "unconfigured"
    assert run_data["recent_deliveries"][0]["status"] == "unconfigured"

    # 7. Audit log verification
    audits = client.get("/api/v1/reports/audit-logs", headers=admin_hdr)
    assert audits.status_code == 200
    actions = {a["action"] for a in audits.json()}
    assert {"previewed", "generated", "downloaded", "regenerated", "deleted", "scheduled_created", "scheduled_run"}.issubset(actions)


def test_phase10_date_filters_disconnected_agent_not_absent_and_pagination(
    client: TestClient, tmp_path: Path
) -> None:
    admin_hdr, _, _, dept_eng, _, emp1, _ = _bootstrap_org(client, tmp_path)
    _seed_telemetry_and_tasks(emp1["id"], dept_eng["id"])

    # Mark employee's live status OFFLINE / device DISCONNECTED (must NOT fabricate an absence!)
    with get_session_factory()() as db:
        live = db.query(EmployeeLiveStatus).filter(EmployeeLiveStatus.employee_id == uuid.UUID(emp1["id"])).first()
        assert live is not None
        live.status = LiveWorkStatus.OFFLINE
        dev = db.query(EmployeeDevice).filter(EmployeeDevice.employee_id == uuid.UUID(emp1["id"])).first()
        assert dev is not None
        dev.connection_status = EmployeeDeviceConnectionStatus.OFFLINE
        db.commit()

    att_rep = client.get("/api/v1/reports/attendance?date_range=7d", headers=admin_hdr)
    assert att_rep.status_code == 200
    att_summary = att_rep.json()["summary"]
    assert att_summary["absent_days"] == 0
    assert att_summary["present_days"] == 2  # PRESENT + LATE

    # Test all date presets and timezone support
    today = date.today()
    for qs in [
        "date_range=today",
        "date_range=yesterday",
        "date_range=7d",
        "date_range=30d",
        "date_range=this_month",
        "date_range=previous_month",
        f"date_range=custom&start_date={(today - timedelta(days=5)).isoformat()}&end_date={today.isoformat()}",
        "date_range=7d&timezone=Asia/Kolkata",
    ]:
        r = client.get(f"/api/v1/analytics/overview?{qs}", headers=admin_hdr)
        assert r.status_code == 200, f"Failed {qs}: {r.text}"

    # Pagination check across 25 employees
    for i in range(25):
        client.post(
            "/api/v1/employees",
            headers=admin_hdr,
            json={
                "employee_code": f"EMP-20{i:02d}",
                "first_name": f"Perf{i}",
                "last_name": "Worker",
                "email": f"perf{i}@example.com",
                "login_email": f"perf{i}@example.com",
                "department_id": dept_eng["id"],
                "designation": "Engineer",
                "joining_date": "2026-01-10",
            },
        )
    p1 = client.get("/api/v1/analytics/employees?date_range=7d&page=1&page_size=10", headers=admin_hdr)
    assert p1.status_code == 200
    assert p1.json()["total"] == 27
    assert len(p1.json()["items"]) == 10
    assert p1.json()["total_pages"] == 3
