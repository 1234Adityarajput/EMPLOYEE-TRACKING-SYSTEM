from fastapi.testclient import TestClient


def test_health_endpoint_reports_connected(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "healthy"
    assert payload["database"]["status"] == "connected"
    assert payload["database"]["dialect"] == "sqlite"
    assert "X-Request-ID" in response.headers


def test_liveness_and_readiness_endpoints(client: TestClient) -> None:
    live = client.get("/api/v1/health/live")
    assert live.status_code == 200
    assert live.json()["status"] == "alive"

    ready = client.get("/api/v1/health/ready")
    assert ready.status_code == 200
    assert ready.json()["database"]["status"] == "connected"


def test_system_foundation_endpoint(client: TestClient) -> None:
    response = client.get("/api/v1/system/foundation")
    assert response.status_code == 200
    data = response.json()
    assert data["auth_scheme"] == "Bearer JWT (HS256)"
    assert data["password_hashing"] == "Argon2id"
    assert len(data["modules"]) >= 5
