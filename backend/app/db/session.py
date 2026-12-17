import time
from collections.abc import Generator
from typing import Any

from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings

_engine: Engine | None = None
_session_factory: sessionmaker[Session] | None = None
_init_flags: set[str] = set()


def is_init_done(flag: str) -> bool:
    return flag in _init_flags


def mark_init_done(flag: str) -> None:
    _init_flags.add(flag)


def get_engine() -> Engine:
    """Lazily initialize and return the SQLAlchemy Engine."""
    global _engine
    if _engine is None:
        settings = get_settings()
        is_sqlite = settings.DATABASE_URL.startswith("sqlite")
        engine_kwargs: dict[str, Any] = {
            "echo": settings.DB_ECHO,
            "pool_pre_ping": True,
        }
        if not is_sqlite:
            engine_kwargs["pool_size"] = settings.DB_POOL_SIZE
            engine_kwargs["max_overflow"] = settings.DB_MAX_OVERFLOW
            engine_kwargs["pool_recycle"] = 180
            if "psycopg" in settings.DATABASE_URL:
                # Disable server-side prepared statements for PgBouncer / Neon pooler stability
                engine_kwargs["connect_args"] = {
                    "prepare_threshold": None,
                    "connect_timeout": 10,
                }
        _engine = create_engine(settings.DATABASE_URL, **engine_kwargs)
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    """Return configured SQLAlchemy sessionmaker."""
    global _session_factory
    if _session_factory is None:
        _session_factory = sessionmaker(
            bind=get_engine(),
            autocommit=False,
            autoflush=False,
            expire_on_commit=False,
        )
    return _session_factory


def reset_db_state() -> None:
    """Reset cached engine/sessionmaker (useful in test isolation)."""
    global _engine, _session_factory
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _session_factory = None
    _init_flags.clear()


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a transactional SQLAlchemy session."""
    session_factory = get_session_factory()
    db = session_factory()
    try:
        yield db
    finally:
        db.close()


def check_database_health() -> dict[str, Any]:
    """Run a lightweight connectivity check against the configured database."""
    started = time.perf_counter()
    try:
        engine = get_engine()
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            dialect = conn.dialect.name
        latency_ms = round((time.perf_counter() - started) * 1000, 2)
        return {
            "status": "connected",
            "dialect": dialect,
            "latency_ms": latency_ms,
            "detail": "Database connection verified.",
        }
    except SQLAlchemyError as exc:
        latency_ms = round((time.perf_counter() - started) * 1000, 2)
        return {
            "status": "disconnected",
            "dialect": get_settings().database_scheme,
            "latency_ms": latency_ms,
            "detail": str(exc.__class__.__name__),
        }
