import math
import re
import uuid
from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from urllib.parse import urlparse

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.exceptions import ConflictError, NotFoundError
from app.models.agent_tracking import ApplicationCategory, ApplicationUsageLog
from app.models.department import Department
from app.models.employee import Employee
from app.models.usage_monitoring import (
    Application,
    ApplicationClassification,
    ClassificationHistory,
    ClassificationTargetType,
    WebsiteClassification,
    WebsiteDomain,
    WebsiteUsageLog,
)
from app.schemas.usage_monitoring import (
    ApplicationClassificationCreateRequest,
    ApplicationClassificationRead,
    ApplicationClassificationUpdateRequest,
    ApplicationDetailResponse,
    ApplicationEmployeeBreakdown,
    ApplicationItemSummary,
    ApplicationListResponse,
    ApplicationSummaryResponse,
    ApplicationUsageListResponse,
    ApplicationUsageTimelineRecord,
    CategoryBreakdownItem,
    ClassificationHistoryRead,
    DateRangeFilter,
    DepartmentUsageAnalyticsItem,
    DepartmentUsageAnalyticsResponse,
    EmployeeApplicationUsageResponse,
    EmployeeWebsiteUsageResponse,
    UsageTrendPoint,
    WebsiteClassificationCreateRequest,
    WebsiteClassificationRead,
    WebsiteClassificationUpdateRequest,
    WebsiteItemSummary,
    WebsiteListResponse,
    WebsiteSummaryResponse,
    WebsiteUsageListResponse,
    WebsiteUsageTimelineRecord,
)
from app.services.monitoring_service import ensure_utc

METHODOLOGY_NOTE = (
    "Productive Time = non-overlapping duration of Productive apps (idle periods excluded); "
    "Productivity % = Productive / (Productive + Neutral + Unproductive) * 100."
)

_DOMAIN_RE = re.compile(r"^[a-z0-9.-]+\.[a-z]{2,}$")


def sanitize_domain(raw: str) -> str:
    """Normalize input strictly to bare lowercase hostname (never stores paths/query strings)."""
    text = raw.strip().lower()
    if "://" in text:
        parsed = urlparse(text)
        host = (parsed.hostname or "").lower()
    else:
        host = text.split("/")[0].split("?")[0].split("#")[0].split(":")[0]
    host = host.strip(".")
    if host.startswith("www."):
        host = host[4:]
    if not host or not _DOMAIN_RE.match(host):
        # Allow localhost / internal hostnames without TLD if valid characters
        clean = re.sub(r"[^a-z0-9.-]", "", host)
        return clean or "unknown.invalid"
    return host


def resolve_date_bounds(
    date_range: DateRangeFilter,
    start_date: date | None,
    end_date: date | None,
    now_utc: datetime | None = None,
) -> tuple[datetime, datetime, date, date]:
    now = now_utc or datetime.now(UTC)
    today = now.date()

    if date_range == "yesterday":
        s_day = today - timedelta(days=1)
        e_day = s_day
    elif date_range == "7d":
        s_day = today - timedelta(days=6)
        e_day = today
    elif date_range == "30d":
        s_day = today - timedelta(days=29)
        e_day = today
    elif date_range == "custom" and start_date and end_date:
        s_day = min(start_date, end_date)
        e_day = max(start_date, end_date)
    else:
        s_day = today
        e_day = today

    start_dt = datetime.combine(s_day, time.min, tzinfo=UTC)
    end_dt = datetime.combine(e_day, time.max, tzinfo=UTC)
    return start_dt, end_dt, s_day, e_day


def merge_non_overlapping_seconds(intervals: list[tuple[datetime, datetime, int]]) -> int:
    """Merge overlapping [start, end] intervals so concurrent logs never double-count duration."""
    if not intervals:
        return 0
    normalized: list[tuple[datetime, datetime, int]] = []
    for s, e, dur in intervals:
        su = ensure_utc(s) or datetime.now(UTC)
        eu = ensure_utc(e) or su
        if eu <= su and dur > 0:
            eu = su + timedelta(seconds=dur)
        if eu > su:
            normalized.append((su, eu, dur))
    if not normalized:
        return 0

    normalized.sort(key=lambda item: item[0])
    merged: list[tuple[datetime, datetime]] = [(normalized[0][0], normalized[0][1])]
    for su, eu, _ in normalized[1:]:
        prev_s, prev_e = merged[-1]
        if su <= prev_e:
            if eu > prev_e:
                merged[-1] = (prev_s, eu)
        else:
            merged.append((su, eu))
    return sum(max(0, int((e - s).total_seconds())) for s, e in merged)


def _compute_category_totals(records: list[Any]) -> dict[str, int]:
    """Compute non-overlapping seconds per category across each employee timeline."""
    per_emp_cat: dict[tuple[uuid.UUID, ApplicationCategory], list[tuple[datetime, datetime, int]]] = defaultdict(list)
    per_emp_all: dict[uuid.UUID, list[tuple[datetime, datetime, int]]] = defaultdict(list)

    for rec in records:
        if getattr(rec, "is_idle_excluded", False):
            continue
        if rec.duration_seconds <= 0:
            continue
        cat: ApplicationCategory = rec.category
        per_emp_cat[(rec.employee_id, cat)].append((rec.started_at, rec.ended_at, rec.duration_seconds))
        per_emp_all[rec.employee_id].append((rec.started_at, rec.ended_at, rec.duration_seconds))

    totals = {
        "productive": 0,
        "neutral": 0,
        "unproductive": 0,
        "unclassified": 0,
    }
    for (_, cat), ivs in per_emp_cat.items():
        totals[cat.value] += merge_non_overlapping_seconds(ivs)

    dedup_total = sum(merge_non_overlapping_seconds(ivs) for ivs in per_emp_all.values())
    cat_sum = sum(totals.values())
    if dedup_total > 0 and cat_sum > dedup_total:
        # Proportional clamp only if distinct categories overlapped on the exact same employee seconds
        ratio = dedup_total / cat_sum
        for k in totals:
            totals[k] = int(round(totals[k] * ratio))

    totals["total"] = dedup_total if dedup_total > 0 else cat_sum
    classified_total = totals["productive"] + totals["neutral"] + totals["unproductive"]
    totals["productivity_pct"] = (
        round((totals["productive"] / classified_total) * 100.0, 1)
        if classified_total > 0
        else 0.0
    )
    return totals


