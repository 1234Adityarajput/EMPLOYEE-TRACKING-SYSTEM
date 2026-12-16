import uuid
from datetime import UTC, date, datetime, timedelta

from fastapi.testclient import TestClient

from app.db.session import get_session_factory
from app.models.task_management import AppNotification
from app.models.user import User, UserRole
from app.models.work_session import SessionStatus, WorkSession
from app.services.attendance_calculator import recalculate_attendance_for_employee_date


def _setup_phase11_team(client: TestClient):
    boot = client.post(
        "/api/v1/auth/bootstrap-admin",
        json={
            "email": "admin11@example.com",
            "full_name": "Admin Eleven",
            "password": "AdminPassword!123",
        },
    )
    assert boot.status_code == 201
    admin_hdr = {"Authorization": f"Bearer {boot.json()['access_token']}"}

    dept_eng = client.post(
        "/api/v1/departments", headers=admin_hdr, json={"name": "Engineering"}
    ).json()
    dept_hr = client.post(
        "/api/v1/departments", headers=admin_hdr, json={"name": "Human Resources"}
    ).json()

    # Manager for Engineering
    client.post(
        "/api/v1/auth/register",
        json={
            "email": "mgr11@example.com",
            "full_name": "Eng Manager",
            "password": "ManagerPassword!123",
            "department": "Engineering",
        },
    )
    with get_session_factory()() as db:
        mgr = db.query(User).filter(User.email == "mgr11@example.com").first()
        assert mgr is not None
        mgr.role = UserRole.MANAGER
        db.commit()
    mgr_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "mgr11@example.com", "password": "ManagerPassword!123"},
    ).json()["access_token"]
    mgr_hdr = {"Authorization": f"Bearer {mgr_tok}"}

    # Employee 1 (Engineering)
    client.post(
        "/api/v1/auth/register",
        json={
            "email": "emp11a@example.com",
            "full_name": "Neha Kapoor",
            "password": "EmpPassword!123",
        },
    )
    emp1 = client.post(
        "/api/v1/employees",
        headers=admin_hdr,
        json={
            "employee_code": "EMP-1101",
            "first_name": "Neha",
            "last_name": "Kapoor",
            "email": "emp11a@example.com",
            "login_email": "emp11a@example.com",
            "department_id": dept_eng["id"],
            "designation": "Software Engineer",
            "joining_date": "2026-01-05",
        },
    ).json()
    emp1_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "emp11a@example.com", "password": "EmpPassword!123"},
    ).json()["access_token"]
    emp1_hdr = {"Authorization": f"Bearer {emp1_tok}"}

    # Employee 2 (HR)
    client.post(
        "/api/v1/auth/register",
        json={
            "email": "emp11b@example.com",
            "full_name": "Kabir Joshi",
            "password": "EmpPassword!123",
        },
    )
    emp2 = client.post(
        "/api/v1/employees",
        headers=admin_hdr,
        json={
            "employee_code": "EMP-1102",
            "first_name": "Kabir",
            "last_name": "Joshi",
            "email": "emp11b@example.com",
            "login_email": "emp11b@example.com",
            "department_id": dept_hr["id"],
            "designation": "HR Specialist",
            "joining_date": "2026-01-06",
        },
    ).json()
    emp2_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "emp11b@example.com", "password": "EmpPassword!123"},
    ).json()["access_token"]
    emp2_hdr = {"Authorization": f"Bearer {emp2_tok}"}

    return admin_hdr, mgr_hdr, emp1_hdr, emp2_hdr, dept_eng, dept_hr, emp1, emp2


