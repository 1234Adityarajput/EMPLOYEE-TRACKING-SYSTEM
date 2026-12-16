"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Download, Eye, FileSpreadsheet, FileText, Sparkles } from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { analyticsService } from "@/lib/analytics-service";
import { employeeApi } from "@/lib/employee-service";
import { taskService } from "@/lib/task-service";
import type {
  AnalyticsDatePreset,
  GeneratedReportRead,
  ReportCategory,
  ReportFormat,
  ReportPreviewResponse,
} from "@/types/analytics-reporting";

const CATEGORIES: Array<{ value: ReportCategory; label: string; desc: string }> = [
  { value: "working_hours", label: "Working Hours", desc: "Session spans, tracked time, breaks, overtime" },
  { value: "attendance", label: "Attendance", desc: "Present, absent, late, early logout, leave days" },
  { value: "active_idle", label: "Active & Idle Time", desc: "Eligible active vs idle interval durations" },
  { value: "break_management", label: "Break Management", desc: "Declared lunch, tea, personal breaks" },
  { value: "application_usage", label: "Application Usage", desc: "Productive, neutral, unproductive apps" },
  { value: "website_usage", label: "Website Usage", desc: "Domain-only browser distribution" },
  { value: "productivity_analytics", label: "Productivity Analytics", desc: "End-to-end employee productivity summary" },
  { value: "task_performance", label: "Task Performance", desc: "Completion rates, overdue & estimated vs actual" },
  { value: "project_performance", label: "Project Performance", desc: "Project completion % and effort variance" },
  { value: "department_analytics", label: "Department Analytics", desc: "Department headcount, hours, and benchmarks" },
];