def _build_daily_trend(
    records: list[Any], s_day: date, e_day: date
) -> list[UsageTrendPoint]:
    by_day: dict[str, list[Any]] = defaultdict(list)
    for r in records:
        dt = ensure_utc(r.started_at)
        if dt is not None:
            by_day[dt.date().isoformat()].append(r)

    points: list[UsageTrendPoint] = []
    span = min(60, max(0, (e_day - s_day).days) + 1)
    for offset in range(span):
        d = (s_day + timedelta(days=offset)).isoformat()
        day_recs = by_day.get(d, [])
        tots = _compute_category_totals(day_recs)
        points.append(
            UsageTrendPoint(
                date=d,
                productive_seconds=tots["productive"],
                neutral_seconds=tots["neutral"],
                unproductive_seconds=tots["unproductive"],
                unclassified_seconds=tots["unclassified"],
                total_seconds=tots["total"],
            )
        )
    return points


def _build_distribution(totals: dict[str, int]) -> list[CategoryBreakdownItem]:
    denom = max(1, totals["total"])
    out: list[CategoryBreakdownItem] = []
    for cat in (
        ApplicationCategory.PRODUCTIVE,
        ApplicationCategory.NEUTRAL,
        ApplicationCategory.UNPRODUCTIVE,
        ApplicationCategory.UNCLASSIFIED,
    ):
        secs = totals[cat.value]
        out.append(
            CategoryBreakdownItem(
                category=cat,
                duration_seconds=secs,
                percentage=round((secs / denom) * 100.0, 1) if totals["total"] > 0 else 0.0,
            )
        )
    return out


# --- Catalog & Configurable Policy Resolution ---


def get_or_create_application(
    db: Session,
    *,
    name: str,
    executable_name: str,
    default_productivity: ApplicationCategory = ApplicationCategory.UNCLASSIFIED,
    category_label: str = "General",
) -> Application:
    exe_lower = executable_name.strip().lower()
    app = db.scalar(select(Application).where(func.lower(Application.executable_name) == exe_lower))
    if app is None:
        app = Application(
            name=name.strip(),
            executable_name=exe_lower,
            category_label=category_label.strip(),
            default_productivity=default_productivity,
            is_active=True,
        )
        db.add(app)
        db.flush()
    return app


def get_or_create_website_domain(
    db: Session,
    *,
    domain: str,
    default_productivity: ApplicationCategory = ApplicationCategory.UNCLASSIFIED,
    category_label: str = "Web",
) -> WebsiteDomain:
    clean = sanitize_domain(domain)
    dom = db.scalar(select(WebsiteDomain).where(func.lower(WebsiteDomain.domain) == clean))
    if dom is None:
        dom = WebsiteDomain(
            domain=clean,
            category_label=category_label.strip(),
            default_productivity=default_productivity,
            is_active=True,
        )
        db.add(dom)
        db.flush()
    return dom


def resolve_app_classification_for_employee(
    db: Session,
    *,
    executable_name: str,
    department_id: uuid.UUID | None,
    fallback_category: ApplicationCategory,
) -> tuple[ApplicationCategory, str]:
    exe_lower = executable_name.strip().lower()
    if department_id is not None:
        dept_rule = db.scalar(
            select(ApplicationClassification).where(
                func.lower(ApplicationClassification.executable_name) == exe_lower,
                ApplicationClassification.department_id == department_id,
                ApplicationClassification.is_active.is_(True),
            )
        )
        if dept_rule is not None:
            return dept_rule.productivity, dept_rule.category_label

    org_rule = db.scalar(
        select(ApplicationClassification).where(
            func.lower(ApplicationClassification.executable_name) == exe_lower,
            ApplicationClassification.department_id.is_(None),
            ApplicationClassification.is_active.is_(True),
        )
    )
    if org_rule is not None:
        return org_rule.productivity, org_rule.category_label

    app = db.scalar(select(Application).where(func.lower(Application.executable_name) == exe_lower))
    if app is not None and app.default_productivity != ApplicationCategory.UNCLASSIFIED:
        return app.default_productivity, app.category_label

    return fallback_category, app.category_label if app else "General"


def resolve_website_classification_for_employee(
    db: Session,
    *,
    domain: str,
    department_id: uuid.UUID | None,
) -> tuple[ApplicationCategory, str]:
    clean = sanitize_domain(domain)
    if department_id is not None:
        dept_rule = db.scalar(
            select(WebsiteClassification).where(
                func.lower(WebsiteClassification.domain) == clean,
                WebsiteClassification.department_id == department_id,
                WebsiteClassification.is_active.is_(True),
            )
        )
        if dept_rule is not None:
            return dept_rule.productivity, dept_rule.category_label

    org_rule = db.scalar(
        select(WebsiteClassification).where(
            func.lower(WebsiteClassification.domain) == clean,
            WebsiteClassification.department_id.is_(None),
            WebsiteClassification.is_active.is_(True),
        )
    )
    if org_rule is not None:
        return org_rule.productivity, org_rule.category_label

    dom = db.scalar(select(WebsiteDomain).where(func.lower(WebsiteDomain.domain) == clean))
    if dom is not None:
        return dom.default_productivity, dom.category_label

    return ApplicationCategory.UNCLASSIFIED, "Web"


