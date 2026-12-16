from fastapi import APIRouter

from app.api.v1.endpoints import (
    agent_telemetry,
    attendance,
    auth,
    departments,
    employees,
    health,
    holidays,
    leaves,
    monitoring,
    schedules,
    screenshots,
    sessions,
    system,
    tasks,
    usage_analytics,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(system.router)
api_router.include_router(departments.router)
api_router.include_router(employees.router)
api_router.include_router(attendance.router)
api_router.include_router(schedules.schedules_router)
api_router.include_router(schedules.shifts_router)
api_router.include_router(holidays.router)
api_router.include_router(leaves.router)
api_router.include_router(monitoring.router)
api_router.include_router(monitoring.ws_router)
api_router.include_router(sessions.router)
api_router.include_router(agent_telemetry.router)
api_router.include_router(usage_analytics.applications_router)
api_router.include_router(usage_analytics.websites_router)
api_router.include_router(screenshots.screenshots_router)
api_router.include_router(screenshots.policies_router)
api_router.include_router(tasks.projects_router)
api_router.include_router(tasks.tasks_router)
api_router.include_router(tasks.notifications_router)
