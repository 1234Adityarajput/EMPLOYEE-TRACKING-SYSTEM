import csv
import io
import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.exceptions import ConflictError, DatabaseUnavailableError, NotFoundError
from app.db.session import get_db
from app.models.agent_tracking import ApplicationCategory
from app.models.usage_monitoring import ClassificationTargetType
from app.models.user import User, UserRole
from app.schemas.usage_monitoring import (
    ApplicationClassificationCreateRequest,
    ApplicationClassificationRead,
    ApplicationClassificationUpdateRequest,
    ApplicationDetailResponse,
    ApplicationListResponse,
    ApplicationSummaryResponse,
    ApplicationUsageListResponse,
    ClassificationHistoryRead,
    DateRangeFilter,
    DepartmentUsageAnalyticsResponse,
    EmployeeApplicationUsageResponse,
    EmployeeWebsiteUsageResponse,
    WebsiteClassificationCreateRequest,
    WebsiteClassificationRead,
    WebsiteClassificationUpdateRequest,
    WebsiteListResponse,
    WebsiteSummaryResponse,
    WebsiteUsageListResponse,
)
from app.services.usage_analytics_service import (
    build_applications_summary,
    build_websites_summary,
    create_application_classification,
    create_website_classification,
    get_application_detail,
    get_department_usage_analytics,
    get_employee_application_usage,
    get_employee_website_usage,
    list_application_classifications,
    list_application_usage_records,
    list_applications_aggregated,
    list_classification_history,
    list_website_classifications,
    list_website_usage_records,
    list_websites_aggregated,
    update_application_classification,
    update_website_classification,
)

applications_router = APIRouter(prefix="/applications", tags=["Application Usage & Analytics"])
websites_router = APIRouter(prefix="/websites", tags=["Website Usage & Analytics"])


def _csv_response(filename: str, headers: list[str], rows: list[list[str | int]]) -> StreamingResponse:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    writer.writerows(rows)
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# --- Application Endpoints ---