def _query_app_logs(
    db: Session,
    *,
    start_dt: datetime,
    end_dt: datetime,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    classification: ApplicationCategory | None = None,
    search: str | None = None,
) -> list[ApplicationUsageLog]:
    stmt = (
        select(ApplicationUsageLog)
        .join(Employee, Employee.id == ApplicationUsageLog.employee_id)
        .where(
            ApplicationUsageLog.started_at >= start_dt,
            ApplicationUsageLog.started_at <= end_dt,
            ApplicationUsageLog.is_idle_excluded.is_(False),
        )
        .options(
            selectinload(ApplicationUsageLog.employee).selectinload(Employee.department),
            selectinload(ApplicationUsageLog.application),
        )
        .order_by(ApplicationUsageLog.started_at.desc())
    )
    if department_id is not None:
        stmt = stmt.where(Employee.department_id == department_id)
    if employee_id is not None:
        stmt = stmt.where(ApplicationUsageLog.employee_id == employee_id)
    if classification is not None:
        stmt = stmt.where(ApplicationUsageLog.category == classification)
    if search and search.strip():
        pat = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(ApplicationUsageLog.application_name).like(pat),
                func.lower(ApplicationUsageLog.executable_name).like(pat),
            )
        )
    return list(db.scalars(stmt).all())


def _query_website_logs(
    db: Session,
    *,
    start_dt: datetime,
    end_dt: datetime,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    classification: ApplicationCategory | None = None,
    search: str | None = None,
) -> list[WebsiteUsageLog]:
    stmt = (
        select(WebsiteUsageLog)
        .join(Employee, Employee.id == WebsiteUsageLog.employee_id)
        .where(
            WebsiteUsageLog.started_at >= start_dt,
            WebsiteUsageLog.started_at <= end_dt,
        )
        .options(
            selectinload(WebsiteUsageLog.employee).selectinload(Employee.department),
            selectinload(WebsiteUsageLog.website_domain),
        )
        .order_by(WebsiteUsageLog.started_at.desc())
    )
    if department_id is not None:
        stmt = stmt.where(Employee.department_id == department_id)
    if employee_id is not None:
        stmt = stmt.where(WebsiteUsageLog.employee_id == employee_id)
    if classification is not None:
        stmt = stmt.where(WebsiteUsageLog.category == classification)
    if search and search.strip():
        pat = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(WebsiteUsageLog.domain).like(pat),
                func.lower(WebsiteUsageLog.browser_name).like(pat),
            )
        )
    return list(db.scalars(stmt).all())


def build_applications_summary(
    db: Session,
    *,
    date_range: DateRangeFilter,
    start_date: date | None,
    end_date: date | None,
    department_id: uuid.UUID | None,
    employee_id: uuid.UUID | None,
) -> ApplicationSummaryResponse:
    start_dt, end_dt, s_day, e_day = resolve_date_bounds(date_range, start_date, end_date)
    logs = _query_app_logs(
        db,
        start_dt=start_dt,
        end_dt=end_dt,
        department_id=department_id,
        employee_id=employee_id,
    )
    totals = _compute_category_totals(logs)

    by_app: dict[str, list[ApplicationUsageLog]] = defaultdict(list)
    for r in logs:
        by_app[r.executable_name.lower()].append(r)

    top_name: str | None = None
    top_sec = 0
    for _, grp in by_app.items():
        dur = sum(
            merge_non_overlapping_seconds([(g.started_at, g.ended_at, g.duration_seconds) for g in grp if g.employee_id == emp_id])
            for emp_id in {g.employee_id for g in grp}
        )
        if dur > top_sec:
            top_sec = dur
            top_name = grp[0].application_name

    return ApplicationSummaryResponse(
        total_applications_detected=len(by_app),
        productive_seconds=totals["productive"],
        neutral_seconds=totals["neutral"],
        unproductive_seconds=totals["unproductive"],
        unclassified_seconds=totals["unclassified"],
        total_usage_seconds=totals["total"],
        productivity_percentage=totals["productivity_pct"],
        most_used_application=top_name,
        most_used_duration_seconds=top_sec,
        distribution=_build_distribution(totals),
        daily_trend=_build_daily_trend(logs, s_day, e_day),
        methodology_note=METHODOLOGY_NOTE,
    )


