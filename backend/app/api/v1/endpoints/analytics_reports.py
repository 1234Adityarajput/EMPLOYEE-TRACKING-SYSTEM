import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user, require_roles
from app.core.exceptions import DatabaseUnavailableError, NotFoundError
from app.db.session import get_db
from app.models.agent_tracking import ApplicationCategory
from app.models.analytics_reporting import ReportCategory, ReportFormat, ScheduledReport
from app.models.user import User, UserRole
from app.schemas.analytics_reporting import (
    ActiveIdleReportResponse,
    AnalyticsDatePreset,
    AnalyticsOverviewResponse,
    AppUsageReportResponse,
    AttendanceReportResponse,
    BreakReportResponse,
    DepartmentAnalyticsListResponse,
    DepartmentDetailAnalyticsResponse,
    EmployeeAnalyticsListResponse,
    EmployeeDetailAnalyticsResponse,
    GeneratedReportListResponse,
    GeneratedReportRead,
    ProductivityRuleConfigRead,
    ProductivityRuleConfigUpdate,
    ProjectPerformanceReportResponse,
    ReportAuditLogRead,
    ReportBuilderRequest,
    ReportPreviewResponse,
    ScheduledReportCreateRequest,
    ScheduledReportListResponse,
    ScheduledReportRead,
    ScheduledReportUpdateRequest,
    TaskPerformanceReportResponse,
    WebsiteUsageReportResponse,
    WorkingHoursReportResponse,
)
from app.schemas.common import MessageResponse
from app.services.productivity_engine import (
    build_active_idle_report,
    build_analytics_overview,
    build_application_usage_report,
    build_attendance_report,
    build_breaks_report,
    build_department_analytics_list,
    build_department_detail_analytics,
    build_employee_analytics_list,
    build_employee_detail_analytics,
    build_projects_performance_report,
    build_tasks_performance_report,
    build_website_usage_report,
    build_working_hours_report,
    get_active_rules,
    resolve_access_scope,
    update_active_rules,
)
from app.services.reporting_service import (
    create_scheduled_report,
    delete_generated_report,
    delete_scheduled_report,
    execute_scheduled_report,
    generate_and_persist_report,
    get_report_download_info,
    list_report_audit_logs,
    list_report_history,
    list_scheduled_reports,
    preview_custom_report,
    regenerate_existing_report,
    update_scheduled_report,
)

analytics_router = APIRouter(prefix="/analytics", tags=["Productivity Analytics"])
reports_router = APIRouter(prefix="/reports", tags=["Advanced Reporting & Exports"])


# ==================== ANALYTICS ENDPOINTS ====================


