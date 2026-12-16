from datetime import UTC, datetime, timedelta
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from app.core.security import create_access_token
from app.db.session import get_session_factory
from app.main import create_application
from app.models.department import Department
from app.models.employee import Employee
from app.models.employee_device import (
    EmployeeDevice,
    EmployeeDeviceConnectionStatus,
    EmployeeDeviceRegistrationStatus,
)
from app.models.monitoring import EmployeeLiveStatus, LiveWorkStatus
from app.models.phase12_notifications_alerts import AlertEventCategory
from app.models.task_management import NotificationCategory, NotificationPriority
from app.models.user import User, UserRole
from app.models.work_session import SessionStatus, WorkSession
from app.services.monitoring_service import sweep_expired_heartbeats
from app.services.phase12_service import dispatch_notification


def _auth(uid: str, _email: str, role: str) -> dict[str, str]:
    tok = create_access_token(subject=uid, role=role)
    return {"Authorization": f"Bearer {tok}"}


def test_phase12_notifications_websocket_preferences_and_email(client: TestClient):
    with get_session_factory()() as db:
        dept = Department(name="Platform Eng")
        db.add(dept)
        db.flush()

        admin_u = User(
            email="p12admin@example.com",
            full_name="Phase12 Admin",
            hashed_password="x",
            role=UserRole.ADMIN,
            is_active=True,
        )
        emp_u = User(
            email="p12emp@example.com",
            full_name="Phase12 Employee",
            hashed_password="x",
            role=UserRole.EMPLOYEE,
            is_active=True,
        )
        other_u = User(
            email="p12other@example.com",
            full_name="Phase12 Other",
            hashed_password="x",
            role=UserRole.EMPLOYEE,
            is_active=True,
        )
        db.add_all([admin_u, emp_u, other_u])
        db.flush()

        emp = Employee(
            employee_code="EMP-P12-01",
            first_name="Alice",
            last_name="Worker",
            email="p12emp@example.com",
            login_email="p12emp@example.com",
            department_id=dept.id,
            designation="Engineer",
            joining_date=datetime.now(UTC).date(),
            user_id=emp_u.id,
        )
        db.add(emp)
        db.flush()

        # Dispatch offline notifications + duplicate dedup check
        n1 = dispatch_notification(
            db,
            recipient_user_id=emp_u.id,
            category=NotificationCategory.TASK_ASSIGNED,
            title="Offline Task Notice",
            message="Please review ticket WF-101.",
            employee_id=emp.id,
            dedup_key="p12:dedup:test1",
        )
        n1_dup = dispatch_notification(
            db,
            recipient_user_id=emp_u.id,
            category=NotificationCategory.TASK_ASSIGNED,
            title="Offline Task Notice",
            message="Duplicate attempt.",
            employee_id=emp.id,
            dedup_key="p12:dedup:test1",
        )
        n_mand = dispatch_notification(
            db,
            recipient_user_id=emp_u.id,
            category=NotificationCategory.SECURITY_ALERT,
            title="Mandatory Password Policy",
            message="Mandatory security alert.",
            employee_id=emp.id,
            dedup_key="p12:sec:1",
        )
        db.commit()
        assert n1 is not None
        assert n1_dup is None
        assert n_mand is not None
        admin_id, emp_uid, other_uid = str(admin_u.id), str(emp_u.id), str(other_u.id)
        n1_id, n_mand_id = str(n1.id), str(n_mand.id)

    admin_hdr = _auth(admin_id, "p12admin@example.com", "admin")
    emp_hdr = _auth(emp_uid, "p12emp@example.com", "employee")
    other_hdr = _auth(other_uid, "p12other@example.com", "employee")

    # Unread count & offline persistence visible on login
    uc = client.get("/api/v1/notifications/unread-count", headers=emp_hdr)
    assert uc.status_code == 200
    assert uc.json()["unread_count"] == 2
    assert uc.json()["critical_unread_count"] == 1

    # Other user cannot read or mark employee's notification
    assert client.get(f"/api/v1/notifications/{n1_id}", headers=other_hdr).status_code == 403
    assert client.put(f"/api/v1/notifications/{n1_id}/read", headers=other_hdr).status_code == 403

    # Employee cannot delete mandatory notification, can delete optional
    del_mand = client.delete(f"/api/v1/notifications/{n_mand_id}", headers=emp_hdr)
    assert del_mand.status_code == 403
    del_opt = client.delete(f"/api/v1/notifications/{n1_id}", headers=emp_hdr)
    assert del_opt.status_code == 200

    # Preferences: cannot mute mandatory categories
    pref_upd = client.put(
        "/api/v1/notifications/preferences",
        json={
            "email_enabled": True,
            "quiet_hours_enabled": True,
            "quiet_hours_start": "22:00",
            "quiet_hours_end": "06:00",
            "muted_categories": ["task_comment", "security_alert", "system_health"],
        },
        headers=emp_hdr,
    )
    assert pref_upd.status_code == 200
    assert "task_comment" in pref_upd.json()["muted_categories"]
    assert "security_alert" not in pref_upd.json()["muted_categories"]
    assert "system_health" not in pref_upd.json()["muted_categories"]

    # Mark all read
    read_all = client.put("/api/v1/notifications/read-all", headers=emp_hdr)
    assert read_all.status_code == 200
    assert client.get("/api/v1/notifications/unread-count", headers=emp_hdr).json()["unread_count"] == 0

    # WebSocket connection & ping/pong + live delivery check
    app = create_application()
    emp_tok = create_access_token(subject=emp_uid, role="employee")
    with TestClient(app) as ws_client:
        with ws_client.websocket_connect(f"/ws/notifications?token={emp_tok}") as ws:
            hello = ws.receive_json()
            assert hello["event"] == "connected"
            ws.send_json({"type": "ping"})
            pong = ws.receive_json()
            assert pong["event"] == "pong"

    # Email delivery: honest skipped_unconfigured when SMTP_HOST not configured
    test_unconf = client.post(
        "/api/v1/notifications/test-email",
        json={"recipient_email": "p12emp@example.com"},
        headers=admin_hdr,
    )
    assert test_unconf.status_code == 200
    assert test_unconf.json()["smtp_configured"] is False
    assert test_unconf.json()["delivery"]["status"] == "skipped_unconfigured"

    # Email delivery with mocked SMTP server
    mock_smtp = MagicMock()
    with patch("app.services.phase12_service._smtp_is_configured", return_value=True), patch(
        "app.services.phase12_service.smtplib.SMTP", return_value=mock_smtp
    ):
        mock_smtp.__enter__.return_value = mock_smtp
        test_ok = client.post(
            "/api/v1/notifications/test-email",
            json={"recipient_email": "p12emp@example.com"},
            headers=admin_hdr,
        )
        assert test_ok.status_code == 200
        assert test_ok.json()["smtp_configured"] is True
        assert test_ok.json()["delivery"]["status"] == "delivered"

    # Notification history & CSV export & analytics
    hist = client.get("/api/v1/notifications/history", headers=admin_hdr)
    assert hist.status_code == 200
    csv_res = client.get("/api/v1/notifications/history?export_csv=true", headers=admin_hdr)
    assert csv_res.status_code == 200
    assert "Notification ID,Title" in csv_res.text

    analytics = client.get("/api/v1/notifications/analytics", headers=admin_hdr)
    assert analytics.status_code == 200
    assert analytics.json()["total_notifications"] >= 1