def list_applications_aggregated(
    db: Session,
    *,
    date_range: DateRangeFilter,
    start_date: date | None,
    end_date: date | None,
    department_id: uuid.UUID | None,
    employee_id: uuid.UUID | None,
    classification: ApplicationCategory | None,
    search: str | None,
    sort_order: str,
    page: int,
    page_size: int,
) -> ApplicationListResponse:
    start_dt, end_dt, _, _ = resolve_date_bounds(date_range, start_date, end_date)
    logs = _query_app_logs(
        db,
        start_dt=start_dt,
        end_dt=end_dt,
        department_id=department_id,
        employee_id=employee_id,
        classification=classification,
        search=search,
    )

    by_exe: dict[str, list[ApplicationUsageLog]] = defaultdict(list)
    for r in logs:
        by_exe[r.executable_name.lower()].append(r)

    items: list[ApplicationItemSummary] = []
    grand_total = 0
    raw_entries: list[dict[str, Any]] = []

    for exe, grp in by_exe.items():
        per_emp = defaultdict(list)
        cats: dict[ApplicationCategory, int] = defaultdict(int)
        last_used = ensure_utc(grp[0].ended_at) or datetime.now(UTC)
        app_id = grp[0].application_id
        app_name = grp[0].application_name
        cat_label = grp[0].application.category_label if grp[0].application else "General"

        for g in grp:
            per_emp[g.employee_id].append((g.started_at, g.ended_at, g.duration_seconds))
            cats[g.category] += max(0, g.duration_seconds)
            ended_u = ensure_utc(g.ended_at) or last_used
            if ended_u > last_used:
                last_used = ended_u
            if app_id is None and g.application_id is not None:
                app_id = g.application_id

        dur = sum(merge_non_overlapping_seconds(ivs) for ivs in per_emp.values())
        grand_total += dur
        dominant_cat = max(cats.items(), key=lambda kv: kv[1])[0]
        raw_entries.append(
            {
                "application_id": app_id,
                "application_name": app_name,
                "executable_name": exe,
                "category_label": cat_label,
                "classification": dominant_cat,
                "total_duration_seconds": dur,
                "employee_count": len(per_emp),
                "last_used_at": last_used,
            }
        )

    for entry in raw_entries:
        pct = round((entry["total_duration_seconds"] / grand_total) * 100.0, 1) if grand_total > 0 else 0.0
        items.append(ApplicationItemSummary(**entry, usage_percentage=pct))

    items.sort(key=lambda i: i.total_duration_seconds, reverse=(sort_order != "asc"))
    total = len(items)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    return ApplicationListResponse(
        items=items[offset : offset + page_size],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def list_application_usage_records(
    db: Session,
    *,
    date_range: DateRangeFilter,
    start_date: date | None,
    end_date: date | None,
    department_id: uuid.UUID | None,
    employee_id: uuid.UUID | None,
    classification: ApplicationCategory | None,
    search: str | None,
    page: int,
    page_size: int,
) -> ApplicationUsageListResponse:
    start_dt, end_dt, _, _ = resolve_date_bounds(date_range, start_date, end_date)
    logs = _query_app_logs(
        db,
        start_dt=start_dt,
        end_dt=end_dt,
        department_id=department_id,
        employee_id=employee_id,
        classification=classification,
        search=search,
    )
    total = len(logs)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    page_rows = logs[offset : offset + page_size]
    items = [
        ApplicationUsageTimelineRecord(
            id=r.id,
            employee_id=r.employee_id,
            employee_name=f"{r.employee.first_name} {r.employee.last_name}".strip(),
            employee_code=r.employee.employee_code,
            department_name=r.employee.department.name if r.employee.department else "Unassigned",
            work_session_id=r.work_session_id,
            application_id=r.application_id,
            application_name=r.application_name,
            executable_name=r.executable_name,
            process_id=r.process_id,
            category=r.category,
            started_at=ensure_utc(r.started_at) or datetime.now(UTC),
            ended_at=ensure_utc(r.ended_at) or datetime.now(UTC),
            duration_seconds=r.duration_seconds,
        )
        for r in page_rows
    ]
    return ApplicationUsageListResponse(
        items=items, total=total, page=page, page_size=page_size, total_pages=total_pages
    )


def get_application_detail(
    db: Session,
    application_id: uuid.UUID,
    *,
    date_range: DateRangeFilter,
    start_date: date | None,
    end_date: date | None,
) -> ApplicationDetailResponse:
    app = db.scalar(select(Application).where(Application.id == application_id))
    if app is None:
        raise NotFoundError("Application record not found.")

    start_dt, end_dt, s_day, e_day = resolve_date_bounds(date_range, start_date, end_date)
    logs = list(
        db.scalars(
            select(ApplicationUsageLog)
            .where(
                func.lower(ApplicationUsageLog.executable_name) == app.executable_name.lower(),
                ApplicationUsageLog.started_at >= start_dt,
                ApplicationUsageLog.started_at <= end_dt,
                ApplicationUsageLog.is_idle_excluded.is_(False),
            )
            .options(selectinload(ApplicationUsageLog.employee).selectinload(Employee.department))
        ).all()
    )

    per_emp: dict[uuid.UUID, list[ApplicationUsageLog]] = defaultdict(list)
    for r in logs:
        per_emp[r.employee_id].append(r)

    emp_items: list[ApplicationEmployeeBreakdown] = []
    total_dur = 0
    raw_emp = []
    for emp_id, grp in per_emp.items():
        dur = merge_non_overlapping_seconds([(g.started_at, g.ended_at, g.duration_seconds) for g in grp])
        total_dur += dur
        emp = grp[0].employee
        last_dt = max((ensure_utc(g.ended_at) or datetime.now(UTC)) for g in grp)
        raw_emp.append((emp_id, emp, dur, last_dt))

    for emp_id, emp, dur, last_dt in raw_emp:
        emp_items.append(
            ApplicationEmployeeBreakdown(
                employee_id=emp_id,
                employee_name=f"{emp.first_name} {emp.last_name}".strip(),
                employee_code=emp.employee_code,
                department_name=emp.department.name if emp.department else "Unassigned",
                duration_seconds=dur,
                percentage=round((dur / total_dur) * 100.0, 1) if total_dur > 0 else 0.0,
                last_used_at=last_dt,
            )
        )
    emp_items.sort(key=lambda x: x.duration_seconds, reverse=True)

    return ApplicationDetailResponse(
        application_id=app.id,
        application_name=app.name,
        executable_name=app.executable_name,
        category_label=app.category_label,
        classification=app.default_productivity,
        description=app.description,
        total_duration_seconds=total_dur,
        employee_count=len(emp_items),
        daily_trend=_build_daily_trend(logs, s_day, e_day),
        employees=emp_items,
    )


def get_employee_application_usage(
    db: Session,
    employee_id: uuid.UUID,
    *,
    date_range: DateRangeFilter,
    start_date: date | None,
    end_date: date | None,
) -> EmployeeApplicationUsageResponse:
    emp = db.scalar(
        select(Employee)
        .where(Employee.id == employee_id)
        .options(selectinload(Employee.department))
    )
    if emp is None:
        raise NotFoundError("Employee not found.")

    start_dt, end_dt, s_day, e_day = resolve_date_bounds(date_range, start_date, end_date)
    logs = _query_app_logs(db, start_dt=start_dt, end_dt=end_dt, employee_id=employee_id)
    totals = _compute_category_totals(logs)
    dept_name = emp.department.name if emp.department else "Unassigned"
    emp_name = f"{emp.first_name} {emp.last_name}".strip()

    timeline = [
        ApplicationUsageTimelineRecord(
            id=r.id,
            employee_id=emp.id,
            employee_name=emp_name,
            employee_code=emp.employee_code,
            department_name=dept_name,
            work_session_id=r.work_session_id,
            application_id=r.application_id,
            application_name=r.application_name,
            executable_name=r.executable_name,
            process_id=r.process_id,
            category=r.category,
            started_at=ensure_utc(r.started_at) or datetime.now(UTC),
            ended_at=ensure_utc(r.ended_at) or datetime.now(UTC),
            duration_seconds=r.duration_seconds,
        )
        for r in logs
    ]

    return EmployeeApplicationUsageResponse(
        employee_id=emp.id,
        employee_name=emp_name,
        employee_code=emp.employee_code,
        department_name=dept_name,
        start_date=s_day.isoformat(),
        end_date=e_day.isoformat(),
        total_usage_seconds=totals["total"],
        productive_seconds=totals["productive"],
        neutral_seconds=totals["neutral"],
        unproductive_seconds=totals["unproductive"],
        unclassified_seconds=totals["unclassified"],
        productivity_percentage=totals["productivity_pct"],
        timeline=timeline,
    )


def get_department_usage_analytics(
    db: Session,
    *,
    date_range: DateRangeFilter,
    start_date: date | None,
    end_date: date | None,
) -> DepartmentUsageAnalyticsResponse:
    start_dt, end_dt, _, _ = resolve_date_bounds(date_range, start_date, end_date)
    depts = list(db.scalars(select(Department).order_by(Department.name.asc())).all())
    logs = _query_app_logs(db, start_dt=start_dt, end_dt=end_dt)

    by_dept: dict[uuid.UUID, list[ApplicationUsageLog]] = defaultdict(list)
    for r in logs:
        if r.employee and r.employee.department_id:
            by_dept[r.employee.department_id].append(r)

    emp_counts = dict(
        db.execute(
            select(Employee.department_id, func.count(Employee.id)).group_by(Employee.department_id)
        ).all()
    )

    items: list[DepartmentUsageAnalyticsItem] = []
    all_totals = _compute_category_totals(logs)
    for d in depts:
        d_logs = by_dept.get(d.id, [])
        tots = _compute_category_totals(d_logs)
        items.append(
            DepartmentUsageAnalyticsItem(
                department_id=d.id,
                department_name=d.name,
                employee_count=int(emp_counts.get(d.id, 0) or 0),
                productive_seconds=tots["productive"],
                neutral_seconds=tots["neutral"],
                unproductive_seconds=tots["unproductive"],
                unclassified_seconds=tots["unclassified"],
                total_usage_seconds=tots["total"],
                productivity_percentage=tots["productivity_pct"],
            )
        )

    items.sort(key=lambda x: x.total_usage_seconds, reverse=True)
    return DepartmentUsageAnalyticsResponse(
        items=items,
        total_usage_seconds=all_totals["total"],
        overall_productivity_percentage=all_totals["productivity_pct"],
    )


# --- Classification CRUD & History ---


def list_application_classifications(
    db: Session, *, search: str | None = None
) -> list[ApplicationClassificationRead]:
    stmt = (
        select(ApplicationClassification)
        .options(selectinload(ApplicationClassification.department))
        .order_by(ApplicationClassification.updated_at.desc())
    )
    if search and search.strip():
        pat = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(ApplicationClassification.application_name).like(pat),
                func.lower(ApplicationClassification.executable_name).like(pat),
            )
        )
    rows = list(db.scalars(stmt).all())
    return [
        ApplicationClassificationRead(
            id=r.id,
            application_id=r.application_id,
            executable_name=r.executable_name,
            application_name=r.application_name,
            department_id=r.department_id,
            department_name=r.department.name if r.department else None,
            category_label=r.category_label,
            productivity=r.productivity,
            description=r.description,
            is_active=r.is_active,
            updated_at=ensure_utc(r.updated_at) or datetime.now(UTC),
        )
        for r in rows
    ]


