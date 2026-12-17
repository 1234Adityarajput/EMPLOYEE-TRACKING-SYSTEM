import csv
import io
import math
import os
import smtplib
import uuid
from datetime import UTC, date, datetime, time, timedelta
from email.message import EmailMessage
from pathlib import Path
from typing import Any

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.shapes import Drawing
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas as rl_canvas
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.core.exceptions import AppException, AuthorizationError, NotFoundError
from app.models.analytics_reporting import (
    DeliveryStatus,
    GeneratedReport,
    ReportAuditLog,
    ReportCategory,
    ReportDelivery,
    ReportFormat,
    ReportStatus,
    ScheduledReport,
    ScheduleFrequency,
)
from app.models.user import User, UserRole
from app.schemas.analytics_reporting import (
    AnalyticsDatePreset,
    GeneratedReportListResponse,
    GeneratedReportRead,
    ReportAuditLogRead,
    ReportBuilderRequest,
    ReportDeliveryRead,
    ReportPreviewResponse,
    ScheduledReportCreateRequest,
    ScheduledReportListResponse,
    ScheduledReportRead,
    ScheduledReportUpdateRequest,
)
from app.services.productivity_engine import (
    AccessScope,
    assert_org_or_manager_access,
    build_active_idle_report,
    build_analytics_overview,
    build_application_usage_report,
    build_attendance_report,
    build_breaks_report,
    build_department_analytics_list,
    build_employee_analytics_list,
    build_projects_performance_report,
    build_tasks_performance_report,
    build_website_usage_report,
    build_working_hours_report,
    resolve_access_scope,
    resolve_analytics_date_bounds,
)


def get_reports_storage_root() -> Path:
    configured = os.getenv("WORKFORCE360_UPLOAD_DIR")
    if configured:
        root = Path(configured) / "reports"
    else:
        root = Path(__file__).resolve().parents[3] / "uploads" / "reports"
    root.mkdir(parents=True, exist_ok=True)
    return root


def safe_resolve_report_path(storage_key: str) -> Path:
    root = get_reports_storage_root().resolve()
    target = (root / storage_key).resolve()
    if not target.is_relative_to(root):
        raise AuthorizationError("Invalid report storage key.")
    return target


def record_report_audit(
    db: Session,
    *,
    actor: User | None,
    action: str,
    report_id: uuid.UUID | None = None,
    scheduled_report_id: uuid.UUID | None = None,
    details: str | None = None,
) -> None:
    db.add(
        ReportAuditLog(
            report_id=report_id,
            scheduled_report_id=scheduled_report_id,
            actor_user_id=actor.id if actor else None,
            actor_email=actor.email if actor else "system@workforce360.local",
            action=action[:60],
            details=details[:400] if details else None,
            occurred_at=datetime.now(UTC),
        )
    )


def _normalize_row_dicts(
    raw_rows: list[Any], selected_metrics: list[str]
) -> tuple[list[str], list[dict[str, Any]]]:
    dict_rows: list[dict[str, Any]] = []
    for r in raw_rows:
        if hasattr(r, "model_dump"):
            d = r.model_dump()
        elif isinstance(r, dict):
            d = dict(r)
        else:
            continue
        clean: dict[str, Any] = {}
        for k, v in d.items():
            if k in ("employee_id", "department_id", "project_id", "id", "task_id"):
                continue
            if isinstance(v, (datetime, date)):
                clean[k] = v.isoformat()
            elif isinstance(v, uuid.UUID):
                clean[k] = str(v)
            else:
                clean[k] = v
        dict_rows.append(clean)

    if not dict_rows:
        return [], []

    all_cols = list(dict_rows[0].keys())
    if selected_metrics:
        # Always retain identity columns if present + requested metrics
        identity = [
            c for c in ("employee_code", "employee_name", "department_name", "project_name", "period_label", "application_name", "domain")
            if c in all_cols
        ]
        chosen = [c for c in all_cols if c in identity or c in selected_metrics]
        if not chosen:
            chosen = all_cols
    else:
        chosen = all_cols

    filtered_rows = [{c: row.get(c) for c in chosen} for row in dict_rows]
    return chosen, filtered_rows


def _sort_rows(
    rows: list[dict[str, Any]], sort_by: str, sort_order: str
) -> list[dict[str, Any]]:
    if not rows or not sort_by or sort_by == "default" or sort_by not in rows[0]:
        return rows
    rev = sort_order == "desc"
    return sorted(
        rows,
        key=lambda r: (
            r.get(sort_by) is None,
            r.get(sort_by) if r.get(sort_by) is not None else "",
        ),
        reverse=rev,
    )


