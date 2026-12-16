import os
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Configure isolated test environment variables before importing app settings.
os.environ["ENVIRONMENT"] = "test"
os.environ["SECRET_KEY"] = "test-only-ephemeral-signing-key-32-chars-minimum"
os.environ["DATABASE_URL"] = "sqlite+pysqlite:///./test_workforce360.db"

from app.core.config import get_settings
from app.db.session import get_engine, reset_db_state
from app.main import create_application
from app.models import Base


@pytest.fixture()
def client(tmp_path: Path) -> Generator[TestClient, None, None]:
    db_file = tmp_path / "test_workforce360.db"
    os.environ["DATABASE_URL"] = f"sqlite+pysqlite:///{db_file}"
    get_settings.cache_clear()
    reset_db_state()

    engine = get_engine()
    Base.metadata.create_all(bind=engine)

    app = create_application()
    with TestClient(app) as test_client:
        yield test_client

    Base.metadata.drop_all(bind=engine)
    reset_db_state()
    get_settings.cache_clear()
