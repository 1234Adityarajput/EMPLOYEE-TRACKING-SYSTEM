from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient


def _seed_usage_org(client: TestClient) -> tuple[dict[str, str], dict[str, str], str, str]:
    boot = client.post(
        "/api/v1/auth/bootstrap-admin",
        json={
            "email": "admin7@example.com",
            "full_name": "Phase 7 Admin",
            "password": "AdminPassword!123",
        },
    )
    assert boot.status_code == 201
    admin_hdr = {"Authorization": f"Bearer {boot.json()['access_token']}"}

    dept = client.post(
        "/api/v1/departments",
        headers=admin_hdr,
        json={"name": "Platform Engineering"},
    ).json()

    client.post(
        "/api/v1/auth/register",
        json={
            "email": "dev7@example.com",
            "full_name": "Rohan Nair",
            "password": "WorkerPassword!123",
        },
    )
    emp = client.post(
        "/api/v1/employees",
        headers=admin_hdr,
        json={
            "employee_code": "EMP-8001",
            "first_name": "Rohan",
            "last_name": "Nair",
            "email": "dev7@example.com",
            "login_email": "dev7@example.com",
            "department_id": dept["id"],
            "designation": "Staff Engineer",
            "joining_date": "2026-01-05",
        },
    ).json()

    login = client.post(
        "/api/v1/auth/login",
        json={"email": "dev7@example.com", "password": "WorkerPassword!123"},
    )
    emp_hdr = {"Authorization": f"Bearer {login.json()['access_token']}"}

    reg_dev = client.post(
        "/api/v1/agent/register-device",
        headers=emp_hdr,
        json={
            "device_identifier": "WIN-ROHAN-07",
            "device_name": "ROHAN-WS",
            "os_name": "Windows",
            "agent_version": "0.1.0",
        },
    )
    assert reg_dev.status_code == 200
    return admin_hdr, emp_hdr, emp["id"], dept["id"]


