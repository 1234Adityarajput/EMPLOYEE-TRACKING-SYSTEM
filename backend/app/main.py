import asyncio
import logging
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.endpoints.health import health_check
from app.api.v1.endpoints.monitoring import ws_router as monitoring_ws_router
from app.api.v1.endpoints.phase12_notifications import ws_notifications_router
from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging
from app.db.session import get_session_factory, reset_db_state
from app.schemas.health import HealthResponse
from app.services.monitoring_service import sweep_expired_heartbeats, ws_manager
from app.services.phase12_service import scan_operational_alerts
from app.services.phase12_ws import ws_notification_manager
from app.services.reporting_service import run_due_scheduled_reports

logger = logging.getLogger(__name__)


def _run_heartbeat_sweep_sync() -> list[dict]:
    session_factory = get_session_factory()
    with session_factory() as db:
        changes = sweep_expired_heartbeats(db)
        scan_operational_alerts(db)
    return changes


def _run_scheduled_reports_sync() -> None:
    session_factory = get_session_factory()
    with session_factory() as db:
        run_due_scheduled_reports(db)


async def _heartbeat_sweep_loop() -> None:
    """Periodically check for expired device heartbeats and broadcast offline updates."""
    while True:
        await asyncio.sleep(60)
        try:
            changes = await asyncio.to_thread(_run_heartbeat_sweep_sync)
            for change in changes:
                await ws_manager.broadcast("device_status_changed", change)
                await ws_manager.broadcast("employee_status_updated", change)
        except Exception:
            logger.debug("Heartbeat sweep skipped during DB unavailability.")


async def _scheduled_reports_loop() -> None:
    """Periodically check for due scheduled reports and run generation/delivery."""
    while True:
        await asyncio.sleep(120)
        try:
            await asyncio.to_thread(_run_scheduled_reports_sync)
        except Exception:
            logger.debug("Scheduled report sweep skipped during DB unavailability.")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    configure_logging(debug=settings.DEBUG)
    ws_notification_manager.bind_loop(asyncio.get_running_loop())
    logger.info(
        "Starting %s v%s (%s)",
        settings.APP_NAME,
        settings.APP_VERSION,
        settings.ENVIRONMENT,
    )
    sweep_task = (
        asyncio.create_task(_heartbeat_sweep_loop())
        if settings.ENVIRONMENT != "test"
        else None
    )
    scheduler_task = (
        asyncio.create_task(_scheduled_reports_loop())
        if settings.ENVIRONMENT != "test"
        else None
    )
    yield
    if sweep_task is not None:
        sweep_task.cancel()
        with suppress(asyncio.CancelledError):
            await sweep_task
    if scheduler_task is not None:
        scheduler_task.cancel()
        with suppress(asyncio.CancelledError):
            await scheduler_task
    reset_db_state()
    logger.info("Shutdown complete for %s", settings.APP_NAME)


def create_application() -> FastAPI:
    """Create and configure the Workforce360 FastAPI application."""
    settings = get_settings()

    app = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        description=(
            "Workforce360 Employee Tracking & Work From Home Management System — "
            "Foundation API."
        ),
        openapi_url=f"{settings.API_V1_PREFIX}/openapi.json",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Request-ID"],
    )

    @app.middleware("http")
    async def request_id_middleware(request: Request, call_next) -> Response:
        request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        return response

    register_exception_handlers(app)

    app.include_router(api_router, prefix=settings.API_V1_PREFIX)
    app.include_router(monitoring_ws_router)
    app.include_router(ws_notifications_router)

    @app.get(
        "/health",
        response_model=HealthResponse,
        tags=["Health"],
        summary="Root Health Check Alias",
    )
    def root_health() -> HealthResponse:
        return health_check()

    return app


app = create_application()