def test_phase12_alerts_rules_agent_hooks_and_lifecycle(client: TestClient):
    now = datetime.now(UTC)
    with get_session_factory()() as db:
        dept_a = Department(name="Sales Ops")
        dept_b = Department(name="Finance")
        db.add_all([dept_a, dept_b])
        db.flush()

        admin_u = User(
            email="p12adm2@example.com",
            full_name="Org Admin",
            hashed_password="x",
            role=UserRole.ADMIN,
            is_active=True,
        )
        mgr_a_u = User(
            email="p12mgra@example.com",
            full_name="Sales Manager",
            hashed_password="x",
            role=UserRole.MANAGER,
            is_active=True,
        )
        emp_a_u = User(
            email="p12empa@example.com",
            full_name="Sales Rep",
            hashed_password="x",
            role=UserRole.EMPLOYEE,
            is_active=True,
        )
        emp_b_u = User(
            email="p12empb@example.com",
            full_name="Finance Analyst",
            hashed_password="x",
            role=UserRole.EMPLOYEE,
            is_active=True,
        )
        db.add_all([admin_u, mgr_a_u, emp_a_u, emp_b_u])
        db.flush()

        mgr_a = Employee(
            employee_code="EMP-MGR-A",
            first_name="Maya",
            last_name="Manager",
            email="p12mgra@example.com",
            login_email="p12mgra@example.com",
            department_id=dept_a.id,
            designation="Sales Lead",
            joining_date=now.date(),
            user_id=mgr_a_u.id,
        )
        db.add(mgr_a)
        db.flush()

        emp_a = Employee(
            employee_code="EMP-SLS-1",
            first_name="Sam",
            last_name="Sales",
            email="p12empa@example.com",
            login_email="p12empa@example.com",
            department_id=dept_a.id,
            designation="AE",
            joining_date=now.date(),
            reporting_manager_id=mgr_a.id,
            user_id=emp_a_u.id,
        )
        emp_b = Employee(
            employee_code="EMP-FIN-1",
            first_name="Fiona",
            last_name="Fin",
            email="p12empb@example.com",
            login_email="p12empb@example.com",
            department_id=dept_b.id,
            designation="Analyst",
            joining_date=now.date(),
            user_id=emp_b_u.id,
        )
        db.add_all([emp_a, emp_b])
        db.flush()

        # Setup revoked device for DEVICE_REG_FAILED & expired heartbeat for AGENT_OFFLINE + active session
        dev_revoked = EmployeeDevice(
            employee_id=emp_a.id,
            device_name="REVOKED-WIN-01",
            device_identifier="DEV-REV-123",
            os_name="Windows 11",
            agent_version="1.2.0",
            connection_status=EmployeeDeviceConnectionStatus.OFFLINE,
            registration_status=EmployeeDeviceRegistrationStatus.REVOKED,
        )
        dev_live_a = EmployeeDevice(
            employee_id=emp_a.id,
            device_name="SALES-WIN-01",
            device_identifier="DEV-SLS-123",
            os_name="Windows 11",
            agent_version="1.2.0",
            connection_status=EmployeeDeviceConnectionStatus.CONNECTED,
            registration_status=EmployeeDeviceRegistrationStatus.ACTIVE,
            last_seen_at=now - timedelta(minutes=10),
        )
        dev_live_b = EmployeeDevice(
            employee_id=emp_b.id,
            device_name="FIN-WIN-01",
            device_identifier="DEV-FIN-123",
            os_name="Windows 11",
            agent_version="1.2.0",
            connection_status=EmployeeDeviceConnectionStatus.CONNECTED,
            registration_status=EmployeeDeviceRegistrationStatus.ACTIVE,
            last_seen_at=now - timedelta(minutes=10),
        )
        db.add_all([dev_revoked, dev_live_a, dev_live_b])
        db.flush()

        sess_a = WorkSession(
            user_id=emp_a_u.id,
            employee_id=emp_a.id,
            employee_device_id=dev_live_a.id,
            status=SessionStatus.ACTIVE,
            started_at=now - timedelta(hours=13),
            last_activity_at=now - timedelta(minutes=10),
            idle_seconds=1800,
        )
        sess_b = WorkSession(
            user_id=emp_b_u.id,
            employee_id=emp_b.id,
            employee_device_id=dev_live_b.id,
            status=SessionStatus.ACTIVE,
            started_at=now - timedelta(hours=2),
            last_activity_at=now - timedelta(minutes=10),
            idle_seconds=2000,
        )
        db.add_all([sess_a, sess_b])
        db.flush()

        live_a = EmployeeLiveStatus(
            employee_id=emp_a.id,
            current_session_id=sess_a.id,
            current_device_id=dev_live_a.id,
            status=LiveWorkStatus.IDLE,
            idle_seconds=1800,
            last_heartbeat_at=now - timedelta(minutes=5),
        )
        live_b = EmployeeLiveStatus(
            employee_id=emp_b.id,
            current_session_id=sess_b.id,
            current_device_id=dev_live_b.id,
            status=LiveWorkStatus.IDLE,
            idle_seconds=2000,
            last_heartbeat_at=now - timedelta(minutes=5),
        )
        db.add_all([live_a, live_b])
        db.flush()

        # Sweep heartbeats -> emits AGENT_OFFLINE alerts for emp_a & emp_b
        changes = sweep_expired_heartbeats(db, now_utc=now)
        assert len(changes) == 2

        admin_id = str(admin_u.id)
        mgr_a_id = str(mgr_a_u.id)
        emp_a_uid = str(emp_a_u.id)
        emp_a_id = str(emp_a.id)
        emp_b_id = str(emp_b.id)
        sess_a_id = str(sess_a.id)
        dev_a_id = str(dev_live_a.id)
        dept_a_id = str(dept_a.id)

    admin_hdr = _auth(admin_id, "p12adm2@example.com", "admin")
    mgr_a_hdr = _auth(mgr_a_id, "p12mgra@example.com", "manager")
    emp_a_hdr = _auth(emp_a_uid, "p12empa@example.com", "employee")

    # 1. Alert Rules list, create, update, system-default delete protection
    rules_res = client.get("/api/v1/alert-rules", headers=admin_hdr)
    assert rules_res.status_code == 200
    assert len(rules_res.json()) >= 12
    sys_rule_id = rules_res.json()[0]["id"]
    assert client.delete(f"/api/v1/alert-rules/{sys_rule_id}", headers=admin_hdr).status_code == 400

    custom_rule = client.post(
        "/api/v1/alert-rules",
        json={
            "name": "Sales Long Idle Rule",
            "event_category": "long_idle",
            "trigger_condition": "Sales idle exceeds 10m",
            "threshold_value": 10,
            "threshold_unit": "minutes",
            "severity": "critical",
            "department_id": dept_a_id,
            "cooldown_minutes": 30,
            "is_enabled": True,
        },
        headers=admin_hdr,
    )
    assert custom_rule.status_code == 201
    custom_rule_id = custom_rule.json()["id"]
    assert client.put(
        f"/api/v1/alert-rules/{custom_rule_id}",
        json={"is_enabled": False},
        headers=admin_hdr,
    ).status_code == 200
    assert client.delete(f"/api/v1/alert-rules/{custom_rule_id}", headers=admin_hdr).status_code == 200

    # 2. Revoked device attempt triggers DEVICE_REG_FAILED alert
    rev_attempt = client.post(
        "/api/v1/agent/register-device",
        json={
            "device_name": "REVOKED-WIN-01",
            "device_identifier": "DEV-REV-123",
            "os_name": "Windows 11",
            "agent_version": "1.2.0",
        },
        headers=emp_a_hdr,
    )
    assert rev_attempt.status_code == 403

    # 3. Scan operational alerts picks up MISSED_LOGOUT (13h session)
    scan_res = client.post("/api/v1/alerts/scan", headers=admin_hdr)
    assert scan_res.status_code == 200
    assert scan_res.json()["created_alerts"] >= 1

    # Also test LONG_IDLE (live status IDLE >= threshold) & EXCESSIVE_BREAK (declared breaks) separately
    with get_session_factory()() as db:
        import uuid as _uuid

        live_b_row = db.query(EmployeeLiveStatus).filter(EmployeeLiveStatus.employee_id == _uuid.UUID(emp_b_id)).first()
        assert live_b_row is not None
        live_b_row.status = LiveWorkStatus.IDLE
        live_b_row.idle_seconds = 2400
        from app.models.agent_tracking import BreakType, WorkBreak

        db.add(
            WorkBreak(
                employee_id=_uuid.UUID(emp_a_id),
                work_session_id=_uuid.UUID(sess_a_id),
                employee_device_id=_uuid.UUID(dev_a_id),
                break_type=BreakType.LUNCH,
                reason="Extended lunch break",
                started_at=now - timedelta(minutes=80),
                ended_at=now - timedelta(minutes=5),
                duration_seconds=4500,
            )
        )
        db.commit()

    scan_res2 = client.post("/api/v1/alerts/scan", headers=admin_hdr)
    assert scan_res2.status_code == 200
    assert scan_res2.json()["created_alerts"] >= 2

    # 4. Manager scoping: Sales Manager sees Sales Ops alerts only, NOT Finance alerts
    mgr_alerts = client.get("/api/v1/alerts", headers=mgr_a_hdr)
    assert mgr_alerts.status_code == 200
    mgr_emp_ids = {a["employee_id"] for a in mgr_alerts.json()["items"]}
    assert emp_a_id in mgr_emp_ids
    assert len(mgr_alerts.json()["items"]) >= 1
    assert all(a["department_id"] == dept_a_id for a in mgr_alerts.json()["items"])

    # Employee is blocked from /alerts management but can view /alerts/my
    assert client.get("/api/v1/alerts", headers=emp_a_hdr).status_code == 403
    my_alerts = client.get("/api/v1/alerts/my", headers=emp_a_hdr)
    assert my_alerts.status_code == 200
    assert all(a["employee_id"] == emp_a_id for a in my_alerts.json()["items"])

    # 5. Alert Lifecycle: Acknowledge -> Assign -> Comment -> Resolve -> Dismiss another
    target_alert_id = mgr_alerts.json()["items"][0]["id"]
    ack = client.put(
        f"/api/v1/alerts/{target_alert_id}/acknowledge",
        json={"notes": "Investigating agent disconnect."},
        headers=mgr_a_hdr,
    )
    assert ack.status_code == 200
    assert ack.json()["status"] == "acknowledged"

    assign = client.put(
        f"/api/v1/alerts/{target_alert_id}/assign",
        json={"assigned_to_user_id": mgr_a_id, "notes": "Assigned to Sales Lead"},
        headers=admin_hdr,
    )
    assert assign.status_code == 200
    assert assign.json()["assigned_to_user_id"] == mgr_a_id

    cmt = client.post(
        f"/api/v1/alerts/{target_alert_id}/comments",
        json={"comment": "Employee confirmed ISP outage."},
        headers=mgr_a_hdr,
    )
    assert cmt.status_code == 200
    assert len(cmt.json()["comments"]) >= 3

    res = client.put(
        f"/api/v1/alerts/{target_alert_id}/resolve",
        json={"notes": "Connection restored."},
        headers=mgr_a_hdr,
    )
    assert res.status_code == 200
    assert res.json()["status"] == "resolved"

    # Second alert dismiss test
    if len(mgr_alerts.json()["items"]) > 1:
        second_id = mgr_alerts.json()["items"][1]["id"]
        dis = client.put(
            f"/api/v1/alerts/{second_id}/dismiss",
            json={"reason": "Approved remote maintenance window."},
            headers=admin_hdr,
        )
        assert dis.status_code == 200
        assert dis.json()["status"] == "dismissed"

    hist = client.get("/api/v1/alerts/history", headers=admin_hdr)
    assert hist.status_code == 200
    assert len(hist.json()["items"]) >= 1
