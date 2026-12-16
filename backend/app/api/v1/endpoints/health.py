from datetime import UTC, datetime

from fastapi import APIRouter

from app.core.config import get_settings
from app.core.exceptions import DatabaseUnavailableError
from app.db.session import check_database_health
from app.schemas.health import DatabaseHealth, HealthResponse, LivenessResponse

router = APIRouter(prefix="/health", tags=["Health"])


@router.get(
    "",
    response_model=HealthResponse,
    summary="System & Database Health Check",
)
def health_check() -> HealthResponse:
    """Return service metadata and live PostgreSQL connectivity status."""
    settings = get_settings()
    db_info = check_database_health()
    overall = "healthy" if db_info["status"] == "connected" else "degraded"
    return HealthResponse(
        service=settings.APP_NAME,
        version=settings.APP_VERSION,
        environment=settings.ENVIRONMENT,
        status=overall,
        timestamp=datetime.now(UTC),
        database=DatabaseHealth(**db_info),
    )


@router.get(
    "/live",
    response_model=LivenessResponse,
    summary="Liveness Probe",
)
def liveness_check() -> LivenessResponse:
    """Verify the FastAPI process is responsive."""
    settings = get_settings()
    return LivenessResponse(
        status="alive",
        service=settings.APP_NAME,
        timestamp=datetime.now(UTC),
    )


@router.get(
    "/ready",
    response_model=HealthResponse,
    summary="Readiness Probe",
)
def readiness_check() -> HealthResponse:
    """Strictly verify PostgreSQL readiness; returns 503 if unavailable."""
    response = health_check()
    if response.database.status != "connected":
        raise DatabaseUnavailableError(
            message="PostgreSQL database is not reachable.",
            details=response.database.model_dump(),
        )
    return response