def test_phase11_shifts_policies_weekly_offs_and_attendance_detail(
    client: TestClient,
) -> None:
    admin_hdr, mgr_hdr, emp1_hdr, emp2_hdr, dept_eng, _, emp1, emp2 = _setup_phase11_team(
        client
    )

    # 1. Create Flexible Shift + Unused Shift, test PUT and DELETE rules
    flex_shift = client.post(
        "/api/v1/shifts",
        headers=admin_hdr,
        json={
            "name": "Flexible Product Shift",
            "shift_code": "FLEX-01",
            "shift_type": "flexible",
            "start_time": "08:00:00",
            "end_time": "20:00:00",
            "is_flexible": True,
            "break_duration_minutes": 45,
            "grace_period_minutes": 15,
            "weekly_off_days": ["sat", "sun"],
            "department_id": dept_eng["id"],
            "timezone": "UTC",
        },
    )
    assert flex_shift.status_code == 201, flex_shift.text
    flex_id = flex_shift.json()["id"]
    assert flex_shift.json()["is_flexible"] is True

    unused_shift = client.post(
        "/api/v1/shifts",
        headers=admin_hdr,
        json={
            "name": "Temporary Shift",
            "shift_code": "TMP-01",
            "shift_type": "morning",
            "start_time": "07:00:00",
            "end_time": "15:00:00",
        },
    ).json()

    # Assign flexible shift via POST /shifts/assign
    assign_res = client.post(
        "/api/v1/shifts/assign",
        headers=admin_hdr,
        json={
            "shift_id": flex_id,
            "employee_ids": [emp1["id"]],
            "effective_from": "2026-12-01",
            "notes": "Q4 flexible pilot",
        },
    )
    assert assign_res.status_code == 200
    assert assign_res.json()[0]["shift_code"] == "FLEX-01"

    # Cannot delete assigned shift, CAN delete unused shift
    assert (
        client.delete(f"/api/v1/shifts/{flex_id}", headers=admin_hdr).status_code
        == 409
    )
    assert (
        client.delete(
            f"/api/v1/shifts/{unused_shift['id']}", headers=admin_hdr
        ).status_code
        == 200
    )

    # Employee sees own shift via /shifts/my
    my_shifts = client.get("/api/v1/shifts/my", headers=emp1_hdr)
    assert my_shifts.status_code == 200
    assert len(my_shifts.json()) == 1

    # 2. Create Attendance Policy & Weekly Off Config
    pol = client.post(
        "/api/v1/attendance/policies",
        headers=admin_hdr,
        json={
            "name": "Engineering Rules",
            "department_id": dept_eng["id"],
            "standard_daily_hours": 8.0,
            "login_grace_minutes": 10,
            "half_day_threshold_hours": 4.0,
            "missing_logout_handling": "pending_verification",
            "weekly_off_days": ["sat", "sun"],
        },
    )
    assert pol.status_code == 201

    wo = client.post(
        "/api/v1/attendance/weekly-offs",
        headers=admin_hdr,
        json={
            "name": "Standard Weekend",
            "department_id": dept_eng["id"],
            "weekly_off_days": ["sat", "sun"],
            "effective_from": "2026-01-01",
        },
    )
    assert wo.status_code == 201

    # 3. Flexible shift login at 11:00 -> NOT marked late, works 8h -> PRESENT
    #    Missing logout on next day -> PENDING_VERIFICATION
    #    Saturday Dec 12 -> WEEKLY_OFF
    with get_session_factory()() as db:
        from app.models.employee import Employee

        emp_row = db.query(Employee).filter(Employee.id == uuid.UUID(emp1["id"])).first()
        assert emp_row is not None

        ws_flex = WorkSession(
            employee_id=emp_row.id,
            status=SessionStatus.ENDED,
            started_at=datetime(2026, 12, 10, 11, 0, tzinfo=UTC),
            ended_at=datetime(2026, 12, 10, 19, 30, tzinfo=UTC),
            active_seconds=480 * 60,
            idle_seconds=15 * 60,
            break_seconds=30 * 60,
        )
        ws_missing_out = WorkSession(
            employee_id=emp_row.id,
            status=SessionStatus.ACTIVE,
            started_at=datetime(2026, 12, 11, 9, 0, tzinfo=UTC),
            ended_at=None,
            active_seconds=300 * 60,
        )
        db.add_all([ws_flex, ws_missing_out])
        db.flush()

        att_flex = recalculate_attendance_for_employee_date(
            db, emp_row, date(2026, 12, 10), now_utc=datetime(2026, 12, 11, 1, 0, tzinfo=UTC)
        )
        assert att_flex is not None
        assert att_flex.status.value == "present"
        assert att_flex.late_duration_minutes == 0

        att_missing = recalculate_attendance_for_employee_date(
            db, emp_row, date(2026, 12, 11), now_utc=datetime(2026, 12, 12, 2, 0, tzinfo=UTC)
        )
        assert att_missing is not None
        assert att_missing.status.value == "pending_verification"
        assert att_missing.is_verified is False

        att_woff = recalculate_attendance_for_employee_date(
            db, emp_row, date(2026, 12, 12), now_utc=datetime(2026, 12, 13, 2, 0, tzinfo=UTC)
        )
        assert att_woff is not None
        assert att_woff.status.value == "weekly_off"
        db.commit()

    # 4. Attendance Detail View + Chronological Timeline
    detail_res = client.get(
        f"/api/v1/attendance/{emp1['id']}/detail?target_date=2026-12-10",
        headers=emp1_hdr,
    )
    assert detail_res.status_code == 200
    detail = detail_res.json()
    sources = {t["source"] for t in detail["timeline"]}
    assert "actual_timestamp" in sources
    assert "system_calculated" in sources

    # Cross-employee access denied for employee role
    assert (
        client.get(
            f"/api/v1/attendance/{emp2['id']}/detail?target_date=2026-12-10",
            headers=emp1_hdr,
        ).status_code
        == 403
    )

    # Attendance analytics endpoint
    ana_res = client.get("/api/v1/attendance/analytics?date_range=30d", headers=admin_hdr)
    assert ana_res.status_code == 200