@applications_router.get(
    "/summary",
    response_model=ApplicationSummaryResponse,
    summary="Application Usage KPI Summary & Trends",
)
def get_applications_summary(
    date_range: DateRangeFilter = Query(default="today"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ApplicationSummaryResponse:
    try:
        return build_applications_summary(
            db,
            date_range=date_range,
            start_date=start_date,
            end_date=end_date,
            department_id=department_id,
            employee_id=employee_id,
        )
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to compute application summary.",
            details=str(exc.__class__.__name__),
        ) from exc


@applications_router.get(
    "",
    response_model=ApplicationListResponse,
    summary="List Aggregated Application Usage",
)
def get_applications(
    date_range: DateRangeFilter = Query(default="today"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    classification: ApplicationCategory | None = Query(default=None),
    search: str | None = Query(default=None),
    sort_order: str = Query(default="desc", pattern="^(asc|desc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=1, le=100),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ApplicationListResponse:
    try:
        return list_applications_aggregated(
            db,
            date_range=date_range,
            start_date=start_date,
            end_date=end_date,
            department_id=department_id,
            employee_id=employee_id,
            classification=classification,
            search=search,
            sort_order=sort_order,
            page=page,
            page_size=page_size,
        )
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to query application usage list.",
            details=str(exc.__class__.__name__),
        ) from exc


@applications_router.get(
    "/usage",
    response_model=ApplicationUsageListResponse,
    summary="List Raw Application Usage Timeline Records",
)
def get_application_usage_timeline(
    date_range: DateRangeFilter = Query(default="today"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    classification: ApplicationCategory | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ApplicationUsageListResponse:
    try:
        return list_application_usage_records(
            db,
            date_range=date_range,
            start_date=start_date,
            end_date=end_date,
            department_id=department_id,
            employee_id=employee_id,
            classification=classification,
            search=search,
            page=page,
            page_size=page_size,
        )
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to query application timeline records.",
            details=str(exc.__class__.__name__),
        ) from exc


@applications_router.get(
    "/export",
    summary="Export Filtered Application Usage as CSV",
)
def export_applications_csv(
    date_range: DateRangeFilter = Query(default="today"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    classification: ApplicationCategory | None = Query(default=None),
    search: str | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    res = list_applications_aggregated(
        db,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=None,
        classification=classification,
        search=search,
        sort_order="desc",
        page=1,
        page_size=1000,
    )
    rows = [
        [
            item.application_name,
            item.executable_name,
            item.category_label,
            item.classification.value,
            item.total_duration_seconds,
            item.employee_count,
            item.usage_percentage,
            item.last_used_at.isoformat(),
        ]
        for item in res.items
    ]
    return _csv_response(
        "application_usage.csv",
        [
            "Application Name",
            "Executable",
            "Category",
            "Classification",
            "Total Duration (s)",
            "Employees",
            "Usage %",
            "Last Used",
        ],
        rows,
    )


@applications_router.get(
    "/classifications",
    response_model=list[ApplicationClassificationRead],
    summary="List Application Classification Policies",
)
def get_application_classifications(
    search: str | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[ApplicationClassificationRead]:
    return list_application_classifications(db, search=search)


@applications_router.get(
    "/classifications/history",
    response_model=list[ClassificationHistoryRead],
    summary="List Application Classification Audit History",
)
def get_application_classification_history(
    limit: int = Query(default=50, ge=1, le=200),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[ClassificationHistoryRead]:
    return list_classification_history(
        db, target_type=ClassificationTargetType.APPLICATION, limit=limit
    )


@applications_router.post(
    "/classifications",
    response_model=ApplicationClassificationRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create Application Classification Policy Rule",
)
def add_application_classification(
    payload: ApplicationClassificationCreateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ApplicationClassificationRead:
    try:
        return create_application_classification(db, payload, user_id=current_user.id)
    except (NotFoundError, ConflictError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Unable to save application classification rule.",
            details=str(exc.__class__.__name__),
        ) from exc


@applications_router.put(
    "/classifications/{classification_id}",
    response_model=ApplicationClassificationRead,
    summary="Update Application Classification Policy Rule",
)
def edit_application_classification(
    classification_id: uuid.UUID,
    payload: ApplicationClassificationUpdateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ApplicationClassificationRead:
    try:
        return update_application_classification(
            db, classification_id, payload, user_id=current_user.id
        )
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Unable to update application classification rule.",
            details=str(exc.__class__.__name__),
        ) from exc


@applications_router.get(
    "/departments/analytics",
    response_model=DepartmentUsageAnalyticsResponse,
    summary="Department Application Usage & Productivity Comparison",
)
def get_departments_usage(
    date_range: DateRangeFilter = Query(default="today"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> DepartmentUsageAnalyticsResponse:
    return get_department_usage_analytics(
        db, date_range=date_range, start_date=start_date, end_date=end_date
    )


@applications_router.get(
    "/employee/{employee_id}",
    response_model=EmployeeApplicationUsageResponse,
    summary="Employee-Specific Application Usage & Timeline",
)
def get_employee_applications(
    employee_id: uuid.UUID,
    date_range: DateRangeFilter = Query(default="today"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> EmployeeApplicationUsageResponse:
    return get_employee_application_usage(
        db,
        employee_id,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
    )


@applications_router.get(
    "/{application_id}",
    response_model=ApplicationDetailResponse,
    summary="Detailed Breakdown for a Specific Application",
)
def get_single_application_detail(
    application_id: uuid.UUID,
    date_range: DateRangeFilter = Query(default="today"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> ApplicationDetailResponse:
    return get_application_detail(
        db,
        application_id,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
    )


# --- Website Endpoints ---


@websites_router.get(
    "/summary",
    response_model=WebsiteSummaryResponse,
    summary="Website Usage KPI Summary & Trends",
)
def get_websites_summary(
    date_range: DateRangeFilter = Query(default="today"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> WebsiteSummaryResponse:
    return build_websites_summary(
        db,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
    )


@websites_router.get(
    "",
    response_model=WebsiteListResponse,
    summary="List Aggregated Domain Usage",
)
def get_websites(
    date_range: DateRangeFilter = Query(default="today"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    classification: ApplicationCategory | None = Query(default=None),
    search: str | None = Query(default=None),
    sort_order: str = Query(default="desc", pattern="^(asc|desc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=1, le=100),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> WebsiteListResponse:
    return list_websites_aggregated(
        db,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
        classification=classification,
        search=search,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )


@websites_router.get(
    "/usage",
    response_model=WebsiteUsageListResponse,
    summary="List Website Domain Timeline Records",
)
def get_website_usage_timeline(
    date_range: DateRangeFilter = Query(default="today"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    employee_id: uuid.UUID | None = Query(default=None),
    classification: ApplicationCategory | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> WebsiteUsageListResponse:
    return list_website_usage_records(
        db,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
        classification=classification,
        search=search,
        page=page,
        page_size=page_size,
    )


@websites_router.get(
    "/export",
    summary="Export Filtered Website Domain Usage as CSV",
)
def export_websites_csv(
    date_range: DateRangeFilter = Query(default="today"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    department_id: uuid.UUID | None = Query(default=None),
    classification: ApplicationCategory | None = Query(default=None),
    search: str | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    res = list_websites_aggregated(
        db,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=None,
        classification=classification,
        search=search,
        sort_order="desc",
        page=1,
        page_size=1000,
    )
    rows = [
        [
            item.domain,
            "; ".join(item.browser_names),
            item.category_label,
            item.classification.value,
            item.total_duration_seconds,
            item.employee_count,
            item.usage_percentage,
            item.last_used_at.isoformat(),
        ]
        for item in res.items
    ]
    return _csv_response(
        "website_usage.csv",
        [
            "Domain",
            "Browsers",
            "Category",
            "Classification",
            "Total Duration (s)",
            "Employees",
            "Usage %",
            "Last Used",
        ],
        rows,
    )


@websites_router.get(
    "/classifications",
    response_model=list[WebsiteClassificationRead],
    summary="List Website Domain Classifications",
)
def get_website_classifications(
    search: str | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[WebsiteClassificationRead]:
    return list_website_classifications(db, search=search)


@websites_router.get(
    "/classifications/history",
    response_model=list[ClassificationHistoryRead],
    summary="List Website Classification Audit History",
)
def get_website_classification_history(
    limit: int = Query(default=50, ge=1, le=200),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> list[ClassificationHistoryRead]:
    return list_classification_history(
        db, target_type=ClassificationTargetType.WEBSITE, limit=limit
    )


@websites_router.post(
    "/classifications",
    response_model=WebsiteClassificationRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create Website Domain Classification Policy",
)
def add_website_classification(
    payload: WebsiteClassificationCreateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> WebsiteClassificationRead:
    try:
        return create_website_classification(db, payload, user_id=current_user.id)
    except (NotFoundError, ConflictError):
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Unable to save website classification rule.",
            details=str(exc.__class__.__name__),
        ) from exc


@websites_router.put(
    "/classifications/{classification_id}",
    response_model=WebsiteClassificationRead,
    summary="Update Website Domain Classification Policy",
)
def edit_website_classification(
    classification_id: uuid.UUID,
    payload: WebsiteClassificationUpdateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> WebsiteClassificationRead:
    try:
        return update_website_classification(
            db, classification_id, payload, user_id=current_user.id
        )
    except NotFoundError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            "Unable to update website classification rule.",
            details=str(exc.__class__.__name__),
        ) from exc


@websites_router.get(
    "/employee/{employee_id}",
    response_model=EmployeeWebsiteUsageResponse,
    summary="Employee-Specific Website Usage & Domain Timeline",
)
def get_employee_websites(
    employee_id: uuid.UUID,
    date_range: DateRangeFilter = Query(default="today"),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    _: User = Depends(require_roles(UserRole.ADMIN, UserRole.MANAGER)),
    db: Session = Depends(get_db),
) -> EmployeeWebsiteUsageResponse:
    return get_employee_website_usage(
        db,
        employee_id,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
    )
