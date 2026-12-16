from datetime import UTC, date, datetime, time, timedelta
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db.session import get_session_factory
from app.models.employee import Employee
from app.models.work_session import SessionStatus, WorkSession
from app.services.attendance_calculator import recalculate_attendance_for_employee_date


def _setup_admin_dept_employee(client: TestClient) -> tuple[dict[str, str], str, str]:
    boot = client.post(
        "/api/v1/auth/bootstrap-admin",
        json={
            "email": "admin@example.com",
            "full_name": "Workforce Admin",
            "password": "AdminPassword!123",
        },
    )
    assert boot.status_code == 201
    headers = {"Authorization": f"Bearer {boot.json()['access_token']}"}

    dept = client.post(
        "/api/v1/departments",
        headers=headers,
        json={"name": "Engineering", "status": "active"},
    ).json()

    emp = client.post(
        "/api/v1/employees",
        headers=headers,
        json={
            "employee_code": "EMP-4001",
            "first_name": "Aarav",
            "last_name": "Mehta",
            "email": "aarav.mehta@example.com",
            "department_id": dept["id"],
            "designation": "Staff Engineer",
            "joining_date": "2026-01-01",
            "work_location": "remote",
        },
    ).json()

    return headers, dept["id"], emp["id"]


def test_schedules_and_overnight_shift_calculations(client: TestClient) -> None:
    headers, dept_id, emp_id = _setup_admin_dept_employee(client)

    # 1. Create and assign a Work Schedule
    sched_res = client.post(
        "/api/v1/schedules",
        headers=headers,
        json={
            "name": "Standard UTC Schedule",
            "working_days": ["mon", "tue", "wed", "thu", "fri"],
            "start_time": "09:00:00",
            "end_time": "18:00:00",
            "daily_working_hours": 8.0,
            "break_duration_minutes": 45,
            "grace_period_minutes": 10,
            "timezone": "UTC",
            "effective_from": "2026-01-01",
            "department_id": dept_id,
        },
    )
    assert sched_res.status_code == 201
    sched_id = sched_res.json()["id"]

    assign_sched = client.post(
        f"/api/v1/schedules/{sched_id}/assign-employees",
        headers=headers,
        json={"employee_ids": [emp_id], "effective_from": "2026-01-01"},
    )
    assert assign_sched.status_code == 200
    assert len(assign_sched.json()) == 1

    # 2. Test daytime WorkSession calculation (late check-in + break separation)
    target_day = date(2026, 12, 14)  # Monday
    session_factory = get_session_factory()
    with session_factory() as db:
        emp = db.scalar(select(Employee).where(Employee.id == uuid.UUID(emp_id)))
        assert emp is not None

        # Before scheduled workday ends (12:00 UTC), no sessions must NOT mark ABSENT
        midday = datetime(2026, 12, 14, 12, 0, tzinfo=UTC)
        premature = recalculate_attendance_for_employee_date(
            db, emp, target_day, now_utc=midday
        )
        assert premature is None

        # Insert 2 work sessions: 09:20-13:00 (30m break) and 13:45-18:00 (15m break)
        admin_user_id = db.scalar(
            select(Employee.user_id).where(Employee.id == emp.id)
        )
        # Use bootstrap admin user_id just as non-null FK for WorkSession
        from app.models.user import User

        any_user = db.scalar(select(User))
        assert any_user is not None

        ws1 = WorkSession(
            user_id=any_user.id,
            employee_id=emp.id,
            status=SessionStatus.ENDED,
            started_at=datetime(2026, 12, 14, 9, 20, tzinfo=UTC),
            ended_at=datetime(2026, 12, 14, 13, 0, tzinfo=UTC),
            active_seconds=190 * 60,
            idle_seconds=0,
            break_seconds=30 * 60,
        )
        ws2 = WorkSession(
            user_id=any_user.id,
            employee_id=emp.id,
            status=SessionStatus.ENDED,
            started_at=datetime(2026, 12, 14, 13, 45, tzinfo=UTC),
            ended_at=datetime(2026, 12, 14, 18, 0, tzinfo=UTC),
            active_seconds=240 * 60,
            idle_seconds=0,
            break_seconds=15 * 60,
        )
        db.add_all([ws1, ws2])
        db.commit()

    recalc = client.post(
        "/api/v1/attendance/recalculate",
        headers=headers,
        json={"target_date": "2026-12-14", "employee_id": emp_id},
    )
    assert recalc.status_code == 200
    att = recalc.json()[0]
    assert att["status"] == "late"
    assert att["late_duration_minutes"] == 20
    assert att["total_working_minutes"] == 430
    assert att["break_duration_minutes"] == 45

    # Recalculating again must not create duplicates
    client.post(
        "/api/v1/attendance/recalculate",
        headers=headers,
        json={"target_date": "2026-12-14", "employee_id": emp_id},
    )
    listed = client.get("/api/v1/attendance", headers=headers)
    assert listed.json()["total"] == 1

    # 3. Create Overnight Night Shift (22:00 -> 06:00) and assign to employee
    shift_res = client.post(
        "/api/v1/shifts",
        headers=headers,
        json={
            "name": "Night Ops Shift",
            "shift_type": "night",
            "start_time": "22:00:00",
            "end_time": "06:00:00",
            "break_duration_minutes": 45,
            "grace_period_minutes": 10,
            "timezone": "UTC",
        },
    )
    assert shift_res.status_code == 201
    assert shift_res.json()["is_overnight"] is True
    shift_id = shift_res.json()["id"]

    assign_shift = client.post(
        f"/api/v1/shifts/{shift_id}/assign-employees",
        headers=headers,
        json={"employee_ids": [emp_id], "effective_from": "2026-12-15"},
    )
    assert assign_shift.status_code == 200

    # Add overnight work session crossing midnight: Dec 15 22:04 -> Dec 16 06:05
    with session_factory() as db:
        from app.models.user import User

        any_user = db.scalar(select(User))
        assert any_user is not None
        ws_night = WorkSession(
            user_id=any_user.id,
            employee_id=uuid.UUID(emp_id),
            status=SessionStatus.ENDED,
            started_at=datetime(2026, 12, 15, 22, 4, tzinfo=UTC),
            ended_at=datetime(2026, 12, 16, 6, 5, tzinfo=UTC),
            active_seconds=440 * 60,
            idle_seconds=0,
            break_seconds=41 * 60,
        )
        db.add(ws_night)
        db.commit()

    night_calc = client.post(
        "/api/v1/attendance/recalculate",
        headers=headers,
        json={"target_date": "2026-12-15", "employee_id": emp_id},
    )
    assert night_calc.status_code == 200
    night_att = night_calc.json()[0]
    assert night_att["is_overnight"] is True
    assert night_att["status"] == "present"
    assert night_att["total_working_minutes"] == 440
    assert night_att["shift_name"] == "Night Ops Shift"


