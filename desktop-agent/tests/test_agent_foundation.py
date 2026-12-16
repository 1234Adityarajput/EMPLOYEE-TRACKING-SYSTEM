from pathlib import Path

import httpx

from workforce360_agent.api.client import BackendClient
from workforce360_agent.core.config import AgentConfig, get_device_identity, load_agent_config
from workforce360_agent.storage.local_store import LocalStore


def test_local_store_initializes_tables(tmp_path: Path) -> None:
    db_path = tmp_path / "agent.db"
    store = LocalStore(db_path)
    store.initialize()
    stats = store.get_stats()
    assert stats.initialized is True
    assert stats.pending_events_count == 0


def test_load_agent_config_defaults(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "WORKFORCE360_API_URL=http://127.0.0.1:8000\nWORKFORCE360_REQUEST_TIMEOUT=7.5\n",
        encoding="utf-8",
    )
    config = load_agent_config(env_path=env_file)
    assert config.api_base == "http://127.0.0.1:8000/api/v1"
    identity = get_device_identity()
    assert identity.hostname


def test_backend_client_health_probe_success(tmp_path: Path) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/api/v1/health"
        return httpx.Response(
            200,
            json={
                "status": "healthy",
                "environment": "test",
                "database": {"status": "connected", "dialect": "postgresql"},
            },
        )

    config = AgentConfig(
        api_url="http://127.0.0.1:8000",
        api_v1_prefix="/api/v1",
        environment="test",
        request_timeout=3.0,
        verify_tls=True,
        local_db_path=tmp_path / "agent.db",
    )
    client = BackendClient(config, transport=httpx.MockTransport(handler))
    result = client.check_health()
    assert result.ok is True
    assert result.service_status == "healthy"
    assert result.database_status == "connected"