def _build_report_dataset(
    db: Session,
    scope: AccessScope,
    req: ReportBuilderRequest,
) -> tuple[date, date, dict[str, Any], list[str], list[dict[str, Any]], list[tuple[str, float]]]:
    """Assemble dataset, summary KPIs, and optional chart series for any ReportCategory."""
    assert_org_or_manager_access(scope)

    # Validate selected IDs against RBAC scope
    dept_id = req.department_ids[0] if len(req.department_ids) == 1 else None
    emp_id = req.employee_ids[0] if len(req.employee_ids) == 1 else None
    proj_id = req.project_ids[0] if len(req.project_ids) == 1 else None

    _, _, s_day, e_day, _, _ = resolve_analytics_date_bounds(
        req.date_range, req.start_date, req.end_date, timezone_name=req.timezone
    )

    cat = req.report_category
    summary_kpis: dict[str, Any] = {}
    raw_rows: list[Any] = []
    chart_points: list[tuple[str, float]] = []

    if cat == ReportCategory.WORKING_HOURS:
        rep = build_working_hours_report(
            db,
            scope,
            date_range=req.date_range,
            start_date=req.start_date,
            end_date=req.end_date,
            department_id=dept_id,
            employee_id=emp_id,
            grouping=req.grouping if req.grouping in ("employee", "department", "daily", "weekly", "monthly") else "employee",
            timezone_name=req.timezone,
            page=1,
            page_size=500,
        )
        summary_kpis = rep.summary
        raw_rows = rep.items
        chart_points = [(r.employee_name[:14], float(r.total_tracked_hours)) for r in rep.items[:10]]
    elif cat == ReportCategory.ACTIVE_IDLE:
        rep = build_active_idle_report(
            db,
            scope,
            date_range=req.date_range,
            start_date=req.start_date,
            end_date=req.end_date,
            department_id=dept_id,
            employee_id=emp_id,
            timezone_name=req.timezone,
            page=1,
            page_size=500,
        )
        summary_kpis = rep.summary
        raw_rows = rep.items
        chart_points = [(r.employee_name[:14], float(r.active_hours)) for r in rep.items[:10]]
    elif cat == ReportCategory.BREAK_MANAGEMENT:
        rep = build_breaks_report(
            db,
            scope,
            date_range=req.date_range,
            start_date=req.start_date,
            end_date=req.end_date,
            department_id=dept_id,
            employee_id=emp_id,
            timezone_name=req.timezone,
            page=1,
            page_size=500,
        )
        summary_kpis = rep.summary
        raw_rows = rep.items
        chart_points = [(b["break_type"], float(b["total_minutes"])) for b in rep.by_type]
    elif cat == ReportCategory.ATTENDANCE:
        rep = build_attendance_report(
            db,
            scope,
            date_range=req.date_range,
            start_date=req.start_date,
            end_date=req.end_date,
            department_id=dept_id,
            employee_id=emp_id,
            timezone_name=req.timezone,
            page=1,
            page_size=500,
        )
        summary_kpis = rep.summary
        raw_rows = rep.items
        chart_points = [(r.employee_name[:14], float(r.attendance_percentage or 0.0)) for r in rep.items[:10]]
    elif cat == ReportCategory.APPLICATION_USAGE:
        rep = build_application_usage_report(
            db,
            scope,
            date_range=req.date_range,
            start_date=req.start_date,
            end_date=req.end_date,
            department_id=dept_id,
            employee_id=emp_id,
            timezone_name=req.timezone,
            page=1,
            page_size=500,
        )
        summary_kpis = rep.summary
        raw_rows = rep.most_used_applications if req.grouping == "application" else rep.employee_usage
        chart_points = [(r["application_name"][:14], float(r["duration_hours"])) for r in rep.most_used_applications[:10]]
    elif cat == ReportCategory.WEBSITE_USAGE:
        rep = build_website_usage_report(
            db,
            scope,
            date_range=req.date_range,
            start_date=req.start_date,
            end_date=req.end_date,
            department_id=dept_id,
            employee_id=emp_id,
            timezone_name=req.timezone,
            page=1,
            page_size=500,
        )
        summary_kpis = rep.summary
        raw_rows = rep.most_used_domains if req.grouping == "domain" else rep.employee_usage
        chart_points = [(r["domain"][:14], float(r["duration_hours"])) for r in rep.most_used_domains[:10]]
    elif cat == ReportCategory.TASK_PERFORMANCE:
        rep = build_tasks_performance_report(
            db,
            scope,
            date_range=req.date_range,
            start_date=req.start_date,
            end_date=req.end_date,
            department_id=dept_id,
            employee_id=emp_id,
            project_id=proj_id,
            timezone_name=req.timezone,
            page=1,
            page_size=500,
        )
        summary_kpis = rep.summary
        raw_rows = rep.department_tasks if req.grouping == "department" else rep.employee_tasks
        chart_points = [(r["employee_name"][:14], float(r["completed"])) for r in rep.employee_tasks[:10]]
    elif cat == ReportCategory.PROJECT_PERFORMANCE:
        rep = build_projects_performance_report(
            db,
            scope,
            date_range=req.date_range,
            start_date=req.start_date,
            end_date=req.end_date,
            department_id=dept_id,
            project_id=proj_id,
            timezone_name=req.timezone,
            page=1,
            page_size=500,
        )
        summary_kpis = rep.summary
        raw_rows = rep.projects
        chart_points = [(r["project_name"][:14], float(r["completion_percentage"])) for r in rep.projects[:10]]
    elif cat == ReportCategory.DEPARTMENT_ANALYTICS:
        rep = build_department_analytics_list(
            db,
            scope,
            date_range=req.date_range,
            start_date=req.start_date,
            end_date=req.end_date,
            timezone_name=req.timezone,
        )
        summary_kpis = {
            "total_departments": rep.total,
            "total_working_hours": round(sum(d.total_working_hours for d in rep.items), 2),
            "total_active_hours": round(sum(d.active_hours for d in rep.items), 2),
            "total_tasks_completed": sum(d.tasks_completed for d in rep.items),
        }
        raw_rows = rep.items
        chart_points = [(d.department_name[:14], float(d.total_working_hours)) for d in rep.items[:10]]
    else:  # PRODUCTIVITY_ANALYTICS
        ov = build_analytics_overview(
            db,
            scope,
            date_range=req.date_range,
            start_date=req.start_date,
            end_date=req.end_date,
            department_id=dept_id,
            employee_id=emp_id,
            project_id=proj_id,
            timezone_name=req.timezone,
        )
        summary_kpis = {k.key: k.formatted_value for k in ov.kpis}
        emp_list = build_employee_analytics_list(
            db,
            scope,
            date_range=req.date_range,
            start_date=req.start_date,
            end_date=req.end_date,
            department_id=dept_id,
            employee_id=emp_id,
            project_id=proj_id,
            timezone_name=req.timezone,
            page=1,
            page_size=500,
        )
        raw_rows = emp_list.items
        chart_points = [(d.department_name[:14], float(d.productivity_percentage or 0.0)) for d in ov.department_comparisons[:10]]

    # Apply multi-ID filtering if caller passed >1 employee_ids or department_ids
    if len(req.employee_ids) > 1:
        emp_id_strs = {str(eid) for eid in req.employee_ids}
        raw_rows = [
            r for r in raw_rows
            if str(getattr(r, "employee_id", None) or (r.get("employee_id") if isinstance(r, dict) else "")) in emp_id_strs
        ]
    if len(req.department_ids) > 1:
        dept_id_strs = {str(did) for did in req.department_ids}
        raw_rows = [
            r for r in raw_rows
            if str(getattr(r, "department_id", None) or (r.get("department_id") if isinstance(r, dict) else "")) in dept_id_strs
        ]

    columns, rows = _normalize_row_dicts(raw_rows, req.selected_metrics)
    rows = _sort_rows(rows, req.sort_by, req.sort_order)
    return s_day, e_day, summary_kpis, columns, rows, chart_points