def _reclassify_existing_app_logs(
    db: Session,
    *,
    executable_name: str,
    department_id: uuid.UUID | None,
    productivity: ApplicationCategory,
) -> None:
    exe_lower = executable_name.lower()
    if department_id is not None:
        emp_ids = list(
            db.scalars(select(Employee.id).where(Employee.department_id == department_id)).all()
        )
        if not emp_ids:
            return
        rows = list(
            db.scalars(
                select(ApplicationUsageLog).where(
                    func.lower(ApplicationUsageLog.executable_name) == exe_lower,
                    ApplicationUsageLog.employee_id.in_(emp_ids),
                )
            ).all()
        )
    else:
        rows = list(
            db.scalars(
                select(ApplicationUsageLog).where(
                    func.lower(ApplicationUsageLog.executable_name) == exe_lower
                )
            ).all()
        )
    for row in rows:
        row.category = productivity


def create_application_classification(
    db: Session,
    payload: ApplicationClassificationCreateRequest,
    *,
    user_id: uuid.UUID,
) -> ApplicationClassificationRead:
    now = datetime.now(UTC)
    exe_lower = payload.executable_name.strip().lower()
    if payload.department_id is not None:
        dept = db.scalar(select(Department).where(Department.id == payload.department_id))
        if dept is None:
            raise NotFoundError("Target department not found.")

    app = get_or_create_application(
        db,
        name=payload.application_name,
        executable_name=exe_lower,
        default_productivity=payload.productivity,
        category_label=payload.category_label,
    )

    dup_stmt = select(ApplicationClassification).where(
        func.lower(ApplicationClassification.executable_name) == exe_lower
    )
    if payload.department_id is None:
        dup_stmt = dup_stmt.where(ApplicationClassification.department_id.is_(None))
    else:
        dup_stmt = dup_stmt.where(ApplicationClassification.department_id == payload.department_id)
    existing = db.scalar(dup_stmt)
    if existing is not None:
        raise ConflictError(
            "A classification rule already exists for this application and scope."
        )

    rule = ApplicationClassification(
        application_id=app.id,
        executable_name=exe_lower,
        application_name=payload.application_name.strip(),
        department_id=payload.department_id,
        category_label=payload.category_label.strip(),
        productivity=payload.productivity,
        description=payload.description.strip() if payload.description else None,
        updated_by_user_id=user_id,
        is_active=True,
    )
    db.add(rule)
    db.flush()

    if payload.department_id is None:
        app.default_productivity = payload.productivity
        app.category_label = payload.category_label.strip()
        if payload.description is not None:
            app.description = payload.description.strip()

    db.add(
        ClassificationHistory(
            target_type=ClassificationTargetType.APPLICATION,
            target_key=exe_lower,
            application_id=app.id,
            department_id=payload.department_id,
            previous_category=None,
            new_category=payload.productivity,
            reason=payload.reason.strip() if payload.reason else "Initial classification created",
            changed_by_user_id=user_id,
            changed_at=now,
        )
    )
    _reclassify_existing_app_logs(
        db,
        executable_name=exe_lower,
        department_id=payload.department_id,
        productivity=payload.productivity,
    )
    db.commit()
    db.refresh(rule)
    dept_obj = db.scalar(select(Department).where(Department.id == rule.department_id)) if rule.department_id else None
    return ApplicationClassificationRead(
        id=rule.id,
        application_id=rule.application_id,
        executable_name=rule.executable_name,
        application_name=rule.application_name,
        department_id=rule.department_id,
        department_name=dept_obj.name if dept_obj else None,
        category_label=rule.category_label,
        productivity=rule.productivity,
        description=rule.description,
        is_active=rule.is_active,
        updated_at=ensure_utc(rule.updated_at) or now,
    )