def test_app_and_website_usage_analytics_classifications_and_csv(client: TestClient) -> None:
    admin_hdr, emp_hdr, emp_id, dept_id = _seed_usage_org(client)

    # 1. Website usage rejected outside an active session
    now = datetime.now(UTC)
    early_web = client.post(
        "/api/v1/agent/website-usage",
        headers=emp_hdr,
        json={
            "device_identifier": "WIN-ROHAN-07",
            "items": [
                {
                    "domain": "https://github.com/org/repo?token=secret",
                    "browser_name": "Google Chrome",
                    "browser_executable": "chrome.exe",
                    "started_at": (now - timedelta(minutes=5)).isoformat(),
                    "ended_at": now.isoformat(),
                    "duration_seconds": 300,
                    "client_event_id": "web-early-1",
                }
            ],
        },
    )
    assert early_web.status_code == 409

    # 2. Configure org & department application + website classifications
    app_cls = client.post(
        "/api/v1/applications/classifications",
        headers=admin_hdr,
        json={
            "application_name": "Custom Media Player",
            "executable_name": "media.exe",
            "department_id": dept_id,
            "category_label": "Media",
            "productivity": "unproductive",
            "description": "Classified non-work for Engineering",
            "reason": "Policy test",
        },
    )
    assert app_cls.status_code == 201
    cls_id = app_cls.json()["id"]

    web_cls = client.post(
        "/api/v1/websites/classifications",
        headers=admin_hdr,
        json={
            "domain": "https://github.com/secret-path?foo=bar",
            "category_label": "Engineering",
            "productivity": "productive",
            "description": "Source control",
        },
    )
    assert web_cls.status_code == 201
    assert web_cls.json()["domain"] == "github.com"

    # Verify policy endpoint exposes configured DB classifications
    pol = client.get("/api/v1/agent/policy", headers=emp_hdr).json()
    assert pol["app_classifications"]["media.exe"] == "unproductive"
    assert pol["website_classifications"]["github.com"] == "productive"

    # 3. Start session & ingest overlapping app usage + idle-excluded record + website usage
    sess = client.post(
        "/api/v1/sessions/start",
        headers=emp_hdr,
        json={"device_identifier": "WIN-ROHAN-07", "application_name": "Visual Studio Code"},
    )
    assert sess.status_code == 201
    sid = sess.json()["id"]

    t0 = now - timedelta(seconds=1200)
    app_ingest = client.post(
        "/api/v1/agent/application-usage",
        headers=emp_hdr,
        json={
            "device_identifier": "WIN-ROHAN-07",
            "session_id": sid,
            "items": [
                {
                    "application_name": "Visual Studio Code",
                    "executable_name": "code.exe",
                    "process_id": 4412,
                    "is_idle_excluded": False,
                    "started_at": t0.isoformat(),
                    "ended_at": (t0 + timedelta(seconds=600)).isoformat(),
                    "duration_seconds": 600,
                    "client_event_id": "p7-app-1",
                },
                # Overlapping 300s segment should be deduplicated (net 900s productive, not 1200s!)
                {
                    "application_name": "Visual Studio Code",
                    "executable_name": "code.exe",
                    "process_id": 4412,
                    "is_idle_excluded": False,
                    "started_at": (t0 + timedelta(seconds=300)).isoformat(),
                    "ended_at": (t0 + timedelta(seconds=900)).isoformat(),
                    "duration_seconds": 600,
                    "client_event_id": "p7-app-2",
                },
                # Unproductive app 100s
                {
                    "application_name": "Custom Media Player",
                    "executable_name": "media.exe",
                    "process_id": 8820,
                    "is_idle_excluded": False,
                    "started_at": (t0 + timedelta(seconds=900)).isoformat(),
                    "ended_at": (t0 + timedelta(seconds=1000)).isoformat(),
                    "duration_seconds": 100,
                    "client_event_id": "p7-app-3",
                },
                # Idle excluded entry (must never count toward productive or total)
                {
                    "application_name": "Visual Studio Code",
                    "executable_name": "code.exe",
                    "is_idle_excluded": True,
                    "started_at": (t0 + timedelta(seconds=1000)).isoformat(),
                    "ended_at": (t0 + timedelta(seconds=1200)).isoformat(),
                    "duration_seconds": 200,
                    "client_event_id": "p7-app-idle",
                },
            ],
        },
    )
    assert app_ingest.status_code == 200
    assert app_ingest.json()["saved_count"] == 4
    assert app_ingest.json()["classifications"]["media.exe"] == "unproductive"

    # Website usage ingestion strips path/query and deduplicates client_event_id
    web_req = {
        "device_identifier": "WIN-ROHAN-07",
        "session_id": sid,
        "items": [
            {
                "domain": "https://www.github.com/myorg/repo?tab=pulls",
                "browser_name": "Google Chrome",
                "browser_executable": "chrome.exe",
                "started_at": t0.isoformat(),
                "ended_at": (t0 + timedelta(seconds=300)).isoformat(),
                "duration_seconds": 300,
                "client_event_id": "p7-web-1",
            }
        ],
    }
    w1 = client.post("/api/v1/agent/website-usage", headers=emp_hdr, json=web_req)
    assert w1.status_code == 200
    assert w1.json()["saved_count"] == 1
    assert w1.json()["classifications"]["github.com"] == "productive"

    w2 = client.post("/api/v1/agent/website-usage", headers=emp_hdr, json=web_req)
    assert w2.status_code == 200
    assert w2.json()["saved_count"] == 0
    assert w2.json()["deduplicated_count"] == 1

    # 4. Verify analytics & deduplicated productivity calculation: 900 / (900 + 100) = 90.0%
    app_sum = client.get("/api/v1/applications/summary?date_range=today", headers=admin_hdr)
    assert app_sum.status_code == 200
    s_json = app_sum.json()
    assert s_json["total_applications_detected"] == 2
    assert s_json["productive_seconds"] == 900
    assert s_json["unproductive_seconds"] == 100
    assert s_json["total_usage_seconds"] == 1000
    assert s_json["productivity_percentage"] == 90.0

    # List, detail, timeline, employee, department analytics, CSV export
    apps_list = client.get("/api/v1/applications?date_range=today", headers=admin_hdr).json()
    assert apps_list["total"] == 2
    first_app_id = apps_list["items"][0]["application_id"]
    detail = client.get(f"/api/v1/applications/{first_app_id}?date_range=today", headers=admin_hdr)
    assert detail.status_code == 200
    assert detail.json()["employee_count"] == 1

    tl = client.get("/api/v1/applications/usage?date_range=today", headers=admin_hdr).json()
    assert tl["total"] == 3  # idle-excluded record omitted

    emp_usage = client.get(f"/api/v1/applications/employee/{emp_id}?date_range=today", headers=admin_hdr)
    assert emp_usage.status_code == 200
    assert emp_usage.json()["productive_seconds"] == 900

    dept_usage = client.get("/api/v1/applications/departments/analytics?date_range=today", headers=admin_hdr)
    assert dept_usage.status_code == 200
    assert dept_usage.json()["items"][0]["productive_seconds"] == 900

    app_csv = client.get("/api/v1/applications/export?date_range=today", headers=admin_hdr)
    assert app_csv.status_code == 200
    assert "text/csv" in app_csv.headers["content-type"]
    assert "code.exe" in app_csv.text

    # Reclassify media.exe -> neutral and check audit history + retroactive log update
    upd = client.put(
        f"/api/v1/applications/classifications/{cls_id}",
        headers=admin_hdr,
        json={"productivity": "neutral", "reason": "Approved team audio tool"},
    )
    assert upd.status_code == 200
    hist = client.get("/api/v1/applications/classifications/history", headers=admin_hdr).json()
    assert len(hist) >= 2
    assert hist[0]["new_category"] == "neutral"

    sum_after = client.get("/api/v1/applications/summary?date_range=today", headers=admin_hdr).json()
    assert sum_after["neutral_seconds"] == 100
    assert sum_after["unproductive_seconds"] == 0

    # Websites endpoints & CSV
    web_sum = client.get("/api/v1/websites/summary?date_range=today", headers=admin_hdr).json()
    assert web_sum["most_visited_domain"] == "github.com"
    assert web_sum["productive_seconds"] == 300

    emp_web = client.get(f"/api/v1/websites/employee/{emp_id}?date_range=today", headers=admin_hdr).json()
    assert emp_web["timeline"][0]["domain"] == "github.com"

    web_csv = client.get("/api/v1/websites/export?date_range=today", headers=admin_hdr)
    assert web_csv.status_code == 200
    assert "github.com" in web_csv.text