def preview_custom_report(
    db: Session,
    scope: AccessScope,
    req: ReportBuilderRequest,
    actor: User,
) -> ReportPreviewResponse:
    s_day, e_day, summary_kpis, columns, rows, _ = _build_report_dataset(db, scope, req)
    record_report_audit(
        db,
        actor=actor,
        action="previewed",
        details=f"Previewed {req.report_category.value} report ({s_day}..{e_day})",
    )
    db.commit()
    return ReportPreviewResponse(
        report_name=req.report_name,
        report_category=req.report_category,
        start_date=s_day,
        end_date=e_day,
        timezone=req.timezone,
        applied_filters={
            "date_range": req.date_range,
            "department_ids": [str(x) for x in req.department_ids],
            "employee_ids": [str(x) for x in req.employee_ids],
            "project_ids": [str(x) for x in req.project_ids],
            "grouping": req.grouping,
            "sort_by": req.sort_by,
            "sort_order": req.sort_order,
        },
        summary_kpis=summary_kpis,
        columns=columns,
        rows=rows[:200],
        total_rows=len(rows),
    )


# ==================== FILE RENDERERS (CSV / XLSX / PDF) ====================


def _render_csv_bytes(columns: list[str], rows: list[dict[str, Any]]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    if columns:
        writer.writerow([c.replace("_", " ").title() for c in columns])
        for r in rows:
            writer.writerow(["" if r.get(c) is None else r.get(c) for c in columns])
    else:
        writer.writerow(["Notice"])
        writer.writerow(["No records found for selected filters."])
    return buf.getvalue().encode("utf-8")


def _render_xlsx_bytes(
    *,
    report_name: str,
    report_category: str,
    s_day: date,
    e_day: date,
    timezone_name: str,
    summary_kpis: dict[str, Any],
    columns: list[str],
    rows: list[dict[str, Any]],
    applied_filters: dict[str, Any],
) -> bytes:
    wb = Workbook()

    # Sheet 1: Summary
    ws_sum = wb.active
    ws_sum.title = "Summary"
    header_fill = PatternFill(start_color="1E1B4B", end_color="1E1B4B", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=11)
    title_font = Font(color="1E1B4B", bold=True, size=14)

    ws_sum["A1"] = "Workforce360 — Enterprise Analytics Report"
    ws_sum["A1"].font = title_font
    meta_rows = [
        ("Report Title", report_name),
        ("Report Category", report_category.replace("_", " ").title()),
        ("Generated At (UTC)", datetime.now(UTC).strftime("%Y-%m-%d %H:%M:%S UTC")),
        ("Date Range", f"{s_day.isoformat()} to {e_day.isoformat()}"),
        ("Timezone", timezone_name),
        ("Applied Filters", str(applied_filters)),
    ]
    for idx, (k, v) in enumerate(meta_rows, start=3):
        ws_sum.cell(row=idx, column=1, value=k).font = Font(bold=True)
        ws_sum.cell(row=idx, column=2, value=v)

    kpi_start = len(meta_rows) + 5
    ws_sum.cell(row=kpi_start, column=1, value="Summary KPI").font = header_font
    ws_sum.cell(row=kpi_start, column=1).fill = header_fill
    ws_sum.cell(row=kpi_start, column=2, value="Value").font = header_font
    ws_sum.cell(row=kpi_start, column=2).fill = header_fill

    for idx, (k, v) in enumerate(summary_kpis.items(), start=kpi_start + 1):
        ws_sum.cell(row=idx, column=1, value=k.replace("_", " ").title())
        cell = ws_sum.cell(row=idx, column=2, value=v if not isinstance(v, (dict, list)) else str(v))
        if isinstance(v, float):
            cell.number_format = "0.00"
        elif isinstance(v, int):
            cell.number_format = "#,##0"

    ws_sum.column_dimensions["A"].width = 34
    ws_sum.column_dimensions["B"].width = 48

    # Sheet 2: Detailed Data
    ws_data = wb.create_sheet(title="Report Data")
    if columns:
        for col_idx, col_name in enumerate(columns, start=1):
            c = ws_data.cell(row=1, column=col_idx, value=col_name.replace("_", " ").title())
            c.font = header_font
            c.fill = header_fill
            c.alignment = Alignment(horizontal="left", vertical="center")
        for row_idx, r in enumerate(rows, start=2):
            for col_idx, col_name in enumerate(columns, start=1):
                val = r.get(col_name)
                cell = ws_data.cell(row=row_idx, column=col_idx, value=val)
                if isinstance(val, float):
                    cell.number_format = "0.00"
                elif isinstance(val, int) and not isinstance(val, bool):
                    cell.number_format = "#,##0"
        for col_idx, col_name in enumerate(columns, start=1):
            max_len = max(
                [len(col_name.replace("_", " ").title())]
                + [len(str(r.get(col_name) or "")) for r in rows[:200]]
            )
            ws_data.column_dimensions[get_column_letter(col_idx)].width = min(40, max(12, max_len + 4))
    else:
        ws_data["A1"] = "No matching records in selected date range."

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


class _NumberedCanvas(rl_canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self._draw_page_footer(num_pages)
            super().showPage()
        super().save()

    def _draw_page_footer(self, page_count: int) -> None:
        self.saveState()
        self.setFont("Helvetica", 8)
        self.setFillColor(colors.HexColor("#776B63"))
        width, _ = self._pagesize
        self.drawString(16 * mm, 10 * mm, "Workforce360 Enterprise Analytics · Confidential")
        self.drawRightString(
            width - 16 * mm,
            10 * mm,
            f"Page {self._pageNumber} of {page_count}",
        )
        self.restoreState()


def _render_pdf_bytes(
    *,
    report_name: str,
    report_category: str,
    s_day: date,
    e_day: date,
    timezone_name: str,
    generated_by_name: str,
    summary_kpis: dict[str, Any],
    columns: list[str],
    rows: list[dict[str, Any]],
    applied_filters: dict[str, Any],
    chart_points: list[tuple[str, float]],
) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4),
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=14 * mm,
        bottomMargin=18 * mm,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "W360Title",
        parent=styles["Heading1"],
        fontSize=16,
        textColor=colors.HexColor("#352C28"),
        spaceAfter=4,
    )
    sub_style = ParagraphStyle(
        "W360Sub",
        parent=styles["Normal"],
        fontSize=9,
        textColor=colors.HexColor("#776B63"),
        spaceAfter=8,
    )
    section_style = ParagraphStyle(
        "W360Section",
        parent=styles["Heading3"],
        fontSize=11,
        textColor=colors.HexColor("#493A34"),
        spaceBefore=6,
        spaceAfter=4,
    )

    story: list[Any] = []
    story.append(Paragraph(f"Workforce360 · {report_name}", title_style))
    story.append(
        Paragraph(
            f"Category: <b>{report_category.replace('_', ' ').title()}</b> &nbsp;|&nbsp; "
            f"Range: <b>{s_day.isoformat()} to {e_day.isoformat()}</b> ({timezone_name}) &nbsp;|&nbsp; "
            f"Generated: {datetime.now(UTC).strftime('%Y-%m-%d %H:%M UTC')} by {generated_by_name}",
            sub_style,
        )
    )
    filter_summary = ", ".join(f"{k}: {v}" for k, v in applied_filters.items() if v)
    if filter_summary:
        story.append(Paragraph(f"Applied Filters: {filter_summary}", sub_style))

    # Summary KPI Table
    if summary_kpis:
        story.append(Paragraph("Executive KPI Summary", section_style))
        kpi_items = list(summary_kpis.items())[:12]
        kpi_rows = []
        for i in range(0, len(kpi_items), 3):
            chunk = kpi_items[i : i + 3]
            row_cells = []
            for k, v in chunk:
                row_cells.append(f"{k.replace('_', ' ').title()}: {v}")
            while len(row_cells) < 3:
                row_cells.append("")
            kpi_rows.append(row_cells)
        kpi_tbl = Table(kpi_rows, colWidths=[85 * mm, 85 * mm, 85 * mm])
        kpi_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#FAF7F2")),
                    ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#352C28")),
                    ("BOX", (0, 0), (-1, -1), 0.75, colors.HexColor("#D5B9A9")),
                    ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E9DED2")),
                    ("FONTNAME", (0, 0), (-1, -1), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                    ("PADDING", (0, 0), (-1, -1), 6),
                ]
            )
        )
        story.append(kpi_tbl)
        story.append(Spacer(1, 6))

    # Optional Bar Chart for top entities
    if chart_points and any(v > 0 for _, v in chart_points):
        story.append(Paragraph("Visual Breakdown", section_style))
        drawing = Drawing(680, 140)
        bc = VerticalBarChart()
        bc.x = 40
        bc.y = 25
        bc.height = 95
        bc.width = 620
        bc.data = [[round(v, 2) for _, v in chart_points]]
        bc.categoryAxis.categoryNames = [lbl for lbl, _ in chart_points]
        bc.categoryAxis.labels.fontSize = 7
        bc.valueAxis.valueMin = 0
        bc.valueAxis.labels.fontSize = 7
        bc.bars[0].fillColor = colors.HexColor("#C99591")
        drawing.add(bc)
        story.append(drawing)
        story.append(Spacer(1, 6))

    # Data Table
    story.append(Paragraph("Detailed Records", section_style))
    if columns and rows:
        visible_cols = columns[:10]
        table_data = [[c.replace("_", " ").title() for c in visible_cols]]
        for r in rows[:150]:
            table_data.append(
                [str(r.get(c) if r.get(c) is not None else "—")[:32] for c in visible_cols]
            )
        col_w = (265 * mm) / max(1, len(visible_cols))
        tbl = Table(table_data, colWidths=[col_w] * len(visible_cols), repeatRows=1)
        tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#493A34")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#FAF7F2")),
                    ("TEXTCOLOR", (0, 1), (-1, -1), colors.HexColor("#352C28")),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F5EFE6")]),
                    ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#E9DED2")),
                    ("PADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(tbl)
    else:
        story.append(Paragraph("No records matched the selected filters.", sub_style))

    doc.build(story, canvasmaker=_NumberedCanvas)
    return buf.getvalue()


# ==================== REPORT GENERATION, HISTORY & SECURITY ====================


def _to_generated_report_read(r: GeneratedReport) -> GeneratedReportRead:
    return GeneratedReportRead(
        id=r.id,
        report_name=r.report_name,
        report_category=r.report_category,
        file_format=r.file_format,
        date_range_preset=r.date_range_preset,
        start_date=r.start_date,
        end_date=r.end_date,
        filters_json=r.filters_json,
        summary_json=r.summary_json,
        file_size_bytes=r.file_size_bytes,
        status=r.status,
        error_message=r.error_message,
        generated_by_user_id=r.generated_by_user_id,
        generated_by_name=r.generated_by_name,
        generated_at=r.generated_at,
        scheduled_report_id=r.scheduled_report_id,
    )


def generate_and_persist_report(
    db: Session,
    *,
    scope: AccessScope,
    req: ReportBuilderRequest,
    actor: User | None,
    actor_name: str,
    scheduled_report_id: uuid.UUID | None = None,
    audit_action: str = "generated",
) -> GeneratedReportRead:
    s_day, e_day, summary_kpis, columns, rows, chart_points = _build_report_dataset(
        db, scope, req
    )
    applied_filters = {
        "date_range": req.date_range,
        "department_ids": [str(x) for x in req.department_ids],
        "employee_ids": [str(x) for x in req.employee_ids],
        "project_ids": [str(x) for x in req.project_ids],
        "grouping": req.grouping,
        "sort_by": req.sort_by,
        "sort_order": req.sort_order,
        "timezone": req.timezone,
        "selected_metrics": req.selected_metrics,
        "scope_department_ids": (
            [str(d) for d in scope.allowed_department_ids]
            if not scope.is_org_wide and scope.allowed_department_ids is not None
            else None
        ),
    }

    report_id = uuid.uuid4()
    ext = req.file_format.value
    storage_key = f"{report_id}.{ext}"
    file_path = safe_resolve_report_path(storage_key)

    if req.file_format == ReportFormat.CSV:
        content = _render_csv_bytes(columns, rows)
    elif req.file_format == ReportFormat.XLSX:
        content = _render_xlsx_bytes(
            report_name=req.report_name,
            report_category=req.report_category.value,
            s_day=s_day,
            e_day=e_day,
            timezone_name=req.timezone,
            summary_kpis=summary_kpis,
            columns=columns,
            rows=rows,
            applied_filters=applied_filters,
        )
    else:
        content = _render_pdf_bytes(
            report_name=req.report_name,
            report_category=req.report_category.value,
            s_day=s_day,
            e_day=e_day,
            timezone_name=req.timezone,
            generated_by_name=actor_name,
            summary_kpis=summary_kpis,
            columns=columns,
            rows=rows,
            applied_filters=applied_filters,
            chart_points=chart_points,
        )

    file_path.write_bytes(content)

    now = datetime.now(UTC)
    rec = GeneratedReport(
        id=report_id,
        report_name=req.report_name.strip(),
        report_category=req.report_category,
        file_format=req.file_format,
        date_range_preset=req.date_range,
        start_date=s_day,
        end_date=e_day,
        filters_json=applied_filters,
        summary_json={**summary_kpis, "row_count": len(rows)},
        storage_key=storage_key,
        file_size_bytes=len(content),
        status=ReportStatus.COMPLETED,
        generated_by_user_id=actor.id if actor else None,
        generated_by_name=actor_name,
        generated_at=now,
        scheduled_report_id=scheduled_report_id,
    )
    db.add(rec)
    db.flush()

    record_report_audit(
        db,
        actor=actor,
        action=audit_action,
        report_id=rec.id,
        scheduled_report_id=scheduled_report_id,
        details=f"{req.report_name} [{req.report_category.value}/{ext}] ({len(rows)} rows)",
    )
    db.commit()
    db.refresh(rec)
    return _to_generated_report_read(rec)


def _assert_report_record_access(scope: AccessScope, rec: GeneratedReport) -> None:
    assert_org_or_manager_access(scope)
    if scope.is_org_wide:
        return
    if rec.generated_by_user_id == scope.user.id:
        return
    # Allow if generated for a permitted department
    filters = rec.filters_json or {}
    req_depts = filters.get("department_ids") or []
    if req_depts and scope.allowed_department_ids:
        allowed_strs = {str(d) for d in scope.allowed_department_ids}
        if all(d in allowed_strs for d in req_depts):
            return
    raise AuthorizationError("You do not have permission to access this report.")


def list_report_history(
    db: Session,
    scope: AccessScope,
    *,
    category: ReportCategory | None = None,
    file_format: ReportFormat | None = None,
    page: int = 1,
    page_size: int = 15,
) -> GeneratedReportListResponse:
    assert_org_or_manager_access(scope)
    stmt = select(GeneratedReport).order_by(GeneratedReport.generated_at.desc())
    if category is not None:
        stmt = stmt.where(GeneratedReport.report_category == category)
    if file_format is not None:
        stmt = stmt.where(GeneratedReport.file_format == file_format)

    all_rows = list(db.scalars(stmt).all())
    if not scope.is_org_wide:
        filtered: list[GeneratedReport] = []
        allowed_strs = {str(d) for d in (scope.allowed_department_ids or set())}
        for r in all_rows:
            if r.generated_by_user_id == scope.user.id:
                filtered.append(r)
            else:
                req_depts = (r.filters_json or {}).get("department_ids") or []
                if req_depts and all(d in allowed_strs for d in req_depts):
                    filtered.append(r)
        all_rows = filtered

    total = len(all_rows)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    return GeneratedReportListResponse(
        items=[_to_generated_report_read(r) for r in all_rows[offset : offset + page_size]],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def get_report_download_info(
    db: Session, scope: AccessScope, report_id: uuid.UUID, actor: User
) -> tuple[GeneratedReport, Path, str]:
    rec = db.scalar(select(GeneratedReport).where(GeneratedReport.id == report_id))
    if rec is None:
        raise NotFoundError("Generated report not found.")
    _assert_report_record_access(scope, rec)
    if not rec.storage_key:
        raise NotFoundError("Report file is unavailable.")
    path = safe_resolve_report_path(rec.storage_key)
    if not path.exists():
        raise NotFoundError("Report file could not be located on storage.")

    media_map = {
        ReportFormat.PDF: "application/pdf",
        ReportFormat.XLSX: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ReportFormat.CSV: "text/csv; charset=utf-8",
    }
    record_report_audit(
        db,
        actor=actor,
        action="downloaded",
        report_id=rec.id,
        details=f"Downloaded {rec.report_name}.{rec.file_format.value}",
    )
    db.commit()
    return rec, path, media_map.get(rec.file_format, "application/octet-stream")


def regenerate_existing_report(
    db: Session, scope: AccessScope, report_id: uuid.UUID, actor: User
) -> GeneratedReportRead:
    rec = db.scalar(select(GeneratedReport).where(GeneratedReport.id == report_id))
    if rec is None:
        raise NotFoundError("Generated report not found.")
    _assert_report_record_access(scope, rec)
    filters = rec.filters_json or {}
    req = ReportBuilderRequest(
        report_name=rec.report_name,
        report_category=rec.report_category,
        file_format=rec.file_format,
        date_range=rec.date_range_preset if rec.date_range_preset in ("today", "yesterday", "7d", "30d", "this_month", "previous_month", "custom") else "custom",  # type: ignore[arg-type]
        start_date=rec.start_date,
        end_date=rec.end_date,
        employee_ids=[uuid.UUID(x) for x in filters.get("employee_ids", [])],
        department_ids=[uuid.UUID(x) for x in filters.get("department_ids", [])],
        project_ids=[uuid.UUID(x) for x in filters.get("project_ids", [])],
        selected_metrics=filters.get("selected_metrics", []),
        grouping=filters.get("grouping", "employee"),
        sort_by=filters.get("sort_by", "default"),
        sort_order=filters.get("sort_order", "desc"),
        timezone=filters.get("timezone", "UTC"),
    )
    return generate_and_persist_report(
        db,
        scope=scope,
        req=req,
        actor=actor,
        actor_name=actor.full_name,
        scheduled_report_id=rec.scheduled_report_id,
        audit_action="regenerated",
    )


def delete_generated_report(
    db: Session, scope: AccessScope, report_id: uuid.UUID, actor: User
) -> None:
    rec = db.scalar(select(GeneratedReport).where(GeneratedReport.id == report_id))
    if rec is None:
        raise NotFoundError("Generated report not found.")
    _assert_report_record_access(scope, rec)

    if rec.storage_key:
        try:
            path = safe_resolve_report_path(rec.storage_key)
            if path.exists():
                path.unlink()
        except OSError:
            pass

    record_report_audit(
        db,
        actor=actor,
        action="deleted",
        report_id=None,
        details=f"Deleted report {rec.report_name} ({rec.id})",
    )
    db.delete(rec)
    db.commit()


# ==================== SCHEDULED REPORTS & SMTP DELIVERY ====================


def _compute_next_run(frequency: ScheduleFrequency, from_dt: datetime) -> datetime:
    if frequency == ScheduleFrequency.DAILY:
        return from_dt + timedelta(days=1)
    if frequency == ScheduleFrequency.WEEKLY:
        return from_dt + timedelta(days=7)
    return from_dt + timedelta(days=30)


def _rule_to_preset(rule: str) -> AnalyticsDatePreset:
    mapping: dict[str, AnalyticsDatePreset] = {
        "yesterday": "yesterday",
        "last_7_days": "7d",
        "last_30_days": "30d",
        "this_month": "this_month",
        "previous_month": "previous_month",
    }
    return mapping.get(rule, "7d")


def _smtp_is_configured() -> bool:
    s = get_settings()
    return bool(s.SMTP_HOST and s.SMTP_FROM_EMAIL)


def _send_email_with_attachment(
    *,
    recipients: list[str],
    subject: str,
    body_text: str,
    attachment_path: Path,
    attachment_name: str,
) -> tuple[DeliveryStatus, str | None]:
    settings = get_settings()
    if not _smtp_is_configured():
        return (
            DeliveryStatus.UNCONFIGURED,
            "SMTP email credentials are not configured (SMTP_HOST/SMTP_FROM_EMAIL missing). Delivery skipped; report archived in Report History.",
        )

    if not recipients:
        return DeliveryStatus.FAILED, "No recipient email addresses configured."

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.SMTP_FROM_EMAIL
    msg["To"] = ", ".join(recipients)
    msg.set_content(body_text)

    data = attachment_path.read_bytes()
    maintype, subtype = "application", "octet-stream"
    if attachment_name.endswith(".pdf"):
        maintype, subtype = "application", "pdf"
    elif attachment_name.endswith(".csv"):
        maintype, subtype = "text", "csv"
    elif attachment_name.endswith(".xlsx"):
        maintype, subtype = "application", "vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    msg.add_attachment(data, maintype=maintype, subtype=subtype, filename=attachment_name)

    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
            if settings.SMTP_USE_TLS:
                server.starttls()
            if settings.SMTP_USERNAME and settings.SMTP_PASSWORD:
                server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
            server.send_message(msg)
        return DeliveryStatus.SENT, None
    except Exception as exc:
        return DeliveryStatus.FAILED, f"SMTP delivery failed: {exc}"


def _to_scheduled_read(sr: ScheduledReport) -> ScheduledReportRead:
    recent = sorted(sr.deliveries or [], key=lambda d: d.attempted_at, reverse=True)[:5]
    return ScheduledReportRead(
        id=sr.id,
        report_name=sr.report_name,
        report_category=sr.report_category,
        date_range_rule=sr.date_range_rule,
        frequency=sr.frequency,
        export_format=sr.export_format,
        recipients=sr.recipients or [],
        filters_json=sr.filters_json,
        is_enabled=sr.is_enabled,
        next_run_at=sr.next_run_at,
        last_run_at=sr.last_run_at,
        last_delivery_status=sr.last_delivery_status,
        last_report_id=sr.last_report_id,
        recent_deliveries=[
            ReportDeliveryRead(
                id=d.id,
                scheduled_report_id=d.scheduled_report_id,
                generated_report_id=d.generated_report_id,
                recipients=d.recipients or [],
                status=d.status,
                error_message=d.error_message,
                attempted_at=d.attempted_at,
                delivered_at=d.delivered_at,
            )
            for d in recent
        ],
        created_at=sr.created_at,
        updated_at=sr.updated_at,
    )


def list_scheduled_reports(
    db: Session, scope: AccessScope
) -> ScheduledReportListResponse:
    assert_org_or_manager_access(scope)
    stmt = (
        select(ScheduledReport)
        .options(selectinload(ScheduledReport.deliveries))
        .order_by(ScheduledReport.created_at.desc())
    )
    if not scope.is_org_wide:
        stmt = stmt.where(ScheduledReport.created_by_user_id == scope.user.id)
    items = list(db.scalars(stmt).all())
    return ScheduledReportListResponse(
        items=[_to_scheduled_read(s) for s in items],
        total=len(items),
        smtp_configured=_smtp_is_configured(),
    )


def create_scheduled_report(
    db: Session, scope: AccessScope, payload: ScheduledReportCreateRequest, actor: User
) -> ScheduledReportRead:
    assert_org_or_manager_access(scope)
    now = datetime.now(UTC)
    sr = ScheduledReport(
        report_name=payload.report_name.strip(),
        report_category=payload.report_category,
        date_range_rule=payload.date_range_rule,
        frequency=payload.frequency,
        export_format=payload.export_format,
        recipients=[r.strip() for r in payload.recipients if r.strip()],
        filters_json=payload.filters_json,
        is_enabled=payload.is_enabled,
        next_run_at=_compute_next_run(payload.frequency, now),
        created_by_user_id=actor.id,
    )
    db.add(sr)
    db.flush()
    record_report_audit(
        db,
        actor=actor,
        action="scheduled_created",
        scheduled_report_id=sr.id,
        details=f"Scheduled {sr.report_name} ({sr.frequency.value}/{sr.export_format.value})",
    )
    db.commit()
    db.refresh(sr)
    return _to_scheduled_read(sr)


def update_scheduled_report(
    db: Session,
    scope: AccessScope,
    schedule_id: uuid.UUID,
    payload: ScheduledReportUpdateRequest,
    actor: User,
) -> ScheduledReportRead:
    assert_org_or_manager_access(scope)
    sr = db.scalar(
        select(ScheduledReport)
        .where(ScheduledReport.id == schedule_id)
        .options(selectinload(ScheduledReport.deliveries))
    )
    if sr is None:
        raise NotFoundError("Scheduled report not found.")
    if not scope.is_org_wide and sr.created_by_user_id != actor.id:
        raise AuthorizationError("Cannot modify another user's scheduled report.")

    if payload.report_name is not None:
        sr.report_name = payload.report_name.strip()
    if payload.report_category is not None:
        sr.report_category = payload.report_category
    if payload.date_range_rule is not None:
        sr.date_range_rule = payload.date_range_rule
    if payload.frequency is not None:
        sr.frequency = payload.frequency
        sr.next_run_at = _compute_next_run(payload.frequency, datetime.now(UTC))
    if payload.export_format is not None:
        sr.export_format = payload.export_format
    if payload.recipients is not None:
        sr.recipients = [r.strip() for r in payload.recipients if r.strip()]
    if payload.filters_json is not None:
        sr.filters_json = payload.filters_json
    if payload.is_enabled is not None:
        sr.is_enabled = payload.is_enabled

    record_report_audit(
        db,
        actor=actor,
        action="scheduled_updated",
        scheduled_report_id=sr.id,
        details=f"Updated schedule {sr.report_name}",
    )
    db.commit()
    db.refresh(sr)
    return _to_scheduled_read(sr)


def delete_scheduled_report(
    db: Session, scope: AccessScope, schedule_id: uuid.UUID, actor: User
) -> None:
    assert_org_or_manager_access(scope)
    sr = db.scalar(select(ScheduledReport).where(ScheduledReport.id == schedule_id))
    if sr is None:
        raise NotFoundError("Scheduled report not found.")
    if not scope.is_org_wide and sr.created_by_user_id != actor.id:
        raise AuthorizationError("Cannot delete another user's scheduled report.")
    record_report_audit(
        db,
        actor=actor,
        action="scheduled_deleted",
        scheduled_report_id=None,
        details=f"Deleted scheduled report {sr.report_name}",
    )
    db.delete(sr)
    db.commit()


def execute_scheduled_report(
    db: Session,
    sr: ScheduledReport,
    actor: User | None = None,
) -> ScheduledReportRead:
    now = datetime.now(UTC)
    owner = actor or sr.created_by_user
    if owner is None:
        # Fallback admin scope only if owner was deleted
        scope = AccessScope(
            user=User(email="system@workforce360.local", full_name="Scheduler", hashed_password="", role=UserRole.ADMIN),
            is_org_wide=True,
            allowed_department_ids=None,
            allowed_employee_ids=None,
            self_employee_id=None,
            scope_label="System Scheduler",
        )
    else:
        scope = resolve_access_scope(db, owner)

    filters = sr.filters_json or {}
    req = ReportBuilderRequest(
        report_name=f"{sr.report_name} ({now.strftime('%Y-%m-%d')})",
        report_category=sr.report_category,
        file_format=sr.export_format,
        date_range=_rule_to_preset(sr.date_range_rule),
        department_ids=[uuid.UUID(x) for x in filters.get("department_ids", [])],
        employee_ids=[uuid.UUID(x) for x in filters.get("employee_ids", [])],
        project_ids=[uuid.UUID(x) for x in filters.get("project_ids", [])],
        grouping=filters.get("grouping", "employee"),
        timezone=filters.get("timezone", "UTC"),
    )
    gen = generate_and_persist_report(
        db,
        scope=scope,
        req=req,
        actor=owner,
        actor_name=owner.full_name if owner else "Scheduled Job",
        scheduled_report_id=sr.id,
        audit_action="scheduled_run",
    )

    report_row = db.scalar(select(GeneratedReport).where(GeneratedReport.id == gen.id))
    file_path = safe_resolve_report_path(report_row.storage_key) if report_row and report_row.storage_key else None

    if file_path and file_path.exists():
        deliv_status, err_msg = _send_email_with_attachment(
            recipients=sr.recipients or [],
            subject=f"[Workforce360] {sr.report_name}",
            body_text=(
                f"Automated Workforce360 report '{sr.report_name}' "
                f"({gen.start_date.isoformat()} to {gen.end_date.isoformat()}) is attached."
            ),
            attachment_path=file_path,
            attachment_name=f"{sr.report_name.replace(' ', '_')}.{sr.export_format.value}",
        )
    else:
        deliv_status = DeliveryStatus.FAILED
        err_msg = "Generated report file missing for email attachment."

    delivery = ReportDelivery(
        scheduled_report_id=sr.id,
        generated_report_id=gen.id,
        recipients=sr.recipients or [],
        status=deliv_status,
        error_message=err_msg,
        attempted_at=now,
        delivered_at=now if deliv_status == DeliveryStatus.SENT else None,
    )
    db.add(delivery)

    sr.last_run_at = now
    sr.last_report_id = gen.id
    sr.last_delivery_status = deliv_status.value
    sr.next_run_at = _compute_next_run(sr.frequency, now)
    db.commit()

    refreshed = db.scalar(
        select(ScheduledReport)
        .where(ScheduledReport.id == sr.id)
        .execution_options(populate_existing=True)
        .options(selectinload(ScheduledReport.deliveries))
    )
    return _to_scheduled_read(refreshed)  # type: ignore[arg-type]


def run_due_scheduled_reports(db: Session) -> int:
    now = datetime.now(UTC)
    due = db.scalars(
        select(ScheduledReport)
        .where(
            ScheduledReport.is_enabled.is_(True),
            ScheduledReport.next_run_at <= now,
        )
        .options(selectinload(ScheduledReport.created_by_user), selectinload(ScheduledReport.deliveries))
    ).all()
    executed = 0
    for sr in due:
        try:
            execute_scheduled_report(db, sr)
            executed += 1
        except Exception:
            db.rollback()
    return executed


def list_report_audit_logs(
    db: Session, scope: AccessScope, limit: int = 100
) -> list[ReportAuditLogRead]:
    assert_org_or_manager_access(scope)
    stmt = select(ReportAuditLog).order_by(ReportAuditLog.occurred_at.desc()).limit(limit)
    if not scope.is_org_wide:
        stmt = stmt.where(ReportAuditLog.actor_user_id == scope.user.id)
    rows = db.scalars(stmt).all()
    return [
        ReportAuditLogRead(
            id=r.id,
            report_id=r.report_id,
            scheduled_report_id=r.scheduled_report_id,
            actor_user_id=r.actor_user_id,
            actor_email=r.actor_email,
            action=r.action,
            details=r.details,
            occurred_at=r.occurred_at,
        )
        for r in rows
    ]