def update_application_classification(
    db: Session,
    classification_id: uuid.UUID,
    payload: ApplicationClassificationUpdateRequest,
    *,
    user_id: uuid.UUID,
) -> ApplicationClassificationRead:
    now = datetime.now(UTC)
    rule = db.scalar(
        select(ApplicationClassification)
        .where(ApplicationClassification.id == classification_id)
        .options(
            selectinload(ApplicationClassification.department),
            selectinload(ApplicationClassification.application),
        )
    )
    if rule is None:
        raise NotFoundError("Application classification rule not found.")

    prev_cat = rule.productivity
    if payload.application_name is not None:
        rule.application_name = payload.application_name.strip()
    if payload.category_label is not None:
        rule.category_label = payload.category_label.strip()
    if payload.productivity is not None:
        rule.productivity = payload.productivity
    if payload.description is not None:
        rule.description = payload.description.strip() or None
    if payload.is_active is not None:
        rule.is_active = payload.is_active
    rule.updated_by_user_id = user_id

    if rule.department_id is None and rule.application is not None:
        rule.application.default_productivity = rule.productivity
        rule.application.category_label = rule.category_label

    if payload.productivity is not None and payload.productivity != prev_cat:
        db.add(
            ClassificationHistory(
                target_type=ClassificationTargetType.APPLICATION,
                target_key=rule.executable_name,
                application_id=rule.application_id,
                department_id=rule.department_id,
                previous_category=prev_cat,
                new_category=rule.productivity,
                reason=payload.reason.strip() if payload.reason else "Classification updated",
                changed_by_user_id=user_id,
                changed_at=now,
            )
        )
        _reclassify_existing_app_logs(
            db,
            executable_name=rule.executable_name,
            department_id=rule.department_id,
            productivity=rule.productivity,
        )

    db.commit()
    db.refresh(rule)
    return ApplicationClassificationRead(
        id=rule.id,
        application_id=rule.application_id,
        executable_name=rule.executable_name,
        application_name=rule.application_name,
        department_id=rule.department_id,
        department_name=rule.department.name if rule.department else None,
        category_label=rule.category_label,
        productivity=rule.productivity,
        description=rule.description,
        is_active=rule.is_active,
        updated_at=ensure_utc(rule.updated_at) or now,
    )


def list_classification_history(
    db: Session,
    *,
    target_type: ClassificationTargetType | None = None,
    limit: int = 50,
) -> list[ClassificationHistoryRead]:
    stmt = (
        select(ClassificationHistory)
        .options(selectinload(ClassificationHistory.department))
        .order_by(ClassificationHistory.changed_at.desc())
        .limit(limit)
    )
    if target_type is not None:
        stmt = stmt.where(ClassificationHistory.target_type == target_type)
    rows = list(db.scalars(stmt).all())
    return [
        ClassificationHistoryRead(
            id=r.id,
            target_type=r.target_type,
            target_key=r.target_key,
            department_id=r.department_id,
            department_name=r.department.name if r.department else None,
            previous_category=r.previous_category,
            new_category=r.new_category,
            reason=r.reason,
            changed_at=ensure_utc(r.changed_at) or datetime.now(UTC),
        )
        for r in rows
    ]


# --- Websites Analytics & Classification ---


def build_websites_summary(
    db: Session,
    *,
    date_range: DateRangeFilter,
    start_date: date | None,
    end_date: date | None,
    department_id: uuid.UUID | None,
    employee_id: uuid.UUID | None,
) -> WebsiteSummaryResponse:
    start_dt, end_dt, s_day, e_day = resolve_date_bounds(date_range, start_date, end_date)
    logs = _query_website_logs(
        db,
        start_dt=start_dt,
        end_dt=end_dt,
        department_id=department_id,
        employee_id=employee_id,
    )
    totals = _compute_category_totals(logs)

    by_dom: dict[str, list[WebsiteUsageLog]] = defaultdict(list)
    for r in logs:
        by_dom[r.domain.lower()].append(r)

    top_dom: str | None = None
    top_sec = 0
    for dom, grp in by_dom.items():
        dur = sum(
            merge_non_overlapping_seconds([(g.started_at, g.ended_at, g.duration_seconds) for g in grp if g.employee_id == emp_id])
            for emp_id in {g.employee_id for g in grp}
        )
        if dur > top_sec:
            top_sec = dur
            top_dom = dom

    return WebsiteSummaryResponse(
        total_domains_detected=len(by_dom),
        total_website_seconds=totals["total"],
        productive_seconds=totals["productive"],
        neutral_seconds=totals["neutral"],
        unproductive_seconds=totals["unproductive"],
        unclassified_seconds=totals["unclassified"],
        productivity_percentage=totals["productivity_pct"],
        most_visited_domain=top_dom,
        most_visited_duration_seconds=top_sec,
        distribution=_build_distribution(totals),
        daily_trend=_build_daily_trend(logs, s_day, e_day),
    )