def test_holidays_leaves_calendar_and_csv_export(client: TestClient) -> None:
    headers, _, emp_id = _setup_admin_dept_employee(client)

    # Create Holiday on Dec 25, 2026
    hol_res = client.post(
        "/api/v1/holidays",
        headers=headers,
        json={
            "name": "Winter Holiday",
            "holiday_date": "2026-12-25",
            "holiday_type": "public",
            "description": "Company-wide public holiday",
        },
    )
    assert hol_res.status_code == 201

    # Create Leave Request for Dec 10 - Dec 11
    leave_res = client.post(
        "/api/v1/leaves",
        headers=headers,
        json={
            "employee_id": emp_id,
            "leave_type": "casual",
            "start_date": "2026-12-10",
            "end_date": "2026-12-11",
            "reason": "Family travel",
        },
    )
    assert leave_res.status_code == 201
    leave_id = leave_res.json()["id"]
    assert leave_res.json()["number_of_days"] == 2.0
    assert leave_res.json()["approval_status"] == "pending"

    # Pending leave must NOT mark attendance as on_leave
    recalc_pending = client.post(
        "/api/v1/attendance/recalculate",
        headers=headers,
        json={"target_date": "2026-12-10", "employee_id": emp_id},
    )
    assert recalc_pending.json()[0]["status"] == "absent"

    # Approve leave -> automatically recalculates Dec 10 & Dec 11 as on_leave
    approve_res = client.post(
        f"/api/v1/leaves/{leave_id}/approve",
        headers=headers,
        json={"admin_comments": "Approved by manager"},
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["approval_status"] == "approved"

    # Recalculate Dec 25 holiday
    client.post(
        "/api/v1/attendance/recalculate",
        headers=headers,
        json={"target_date": "2026-12-25", "employee_id": emp_id},
    )

    # Verify Calendar Endpoint
    cal_res = client.get(
        f"/api/v1/attendance/employees/{emp_id}/calendar?year=2026&month=12",
        headers=headers,
    )
    assert cal_res.status_code == 200
    cal_data = cal_res.json()
    assert cal_data["summary"]["leave_days"] == 2
    assert cal_data["summary"]["holiday_days"] == 1
    day_25 = next(d for d in cal_data["days"] if d["date"] == "2026-12-25")
    assert day_25["status"] == "holiday"
    assert day_25["holiday_name"] == "Winter Holiday"

    # Verify Summary & CSV Export
    summary = client.get(
        "/api/v1/attendance/summary?preset=this_month&trend_range=7d",
        headers=headers,
    )
    assert summary.status_code == 200
    assert len(summary.json()["daily_trend"]) == 7

    csv_res = client.get("/api/v1/attendance/export", headers=headers)
    assert csv_res.status_code == 200
    assert "EMP-4001" in csv_res.text