def test_phase11_leave_workflow_balances_attachments_and_regularization(
    client: TestClient,
) -> None:
    admin_hdr, mgr_hdr, emp1_hdr, emp2_hdr, _, _, emp1, emp2 = _setup_phase11_team(
        client
    )

    # 1. Verify default 7 leave types & create custom leave type
    lt_res = client.get("/api/v1/leave/types", headers=emp1_hdr)
    assert lt_res.status_code == 200
    types = lt_res.json()
    assert len(types) >= 7
    casual = next(t for t in types if t["code"] == "CASUAL")

    # 2. Employee checks own balances
    bal_res = client.get(
        f"/api/v1/leave/balances/{emp1['id']}?year=2026", headers=emp1_hdr
    )
    assert bal_res.status_code == 200
    casual_bal = next(b for b in bal_res.json() if b["leave_type_code"] == "CASUAL")
    assert casual_bal["allocated_days"] == 12.0
    assert casual_bal["remaining_days"] == 12.0

    # Cross-employee balance blocked
    assert (
        client.get(
            f"/api/v1/leave/balances/{emp2['id']}?year=2026", headers=emp1_hdr
        ).status_code
        == 403
    )

    # 3. Employee applies for half-day leave + uploads document
    apply_res = client.post(
        "/api/v1/leave/applications",
        headers=emp1_hdr,
        json={
            "leave_type_id": casual["id"],
            "start_date": "2026-12-21",
            "end_date": "2026-12-21",
            "is_half_day": True,
            "half_day_session": "first_half",
            "reason": "Morning personal appointment",
        },
    )
    assert apply_res.status_code == 201, apply_res.text
    leave_id = apply_res.json()["id"]
    assert apply_res.json()["number_of_days"] == 0.5

    # Upload document
    up_res = client.post(
        f"/api/v1/leave/applications/{leave_id}/attachment",
        headers=emp1_hdr,
        files={"file": ("note.txt", b"Supporting document", "text/plain")},
    )
    assert up_res.status_code == 200
    assert up_res.json()["attachment_name"] == "note.txt"

    # Other employee cannot download attachment
    assert (
        client.get(
            f"/api/v1/leave/applications/{leave_id}/attachment", headers=emp2_hdr
        ).status_code
        == 403
    )

    # Overlapping leave rejected with 409
    overlap_res = client.post(
        "/api/v1/leave/applications",
        headers=emp1_hdr,
        json={
            "leave_type_id": casual["id"],
            "start_date": "2026-12-21",
            "end_date": "2026-12-22",
            "reason": "Overlapping trip",
        },
    )
    assert overlap_res.status_code == 409

    # Balance reflects 0.5 pending
    bal_after_apply = client.get(
        f"/api/v1/leave/balances/{emp1['id']}?year=2026", headers=emp1_hdr
    ).json()
    casual_bal_2 = next(b for b in bal_after_apply if b["leave_type_code"] == "CASUAL")
    assert casual_bal_2["pending_days"] == 0.5
    assert casual_bal_2["remaining_days"] == 11.5

    # Manager requests info, then approves -> balance moves to used_days
    info_res = client.put(
        f"/api/v1/leave/applications/{leave_id}/request-info",
        headers=mgr_hdr,
        json={"message": "Confirm morning coverage"},
    )
    assert info_res.status_code == 200
    assert info_res.json()["approval_status"] == "info_requested"

    app_res = client.put(
        f"/api/v1/leave/applications/{leave_id}/approve",
        headers=mgr_hdr,
        json={"admin_comments": "Approved by manager"},
    )
    assert app_res.status_code == 200
    assert app_res.json()["approval_status"] == "approved"
    assert len(app_res.json()["approvals"]) == 3  # submitted, info_requested, approved

    bal_after_app = client.get(
        f"/api/v1/leave/balances/{emp1['id']}?year=2026", headers=emp1_hdr
    ).json()
    casual_bal_3 = next(b for b in bal_after_app if b["leave_type_code"] == "CASUAL")
    assert casual_bal_3["used_days"] == 0.5
    assert casual_bal_3["pending_days"] == 0.0

    # Apply second leave and cancel it; apply third leave and test mandatory rejection reason
    lv2 = client.post(
        "/api/v1/leave/applications",
        headers=emp1_hdr,
        json={
            "leave_type_id": casual["id"],
            "start_date": "2026-12-28",
            "end_date": "2026-12-28",
            "reason": "Cancel test",
        },
    ).json()
    can_res = client.put(
        f"/api/v1/leave/applications/{lv2['id']}/cancel", headers=emp1_hdr
    )
    assert can_res.status_code == 200
    assert can_res.json()["approval_status"] == "cancelled"

    lv3 = client.post(
        "/api/v1/leave/applications",
        headers=emp1_hdr,
        json={
            "leave_type_id": casual["id"],
            "start_date": "2026-12-29",
            "end_date": "2026-12-29",
            "reason": "Reject test",
        },
    ).json()
    # Reject without valid comments fails validation (422)
    assert (
        client.put(
            f"/api/v1/leave/applications/{lv3['id']}/reject",
            headers=mgr_hdr,
            json={"admin_comments": ""},
        ).status_code
        == 422
    )
    rej_res = client.put(
        f"/api/v1/leave/applications/{lv3['id']}/reject",
        headers=mgr_hdr,
        json={"admin_comments": "Critical sprint release day"},
    )
    assert rej_res.status_code == 200
    assert rej_res.json()["approval_status"] == "rejected"

    # 4. Attendance Regularization Workflow (preserves original snapshot & creates audit log)
    corr_res = client.post(
        "/api/v1/attendance/corrections",
        headers=emp1_hdr,
        json={
            "attendance_date": "2026-12-14",
            "request_type": "missing_logout",
            "requested_check_in_at": "2026-12-14T09:00:00Z",
            "requested_check_out_at": "2026-12-14T18:00:00Z",
            "requested_break_minutes": 45,
            "requested_status": "present",
            "reason": "Desktop agent restarted before shift end",
        },
    )
    assert corr_res.status_code == 201
    corr_id = corr_res.json()["id"]

    # Employee cannot approve own correction
    assert (
        client.put(
            f"/api/v1/attendance/corrections/{corr_id}/approve",
            headers=emp1_hdr,
            json={"review_comments": "Self-approve"},
        ).status_code
        == 403
    )

    corr_app = client.put(
        f"/api/v1/attendance/corrections/{corr_id}/approve",
        headers=mgr_hdr,
        json={"review_comments": "Verified with team lead"},
    )
    assert corr_app.status_code == 200
    c_data = corr_app.json()
    assert c_data["status"] == "approved"
    assert c_data["corrected_snapshot_json"]["status"] == "present"
    assert c_data["corrected_snapshot_json"]["total_working_minutes"] == 495

    # Recalculating must NOT overwrite regularized record
    recalc_res = client.post(
        "/api/v1/attendance/recalculate",
        headers=admin_hdr,
        json={"target_date": "2026-12-14", "employee_id": emp1["id"]},
    )
    assert recalc_res.status_code == 200
    assert recalc_res.json()[0]["is_regularized"] is True
    assert recalc_res.json()[0]["status"] == "present"

    # Audit logs & Notifications check
    audits = client.get("/api/v1/attendance/audit-logs", headers=admin_hdr)
    assert audits.status_code == 200
    assert any(a["action"] == "correction_approved" for a in audits.json())

    with get_session_factory()() as db:
        notifs = db.query(AppNotification).all()
        cats = {n.category.value for n in notifs}
        assert "leave_submitted" in cats
        assert "leave_approved" in cats
        assert "leave_rejected" in cats
        assert "correction_approved" in cats