def list_websites_aggregated(
    db: Session,
    *,
    date_range: DateRangeFilter,
    start_date: date | None,
    end_date: date | None,
    department_id: uuid.UUID | None,
    employee_id: uuid.UUID | None,
    classification: ApplicationCategory | None,
    search: str | None,
    sort_order: str,
    page: int,
    page_size: int,
) -> WebsiteListResponse:
    start_dt, end_dt, _, _ = resolve_date_bounds(date_range, start_date, end_date)
    logs = _query_website_logs(
        db,
        start_dt=start_dt,
        end_dt=end_dt,
        department_id=department_id,
        employee_id=employee_id,
        classification=classification,
        search=search,
    )

    by_dom: dict[str, list[WebsiteUsageLog]] = defaultdict(list)
    for r in logs:
        by_dom[r.domain.lower()].append(r)

    raw_entries: list[dict[str, Any]] = []
    grand_total = 0
    for dom, grp in by_dom.items():
        per_emp = defaultdict(list)
        browsers: set[str] = set()
        cats: dict[ApplicationCategory, int] = defaultdict(int)
        last_used = ensure_utc(grp[0].ended_at) or datetime.now(UTC)
        dom_id = grp[0].website_domain_id
        cat_label = grp[0].website_domain.category_label if grp[0].website_domain else "Web"
        for g in grp:
            per_emp[g.employee_id].append((g.started_at, g.ended_at, g.duration_seconds))
            browsers.add(g.browser_name)
            cats[g.category] += max(0, g.duration_seconds)
            ended_u = ensure_utc(g.ended_at) or last_used
            if ended_u > last_used:
                last_used = ended_u
            if dom_id is None and g.website_domain_id is not None:
                dom_id = g.website_domain_id

        dur = sum(merge_non_overlapping_seconds(ivs) for ivs in per_emp.values())
        grand_total += dur
        dominant_cat = max(cats.items(), key=lambda kv: kv[1])[0]
        raw_entries.append(
            {
                "website_domain_id": dom_id,
                "domain": dom,
                "browser_names": sorted(browsers),
                "category_label": cat_label,
                "classification": dominant_cat,
                "total_duration_seconds": dur,
                "employee_count": len(per_emp),
                "last_used_at": last_used,
            }
        )

    items = [
        WebsiteItemSummary(
            **e,
            usage_percentage=round((e["total_duration_seconds"] / grand_total) * 100.0, 1)
            if grand_total > 0
            else 0.0,
        )
        for e in raw_entries
    ]
    items.sort(key=lambda i: i.total_duration_seconds, reverse=(sort_order != "asc"))
    total = len(items)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    return WebsiteListResponse(
        items=items[offset : offset + page_size],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def list_website_usage_records(
    db: Session,
    *,
    date_range: DateRangeFilter,
    start_date: date | None,
    end_date: date | None,
    department_id: uuid.UUID | None,
    employee_id: uuid.UUID | None,
    classification: ApplicationCategory | None,
    search: str | None,
    page: int,
    page_size: int,
) -> WebsiteUsageListResponse:
    start_dt, end_dt, _, _ = resolve_date_bounds(date_range, start_date, end_date)
    logs = _query_website_logs(
        db,
        start_dt=start_dt,
        end_dt=end_dt,
        department_id=department_id,
        employee_id=employee_id,
        classification=classification,
        search=search,
    )
    total = len(logs)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    page_rows = logs[offset : offset + page_size]
    items = [
        WebsiteUsageTimelineRecord(
            id=r.id,
            employee_id=r.employee_id,
            employee_name=f"{r.employee.first_name} {r.employee.last_name}".strip(),
            employee_code=r.employee.employee_code,
            department_name=r.employee.department.name if r.employee.department else "Unassigned",
            work_session_id=r.work_session_id,
            domain=r.domain,
            browser_name=r.browser_name,
            browser_executable=r.browser_executable,
            category=r.category,
            started_at=ensure_utc(r.started_at) or datetime.now(UTC),
            ended_at=ensure_utc(r.ended_at) or datetime.now(UTC),
            duration_seconds=r.duration_seconds,
        )
        for r in page_rows
    ]
    return WebsiteUsageListResponse(
        items=items, total=total, page=page, page_size=page_size, total_pages=total_pages
    )


def get_employee_website_usage(
    db: Session,
    employee_id: uuid.UUID,
    *,
    date_range: DateRangeFilter,
    start_date: date | None,
    end_date: date | None,
) -> EmployeeWebsiteUsageResponse:
    emp = db.scalar(
        select(Employee)
        .where(Employee.id == employee_id)
        .options(selectinload(Employee.department))
    )
    if emp is None:
        raise NotFoundError("Employee not found.")

    start_dt, end_dt, s_day, e_day = resolve_date_bounds(date_range, start_date, end_date)
    logs = _query_website_logs(db, start_dt=start_dt, end_dt=end_dt, employee_id=employee_id)
    totals = _compute_category_totals(logs)
    dept_name = emp.department.name if emp.department else "Unassigned"
    emp_name = f"{emp.first_name} {emp.last_name}".strip()

    timeline = [
        WebsiteUsageTimelineRecord(
            id=r.id,
            employee_id=emp.id,
            employee_name=emp_name,
            employee_code=emp.employee_code,
            department_name=dept_name,
            work_session_id=r.work_session_id,
            domain=r.domain,
            browser_name=r.browser_name,
            browser_executable=r.browser_executable,
            category=r.category,
            started_at=ensure_utc(r.started_at) or datetime.now(UTC),
            ended_at=ensure_utc(r.ended_at) or datetime.now(UTC),
            duration_seconds=r.duration_seconds,
        )
        for r in logs
    ]
    return EmployeeWebsiteUsageResponse(
        employee_id=emp.id,
        employee_name=emp_name,
        employee_code=emp.employee_code,
        department_name=dept_name,
        start_date=s_day.isoformat(),
        end_date=e_day.isoformat(),
        total_website_seconds=totals["total"],
        productive_seconds=totals["productive"],
        neutral_seconds=totals["neutral"],
        unproductive_seconds=totals["unproductive"],
        productivity_percentage=totals["productivity_pct"],
        timeline=timeline,
    )


def list_website_classifications(
    db: Session, *, search: str | None = None
) -> list[WebsiteClassificationRead]:
    stmt = (
        select(WebsiteClassification)
        .options(selectinload(WebsiteClassification.department))
        .order_by(WebsiteClassification.updated_at.desc())
    )
    if search and search.strip():
        pat = f"%{search.strip().lower()}%"
        stmt = stmt.where(func.lower(WebsiteClassification.domain).like(pat))
    rows = list(db.scalars(stmt).all())
    return [
        WebsiteClassificationRead(
            id=r.id,
            website_domain_id=r.website_domain_id,
            domain=r.domain,
            department_id=r.department_id,
            department_name=r.department.name if r.department else None,
            category_label=r.category_label,
            productivity=r.productivity,
            description=r.description,
            is_active=r.is_active,
            updated_at=ensure_utc(r.updated_at) or datetime.now(UTC),
        )
        for r in rows
    ]


def _reclassify_existing_website_logs(
    db: Session,
    *,
    domain: str,
    department_id: uuid.UUID | None,
    productivity: ApplicationCategory,
) -> None:
    clean = sanitize_domain(domain)
    if department_id is not None:
        emp_ids = list(
            db.scalars(select(Employee.id).where(Employee.department_id == department_id)).all()
        )
        if not emp_ids:
            return
        rows = list(
            db.scalars(
                select(WebsiteUsageLog).where(
                    func.lower(WebsiteUsageLog.domain) == clean,
                    WebsiteUsageLog.employee_id.in_(emp_ids),
                )
            ).all()
        )
    else:
        rows = list(
            db.scalars(
                select(WebsiteUsageLog).where(func.lower(WebsiteUsageLog.domain) == clean)
            ).all()
        )
    for row in rows:
        row.category = productivity


def create_website_classification(
    db: Session,
    payload: WebsiteClassificationCreateRequest,
    *,
    user_id: uuid.UUID,
) -> WebsiteClassificationRead:
    now = datetime.now(UTC)
    clean_dom = sanitize_domain(payload.domain)
    if payload.department_id is not None:
        dept = db.scalar(select(Department).where(Department.id == payload.department_id))
        if dept is None:
            raise NotFoundError("Target department not found.")

    dom_obj = get_or_create_website_domain(
        db,
        domain=clean_dom,
        default_productivity=payload.productivity,
        category_label=payload.category_label,
    )

    dup_stmt = select(WebsiteClassification).where(
        func.lower(WebsiteClassification.domain) == clean_dom
    )
    if payload.department_id is None:
        dup_stmt = dup_stmt.where(WebsiteClassification.department_id.is_(None))
    else:
        dup_stmt = dup_stmt.where(WebsiteClassification.department_id == payload.department_id)
    if db.scalar(dup_stmt) is not None:
        raise ConflictError("A classification rule already exists for this domain and scope.")

    rule = WebsiteClassification(
        website_domain_id=dom_obj.id,
        domain=clean_dom,
        department_id=payload.department_id,
        category_label=payload.category_label.strip(),
        productivity=payload.productivity,
        description=payload.description.strip() if payload.description else None,
        updated_by_user_id=user_id,
        is_active=True,
    )
    db.add(rule)
    db.flush()

    if payload.department_id is None:
        dom_obj.default_productivity = payload.productivity
        dom_obj.category_label = payload.category_label.strip()
        if payload.description is not None:
            dom_obj.description = payload.description.strip()

    db.add(
        ClassificationHistory(
            target_type=ClassificationTargetType.WEBSITE,
            target_key=clean_dom,
            website_domain_id=dom_obj.id,
            department_id=payload.department_id,
            previous_category=None,
            new_category=payload.productivity,
            reason=payload.reason.strip() if payload.reason else "Initial domain classification",
            changed_by_user_id=user_id,
            changed_at=now,
        )
    )
    _reclassify_existing_website_logs(
        db,
        domain=clean_dom,
        department_id=payload.department_id,
        productivity=payload.productivity,
    )
    db.commit()
    db.refresh(rule)
    dept_obj = db.scalar(select(Department).where(Department.id == rule.department_id)) if rule.department_id else None
    return WebsiteClassificationRead(
        id=rule.id,
        website_domain_id=rule.website_domain_id,
        domain=rule.domain,
        department_id=rule.department_id,
        department_name=dept_obj.name if dept_obj else None,
        category_label=rule.category_label,
        productivity=rule.productivity,
        description=rule.description,
        is_active=rule.is_active,
        updated_at=ensure_utc(rule.updated_at) or now,
    )


def update_website_classification(
    db: Session,
    classification_id: uuid.UUID,
    payload: WebsiteClassificationUpdateRequest,
    *,
    user_id: uuid.UUID,
) -> WebsiteClassificationRead:
    now = datetime.now(UTC)
    rule = db.scalar(
        select(WebsiteClassification)
        .where(WebsiteClassification.id == classification_id)
        .options(
            selectinload(WebsiteClassification.department),
            selectinload(WebsiteClassification.website_domain),
        )
    )
    if rule is None:
        raise NotFoundError("Website classification rule not found.")

    prev_cat = rule.productivity
    if payload.category_label is not None:
        rule.category_label = payload.category_label.strip()
    if payload.productivity is not None:
        rule.productivity = payload.productivity
    if payload.description is not None:
        rule.description = payload.description.strip() or None
    if payload.is_active is not None:
        rule.is_active = payload.is_active
    rule.updated_by_user_id = user_id

    if rule.department_id is None and rule.website_domain is not None:
        rule.website_domain.default_productivity = rule.productivity
        rule.website_domain.category_label = rule.category_label

    if payload.productivity is not None and payload.productivity != prev_cat:
        db.add(
            ClassificationHistory(
                target_type=ClassificationTargetType.WEBSITE,
                target_key=rule.domain,
                website_domain_id=rule.website_domain_id,
                department_id=rule.department_id,
                previous_category=prev_cat,
                new_category=rule.productivity,
                reason=payload.reason.strip() if payload.reason else "Domain classification updated",
                changed_by_user_id=user_id,
                changed_at=now,
            )
        )
        _reclassify_existing_website_logs(
            db,
            domain=rule.domain,
            department_id=rule.department_id,
            productivity=rule.productivity,
        )

    db.commit()
    db.refresh(rule)
    return WebsiteClassificationRead(
        id=rule.id,
        website_domain_id=rule.website_domain_id,
        domain=rule.domain,
        department_id=rule.department_id,
        department_name=rule.department.name if rule.department else None,
        category_label=rule.category_label,
        productivity=rule.productivity,
        description=rule.description,
        is_active=rule.is_active,
        updated_at=ensure_utc(rule.updated_at) or now,
    )