export default function AdvancedReportBuilderPage() {
  const { authToken, isDemoMode, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const showLive = Boolean(authToken && !isDemoMode);

  const [reportName, setReportName] = useState("Executive Productivity Report");
  const [category, setCategory] = useState<ReportCategory>("productivity_analytics");
  const [fileFormat, setFileFormat] = useState<ReportFormat>("pdf");
  const [dateRange, setDateRange] = useState<AnalyticsDatePreset>("30d");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [grouping, setGrouping] = useState("employee");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [timezone, setTimezone] = useState("UTC");
  const [selectedMetricsText, setSelectedMetricsText] = useState("");

  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [employees, setEmployees] = useState<Array<{ id: string; label: string }>>([]);
  const [projects, setProjects] = useState<Array<{ id: string; label: string }>>([]);

  const [preview, setPreview] = useState<ReportPreviewResponse | null>(null);
  const [generated, setGenerated] = useState<GeneratedReportRead | null>(null);
  const [busy, setBusy] = useState(false);

  const loadOptions = useCallback(async () => {
    if (!authToken || isDemoMode) return;
    try {
      const [dRes, eRes, pRes] = await Promise.all([
        employeeApi.listDepartments(authToken, { page_size: 100 }),
        employeeApi.listEmployees(authToken, { page_size: 100 }),
        taskService.listProjects(authToken, { page_size: 100 }),
      ]);
      setDepartments(dRes.items.map((d) => ({ id: d.id, name: d.name })));
      setEmployees(eRes.items.map((e) => ({ id: e.id, label: `${e.employee_code} · ${e.full_name}` })));
      setProjects(pRes.items.map((p) => ({ id: p.id, label: `${p.code} · ${p.name}` })));
    } catch {
      // non-fatal
    }
  }, [authToken, isDemoMode]);

  useEffect(() => {
    void loadOptions();
  }, [loadOptions]);

  function buildPayload() {
    const metrics = selectedMetricsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return {
      report_name: reportName.trim() || "Workforce360 Report",
      report_category: category,
      file_format: fileFormat,
      date_range: dateRange,
      start_date: dateRange === "custom" ? startDate || null : null,
      end_date: dateRange === "custom" ? endDate || null : null,
      department_ids: departmentId ? [departmentId] : [],
      employee_ids: employeeId ? [employeeId] : [],
      project_ids: projectId ? [projectId] : [],
      selected_metrics: metrics,
      grouping,
      sort_order: sortOrder,
      timezone,
    };
  }

  async function handlePreview() {
    if (!authToken || !showLive) {
      openAuthModal();
      return;
    }
    setBusy(true);
    try {
      const res = await analyticsService.previewReport(authToken, buildPayload());
      setPreview(res);
      pushToast({
        title: "Report preview ready",
        message: `${res.total_rows} rows matched your filters.`,
        type: "success",
      });
    } catch (err) {
      pushToast({
        title: "Preview failed",
        message: err instanceof Error ? err.message : "Failed to preview",
        type: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateAndDownload() {
    if (!authToken || !showLive) {
      openAuthModal();
      return;
    }
    setBusy(true);
    try {
      const rep = await analyticsService.generateReport(authToken, buildPayload());
      setGenerated(rep);
      await analyticsService.downloadReportFile(
        authToken,
        rep.id,
        `${rep.report_name.replace(/\s+/g, "_")}.${rep.file_format}`
      );
      pushToast({
        title: `Generated ${rep.file_format.toUpperCase()} report`,
        message: "Archived in Report History and downloaded.",
        type: "success",
      });
    } catch (err) {
      pushToast({
        title: "Generation failed",
        message: err instanceof Error ? err.message : "Failed to generate report",
        type: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      {!showLive ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <span>
            <Badge variant="amber">AUTH REQUIRED</Badge> Backend PDF, Excel XLSX, and CSV report generation requires signing in.
          </span>
          <button
            type="button"
            onClick={openAuthModal}
            className="rounded-md bg-violet-600 px-3 py-1.5 font-medium text-white hover:bg-violet-500"
          >
            Sign In to Build Reports
          </button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2 text-xs">
          <Link href="/reports/working-hours" className="rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-zinc-300 hover:border-zinc-700">
            Working Hours
          </Link>
          <Link href="/reports/attendance" className="rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-zinc-300 hover:border-zinc-700">
            Attendance
          </Link>
          <Link href="/reports/application-usage" className="rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-zinc-300 hover:border-zinc-700">
            App & Web Usage
          </Link>
          <Link href="/reports/tasks" className="rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-zinc-300 hover:border-zinc-700">
            Tasks & Projects
          </Link>
        </div>
        <div className="flex gap-2 text-xs">
          <Link href="/reports/scheduled" className="rounded border border-violet-500/40 bg-violet-500/10 px-3 py-1.5 text-violet-200">
            Scheduled Reports
          </Link>
          <Link href="/reports/history" className="rounded border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-zinc-200">
            Report History
          </Link>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Advanced Report Builder"
          subtitle="Configure category, scope filters, grouping, metrics, and generate backend PDF, Excel XLSX, or CSV exports."
        />
        <div className="space-y-5 p-5">
          {/* Category Grid */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {CATEGORIES.map((c) => {
              const active = category === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setCategory(c.value)}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    active
                      ? "border-violet-500/60 bg-violet-500/15"
                      : "border-zinc-800 bg-zinc-950/70 hover:border-zinc-700"
                  }`}
                >
                  <div className="text-xs font-semibold text-zinc-100">{c.label}</div>
                  <div className="mt-1 text-[11px] text-zinc-400">{c.desc}</div>
                </button>
              );
            })}
          </div>

          {/* Form Fields */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-xs">
              <span className="text-zinc-400">Report Name</span>
              <input
                type="text"
                value={reportName}
                onChange={(e) => setReportName(e.target.value)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-zinc-400">Export Format</span>
              <select
                value={fileFormat}
                onChange={(e) => setFileFormat(e.target.value as ReportFormat)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
              >
                <option value="pdf">PDF (Branded + KPIs + Chart + Page #)</option>
                <option value="xlsx">Excel XLSX (Multi-Sheet Workbook)</option>
                <option value="csv">CSV (UTF-8 Structured)</option>
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-zinc-400">Date Range</span>
              <select
                value={dateRange}
                onChange={(e) => setDateRange(e.target.value as AnalyticsDatePreset)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
              >
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="7d">Last 7 Days</option>
                <option value="30d">Last 30 Days</option>
                <option value="this_month">This Month</option>
                <option value="previous_month">Previous Month</option>
                <option value="custom">Custom Range</option>
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-zinc-400">Grouping</span>
              <select
                value={grouping}
                onChange={(e) => setGrouping(e.target.value)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
              >
                <option value="employee">By Employee</option>
                <option value="department">By Department</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="application">By Application</option>
                <option value="domain">By Domain</option>
              </select>
            </label>

            {dateRange === "custom" ? (
              <>
                <label className="space-y-1 text-xs">
                  <span className="text-zinc-400">Start Date</span>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-zinc-400">End Date</span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                  />
                </label>
              </>
            ) : null}

            <label className="space-y-1 text-xs">
              <span className="text-zinc-400">Department Filter</span>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
              >
                <option value="">All Permitted Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-zinc-400">Employee Filter</span>
              <select
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
              >
                <option value="">All Permitted Employees</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-zinc-400">Project Filter</span>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
              >
                <option value="">All Projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-zinc-400">Sort Order & Timezone</span>
              <div className="flex gap-2">
                <select
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as "asc" | "desc")}
                  className="w-1/2 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-2 text-zinc-100"
                >
                  <option value="desc">Descending</option>
                  <option value="asc">Ascending</option>
                </select>
                <input
                  type="text"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-1/2 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-2 text-zinc-100"
                  placeholder="UTC"
                />
              </div>
            </label>

            <label className="space-y-1 text-xs sm:col-span-2">
              <span className="text-zinc-400">
                Optional Metric Columns (comma-separated, leave blank for all)
              </span>
              <input
                type="text"
                value={selectedMetricsText}
                onChange={(e) => setSelectedMetricsText(e.target.value)}
                placeholder="e.g. total_working_hours, active_hours, productivity_percentage"
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100 placeholder:text-zinc-600"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePreview()}
              className="inline-flex items-center gap-2 rounded-md border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-800 disabled:opacity-50"
            >
              <Eye className="h-3.5 w-3.5 text-violet-400" />
              <span>Preview Report</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGenerateAndDownload()}
              className="inline-flex items-center gap-2 rounded-md bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-50"
            >
              {fileFormat === "pdf" ? (
                <FileText className="h-3.5 w-3.5" />
              ) : fileFormat === "xlsx" ? (
                <FileSpreadsheet className="h-3.5 w-3.5" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Generate & Download {fileFormat.toUpperCase()}</span>
            </button>
            {generated ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  Saved {generated.report_name} ({(generated.file_size_bytes / 1024).toFixed(1)} KB)
                </span>
              </span>
            ) : null}
          </div>
        </div>
      </Card>

      {preview ? (
        <Card>
          <CardHeader
            title={`Preview: ${preview.report_name}`}
            subtitle={`${preview.start_date} to ${preview.end_date} (${preview.timezone}) · ${preview.total_rows} rows`}
          />
          <div className="grid gap-2 border-b border-zinc-800/80 bg-zinc-950/50 px-5 py-3 sm:grid-cols-4">
            {Object.entries(preview.summary_kpis)
              .slice(0, 8)
              .map(([k, v]) => (
                <div key={k} className="text-xs">
                  <span className="text-zinc-500">{k.replace(/_/g, " ")}: </span>
                  <span className="font-mono text-zinc-200">{String(v)}</span>
                </div>
              ))}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                  {preview.columns.map((c) => (
                    <th key={c} className="px-3 py-2.5 font-medium">
                      {c.replace(/_/g, " ")}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {preview.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={Math.max(1, preview.columns.length)}
                      className="px-4 py-8 text-center text-zinc-500"
                    >
                      No records matched your selected criteria.
                    </td>
                  </tr>
                ) : (
                  preview.rows.map((r, idx) => (
                    <tr key={idx}>
                      {preview.columns.map((c) => (
                        <td key={c} className="px-3 py-2 font-mono text-zinc-300">
                          {r[c] === null || r[c] === undefined ? "—" : String(r[c])}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
