from fastapi import APIRouter, Depends

from app.api.deps import require_roles
from app.core.config import get_settings
from app.models.user import User, UserRole
from app.schemas.common import MessageResponse
from app.schemas.health import ModuleCapability, SystemFoundationResponse

router = APIRouter(prefix="/system", tags=["System Foundation"])

FOUNDATION_MODULES: list[ModuleCapability] = [
    ModuleCapability(
        key="fastapi-core",
        name="FastAPI Core & Exception Pipeline",
        layer="backend",
        stage="foundation_ready",
        description="Structured OpenAPI routing, request ID tracing, CORS, and centralized error responses.",
    ),
    ModuleCapability(
        key="postgres-sqlalchemy",
        name="PostgreSQL + SQLAlchemy 2.0 + Alembic",
        layer="database",
        stage="foundation_ready",
        description="Pool-managed SQLAlchemy engine, Alembic migrations, and users/devices/work_sessions base models.",
    ),
    ModuleCapability(
        key="auth-rbac",
        name="JWT & Role-Based Authorization",
        layer="backend",
        stage="foundation_ready",
        description="Argon2id password hashing, HS256 JWT tokens, and role guard dependencies (admin/manager/employee).",
    ),
    ModuleCapability(
        key="nextjs-console",
        name="Workforce360 Web Console",
        layer="frontend",
        stage="foundation_ready",
        description="Next.js App Router dark enterprise interface with live backend connectivity diagnostics.",
    ),
    ModuleCapability(
        key="pyside6-agent",
        name="Windows PySide6 Desktop Agent Shell",
        layer="desktop-agent",
        stage="foundation_ready",
        description="Independent PySide6 desktop shell with backend health probe, tray icon, and SQLite foundation.",
    ),
    ModuleCapability(
        key="work-session-engine",
        name="Work Session & Break Management",
        layer="backend",
        stage="planned_phase_2",
        description="Clock-in/out lifecycle, break tracking, and remote shift policy enforcement.",
    ),
    ModuleCapability(
        key="activity-idle-tracker",
        name="Active & Idle Telemetry Pipeline",
        layer="desktop-agent",
        stage="planned_phase_2",
        description="Windows idle threshold detection, foreground application categorization, and offline queue sync.",
    ),
    ModuleCapability(
        key="transparent-screenshot-sync",
        name="Visible-Notice Screenshot Monitoring",
        layer="desktop-agent",
        stage="planned_phase_2",
        description="Policy-controlled capture with mandatory visible employee notification and audit log.",
    ),
]


@router.get(
    "/foundation",
    response_model=SystemFoundationResponse,
    summary="Inspect Workforce360 Foundation Architecture",
)
def get_foundation_overview() -> SystemFoundationResponse:
    """Return non-sensitive environment posture and foundation module readiness."""
    settings = get_settings()
    return SystemFoundationResponse(
        service=settings.APP_NAME,
        version=settings.APP_VERSION,
        environment=settings.ENVIRONMENT,
        api_prefix=settings.API_V1_PREFIX,
        database_dialect=settings.database_scheme,
        auth_scheme="Bearer JWT (HS256)",
        password_hashing="Argon2id",
        cors_origins=settings.cors_origins_list,
        modules=FOUNDATION_MODULES,
    )


@router.get(
    "/admin-check",
    response_model=MessageResponse,
    summary="Admin Role Authorization Verification",
)
def admin_rbac_check(
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
) -> MessageResponse:
    """Verify RBAC guard enforcement for administrator users."""
    return MessageResponse(
        message=f"Administrator RBAC verified for {current_user.email}."
    )