@analytics_router.get(
    "/overview",
    response_model=AnalyticsOverviewResponse,
    summary="Organization-Wide Productivity Analytics Overview",
)
def get_analytics_overview(
    date_range: AnalyticsDatePreset = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    project_id: uuid.UUID | None = Query(default=None),
    timezone: str = Query(default="UTC", max_length=64),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AnalyticsOverviewResponse:
    scope = resolve_access_scope(db, current_user)
    return build_analytics_overview(
        db,
        scope,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
        project_id=project_id,
        timezone_name=timezone,
    )


@analytics_router.get(
    "/productivity",
    response_model=AnalyticsOverviewResponse,
    summary="Productivity Analytics Trends & Calculation Summary",
)
def get_productivity_analytics(
    date_range: AnalyticsDatePreset = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    project_id: uuid.UUID | None = Query(default=None),
    timezone: str = Query(default="UTC", max_length=64),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AnalyticsOverviewResponse:
    scope = resolve_access_scope(db, current_user)
    return build_analytics_overview(
        db,
        scope,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
        project_id=project_id,
        timezone_name=timezone,
    )


@analytics_router.get(
    "/rules",
    response_model=ProductivityRuleConfigRead,
    summary="Get Active Productivity Calculation Engine Rules",
)
def get_productivity_rules(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProductivityRuleConfigRead:
    return get_active_rules(db)


@analytics_router.put(
    "/rules",
    response_model=ProductivityRuleConfigRead,
    summary="Update Productivity Calculation Engine Business Rules",
)
def put_productivity_rules(
    payload: ProductivityRuleConfigUpdate,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ProductivityRuleConfigRead:
    return update_active_rules(db, payload, actor=current_user)


@analytics_router.get(
    "/employees",
    response_model=EmployeeAnalyticsListResponse,
    summary="Employee-Wise Productivity Analytics",
)
def get_employees_analytics(
    date_range: AnalyticsDatePreset = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    project_id: uuid.UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    sort_by: str = Query(default="total_working_hours"),
    sort_order: str = Query(default="desc", pattern="^(asc|desc)$"),
    timezone: str = Query(default="UTC", max_length=64),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EmployeeAnalyticsListResponse:
    scope = resolve_access_scope(db, current_user)
    return build_employee_analytics_list(
        db,
        scope,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
        project_id=project_id,
        search=search,
        sort_by=sort_by,
        sort_order=sort_order,
        timezone_name=timezone,
        page=page,
        page_size=page_size,
    )


@analytics_router.get(
    "/employees/{employee_id}",
    response_model=EmployeeDetailAnalyticsResponse,
    summary="Detailed Employee Profile Analytics",
)
def get_employee_detail_analytics(
    employee_id: uuid.UUID,
    date_range: AnalyticsDatePreset = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    project_id: uuid.UUID | None = Query(default=None),
    timezone: str = Query(default="UTC", max_length=64),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EmployeeDetailAnalyticsResponse:
    scope = resolve_access_scope(db, current_user)
    return build_employee_detail_analytics(
        db,
        scope,
        employee_id,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        project_id=project_id,
        timezone_name=timezone,
    )


@analytics_router.get(
    "/departments",
    response_model=DepartmentAnalyticsListResponse,
    summary="Department-Wise Productivity Analytics",
)
def get_departments_analytics(
    date_range: AnalyticsDatePreset = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    timezone: str = Query(default="UTC", max_length=64),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> DepartmentAnalyticsListResponse:
    scope = resolve_access_scope(db, current_user)
    return build_department_analytics_list(
        db,
        scope,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        timezone_name=timezone,
    )


@analytics_router.get(
    "/departments/{department_id}",
    response_model=DepartmentDetailAnalyticsResponse,
    summary="Detailed Department Analytics & Employee Roster",
)
def get_department_detail_analytics(
    department_id: uuid.UUID,
    date_range: AnalyticsDatePreset = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    timezone: str = Query(default="UTC", max_length=64),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> DepartmentDetailAnalyticsResponse:
    scope = resolve_access_scope(db, current_user)
    return build_department_detail_analytics(
        db,
        scope,
        department_id,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        timezone_name=timezone,
    )


# ==================== REPORT QUERY ENDPOINTS ====================


@reports_router.get(
    "/working-hours",
    response_model=WorkingHoursReportResponse,
    summary="Working Hours Report",
)
def get_working_hours_report(
    date_range: AnalyticsDatePreset = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    grouping: str = Query(default="employee", pattern="^(employee|department|daily|weekly|monthly)$"),
    timezone: str = Query(default="UTC", max_length=64),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> WorkingHoursReportResponse:
    scope = resolve_access_scope(db, current_user)
    return build_working_hours_report(
        db,
        scope,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
        grouping=grouping,
        timezone_name=timezone,
        page=page,
        page_size=page_size,
    )


@reports_router.get(
    "/active-idle",
    response_model=ActiveIdleReportResponse,
    summary="Active & Idle Time Report",
)
def get_active_idle_report(
    date_range: AnalyticsDatePreset = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    timezone: str = Query(default="UTC", max_length=64),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ActiveIdleReportResponse:
    scope = resolve_access_scope(db, current_user)
    return build_active_idle_report(
        db,
        scope,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
        timezone_name=timezone,
        page=page,
        page_size=page_size,
    )


@reports_router.get(
    "/breaks",
    response_model=BreakReportResponse,
    summary="Break Management Report",
)
def get_breaks_report(
    date_range: AnalyticsDatePreset = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    timezone: str = Query(default="UTC", max_length=64),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> BreakReportResponse:
    scope = resolve_access_scope(db, current_user)
    return build_breaks_report(
        db,
        scope,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
        timezone_name=timezone,
        page=page,
        page_size=page_size,
    )


@reports_router.get(
    "/attendance",
    response_model=AttendanceReportResponse,
    summary="Attendance & Punctuality Analytics Report",
)
def get_attendance_report(
    date_range: AnalyticsDatePreset = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    timezone: str = Query(default="UTC", max_length=64),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AttendanceReportResponse:
    scope = resolve_access_scope(db, current_user)
    return build_attendance_report(
        db,
        scope,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
        timezone_name=timezone,
        page=page,
        page_size=page_size,
    )


@reports_router.get(
    "/application-usage",
    response_model=AppUsageReportResponse,
    summary="Application Usage Report",
)
def get_application_usage_report(
    date_range: AnalyticsDatePreset = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    category: ApplicationCategory | None = Query(default=None),
    timezone: str = Query(default="UTC", max_length=64),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> AppUsageReportResponse:
    scope = resolve_access_scope(db, current_user)
    return build_application_usage_report(
        db,
        scope,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
        category=category,
        timezone_name=timezone,
        page=page,
        page_size=page_size,
    )


@reports_router.get(
    "/website-usage",
    response_model=WebsiteUsageReportResponse,
    summary="Website Usage Report",
)
def get_website_usage_report(
    date_range: AnalyticsDatePreset = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    category: ApplicationCategory | None = Query(default=None),
    timezone: str = Query(default="UTC", max_length=64),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> WebsiteUsageReportResponse:
    scope = resolve_access_scope(db, current_user)
    return build_website_usage_report(
        db,
        scope,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
        category=category,
        timezone_name=timezone,
        page=page,
        page_size=page_size,
    )


@reports_router.get(
    "/tasks",
    response_model=TaskPerformanceReportResponse,
    summary="Task Performance & Deadline Compliance Report",
)
def get_tasks_performance_report(
    date_range: AnalyticsDatePreset = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    project_id: uuid.UUID | None = Query(default=None),
    timezone: str = Query(default="UTC", max_length=64),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> TaskPerformanceReportResponse:
    scope = resolve_access_scope(db, current_user)
    return build_tasks_performance_report(
        db,
        scope,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
        project_id=project_id,
        timezone_name=timezone,
        page=page,
        page_size=page_size,
    )


@reports_router.get(
    "/projects",
    response_model=ProjectPerformanceReportResponse,
    summary="Project Performance Report",
)
def get_projects_performance_report(
    date_range: AnalyticsDatePreset = Query(default="30d"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    project_id: uuid.UUID | None = Query(default=None),
    timezone: str = Query(default="UTC", max_length=64),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ProjectPerformanceReportResponse:
    scope = resolve_access_scope(db, current_user)
    return build_projects_performance_report(
        db,
        scope,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        project_id=project_id,
        timezone_name=timezone,
        page=page,
        page_size=page_size,
    )


# ==================== REPORT BUILDER, HISTORY & EXPORTS ====================


@reports_router.post(
    "/preview",
    response_model=ReportPreviewResponse,
    summary="Preview Custom Report Before Export",
)
def post_preview_report(
    payload: ReportBuilderRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ReportPreviewResponse:
    scope = resolve_access_scope(db, current_user)
    return preview_custom_report(db, scope, payload, actor=current_user)


@reports_router.post(
    "/generate",
    response_model=GeneratedReportRead,
    status_code=status.HTTP_201_CREATED,
    summary="Generate & Persist Exportable Report (PDF / XLSX / CSV)",
)
def post_generate_report(
    payload: ReportBuilderRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> GeneratedReportRead:
    scope = resolve_access_scope(db, current_user)
    try:
        return generate_and_persist_report(
            db,
            scope=scope,
            req=payload,
            actor=current_user,
            actor_name=current_user.full_name,
        )
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Unable to save generated report.",
            details=str(exc.__class__.__name__),
        ) from exc


@reports_router.get(
    "/history",
    response_model=GeneratedReportListResponse,
    summary="List Generated Report History",
)
def get_reports_history(
    category: ReportCategory | None = Query(default=None),
    file_format: ReportFormat | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=1, le=100),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> GeneratedReportListResponse:
    scope = resolve_access_scope(db, current_user)
    return list_report_history(
        db, scope, category=category, file_format=file_format, page=page, page_size=page_size
    )


@reports_router.get(
    "/audit-logs",
    response_model=list[ReportAuditLogRead],
    summary="List Report Generation and Download Audit Logs",
)
def get_report_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[ReportAuditLogRead]:
    scope = resolve_access_scope(db, current_user)
    return list_report_audit_logs(db, scope, limit=limit)


# ==================== SCHEDULED REPORTS ====================


@reports_router.get(
    "/scheduled",
    response_model=ScheduledReportListResponse,
    summary="List Scheduled Reports",
)
def get_scheduled_reports_list(
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ScheduledReportListResponse:
    scope = resolve_access_scope(db, current_user)
    return list_scheduled_reports(db, scope)


@reports_router.post(
    "/scheduled",
    response_model=ScheduledReportRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create Scheduled Report",
)
def post_scheduled_report(
    payload: ScheduledReportCreateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ScheduledReportRead:
    scope = resolve_access_scope(db, current_user)
    return create_scheduled_report(db, scope, payload, actor=current_user)


@reports_router.put(
    "/scheduled/{report_id}",
    response_model=ScheduledReportRead,
    summary="Update Scheduled Report",
)
def put_scheduled_report(
    report_id: uuid.UUID,
    payload: ScheduledReportUpdateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ScheduledReportRead:
    scope = resolve_access_scope(db, current_user)
    return update_scheduled_report(db, scope, report_id, payload, actor=current_user)


@reports_router.delete(
    "/scheduled/{report_id}",
    response_model=MessageResponse,
    summary="Delete Scheduled Report",
)
def remove_scheduled_report(
    report_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> MessageResponse:
    scope = resolve_access_scope(db, current_user)
    delete_scheduled_report(db, scope, report_id, actor=current_user)
    return MessageResponse(message="Scheduled report deleted.")


@reports_router.post(
    "/scheduled/{report_id}/run",
    response_model=ScheduledReportRead,
    summary="Execute Scheduled Report Immediately",
)
def run_scheduled_report_now(
    report_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ScheduledReportRead:
    sr = db.scalar(
        select(ScheduledReport)
        .where(ScheduledReport.id == report_id)
        .options(selectinload(ScheduledReport.created_by_user), selectinload(ScheduledReport.deliveries))
    )
    if sr is None:
        raise NotFoundError("Scheduled report not found.")
    if current_user.role != UserRole.ADMIN and sr.created_by_user_id != current_user.id:
        from app.core.exceptions import AuthorizationError
        raise AuthorizationError("Cannot execute another user's scheduled report.")
    return execute_scheduled_report(db, sr, actor=current_user)


# ==================== REPORT FILE ACTIONS (WILDCARD ROUTES LAST) ====================


@reports_router.get(
    "/{report_id}/download",
    summary="Download Generated Report File (Authorized)",
)
def download_report(
    report_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> FileResponse:
    scope = resolve_access_scope(db, current_user)
    rec, path, media_type = get_report_download_info(db, scope, report_id, actor=current_user)
    safe_name = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in rec.report_name)
    filename = f"{safe_name or 'workforce360_report'}.{rec.file_format.value}"
    return FileResponse(
        path=str(path),
        media_type=media_type,
        filename=filename,
    )


@reports_router.post(
    "/{report_id}/regenerate",
    response_model=GeneratedReportRead,
    summary="Regenerate Existing Report With Current Data",
)
def post_regenerate_report(
    report_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> GeneratedReportRead:
    scope = resolve_access_scope(db, current_user)
    return regenerate_existing_report(db, scope, report_id, actor=current_user)


@reports_router.delete(
    "/{report_id}",
    response_model=MessageResponse,
    summary="Delete Generated Report",
)
def remove_generated_report(
    report_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> MessageResponse:
    scope = resolve_access_scope(db, current_user)
    delete_generated_report(db, scope, report_id, actor=current_user)
    return MessageResponse(message="Generated report deleted.")
