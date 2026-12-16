"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import {
  AnalyticsFilterBar,
  type FilterOption,
} from "@/components/analytics/AnalyticsFilterBar";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { DEMO_WORKING_HOURS_REPORT } from "@/lib/analytics-demo-data";
import { analyticsService } from "@/lib/analytics-service";
import { employeeApi } from "@/lib/employee-service";
import type {
  AnalyticsDatePreset,
  ReportFormat,
  WorkingHoursReportResponse,
} from "@/types/analytics-reporting";

const GROUPINGS = [
  { value: "employee", label: "Employee-Wise" },
  { value: "department", label: "Department-Wise" },
  { value: "daily", label: "Daily Report" },
  { value: "weekly", label: "Weekly Report" },
  { value: "monthly", label: "Monthly Report" },
];

export default function WorkingHoursReportsPage() {
  const { authToken, isDemoMode, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const showLive = Boolean(authToken && !isDemoMode);

  const [dateRange, setDateRange] = useState<AnalyticsDatePreset>("30d");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [grouping, setGrouping] = useState("employee");
  const [timezone, setTimezone] = useState("UTC");
  const [page, setPage] = useState(1);

  const [departments, setDepartments] = useState<FilterOption[]>([]);
  const [data, setData] = useState<WorkingHoursReportResponse>(
    DEMO_WORKING_HOURS_REPORT
  );
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadData = useCallback(async () => {
    if (!showLive || !authToken) {
      setData(DEMO_WORKING_HOURS_REPORT);
      return;
    }
    setLoading(true);
    try {
      const [deptRes, repRes] = await Promise.all([
        employeeApi.listDepartments(authToken, { page_size: 100 }),
        analyticsService.getWorkingHoursReport(authToken, {
          date_range: dateRange,
          start_date: dateRange === "custom" ? startDate || undefined : undefined,
          end_date: dateRange === "custom" ? endDate || undefined : undefined,
          department_id: departmentId || undefined,
          grouping,
          timezone,
          page,
          page_size: 20,
        }),
      ]);
      setDepartments(deptRes.items.map((d) => ({ id: d.id, label: d.name })));
      setData(repRes);
    } catch (err) {
      pushToast({
        title: "Failed to load working hours report",
        message: err instanceof Error ? err.message : "Request failed",
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [
    showLive,
    authToken,
    dateRange,
    startDate,
    endDate,
    departmentId,
    grouping,
    timezone,
    page,
    pushToast,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleExport(fmt: ReportFormat) {
    if (!authToken || !showLive) {
      openAuthModal();
      return;
    }
    setExporting(true);
    try {
      const created = await analyticsService.generateReport(authToken, {
        report_name: `Working Hours (${grouping})`,
        report_category: "working_hours",
        file_format: fmt,
        date_range: dateRange,
        start_date: dateRange === "custom" ? startDate || null : null,
        end_date: dateRange === "custom" ? endDate || null : null,
        department_ids: departmentId ? [departmentId] : [],
        grouping,
        timezone,
      });
      await analyticsService.downloadReportFile(
        authToken,
        created.id,
        `working_hours_${grouping}.${fmt}`
      );
      pushToast({
        title: `Exported ${fmt.toUpperCase()} report`,
        message: "Saved to Report History and downloaded.",
        type: "success",
      });
    } catch (err) {
      pushToast({
        title: "Export failed",
        message: err instanceof Error ? err.message : "Error generating file",
        type: "error",
      });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      {!showLive ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <span>
            <Badge variant="amber">DEMO DATA</Badge> Sign in to inspect real deduplicated working hours and export PDF/XLSX/CSV.
          </span>
          <button
            type="button"
            onClick={openAuthModal}
            className="rounded-md bg-violet-600 px-3 py-1.5 font-medium text-white hover:bg-violet-500"
          >
            Sign In
          </button>
        </div>
      ) : null}

      <AnalyticsFilterBar
        dateRange={dateRange}
        onDateRangeChange={(v) => {
          setDateRange(v);
          setPage(1);
        }}
        startDate={startDate}
        onStartDateChange={setStartDate}
        endDate={endDate}
        onEndDateChange={setEndDate}
        departmentId={departmentId}
        onDepartmentChange={(v) => {
          setDepartmentId(v);
          setPage(1);
        }}
        departments={departments}
        timezone={timezone}
        onTimezoneChange={setTimezone}
        onRefresh={() => void loadData()}
        loading={loading}
        isDemoMode={!showLive}
      />

      {/* Grouping tabs & export actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {GROUPINGS.map((g) => (
            <button
              key={g.value}
              type="button"
              onClick={() => {
                setGrouping(g.value);
                setPage(1);
              }}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                grouping === g.value
                  ? "border-violet-500/50 bg-violet-500/15 text-violet-200"
                  : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700"
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {(["pdf", "xlsx", "csv"] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              disabled={exporting}
              onClick={() => void handleExport(fmt)}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-[#111114] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-violet-500/40 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-violet-400" />
              <span>Export {fmt.toUpperCase()}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Summary strip */}
      <div className="grid gap-3 sm:grid-cols-4 lg:grid-cols-8">
        {[
          ["Session Span", `${data.summary.total_session_hours ?? 0}h`],
          ["Tracked Work", `${data.summary.total_tracked_hours ?? 0}h`],
          ["Active", `${data.summary.total_active_hours ?? 0}h`],
          ["Idle", `${data.summary.total_idle_hours ?? 0}h`],
          ["Breaks", `${data.summary.total_break_hours ?? 0}h`],
          ["Overtime", `${data.summary.total_overtime_hours ?? 0}h`],
          ["Sessions", String(data.summary.total_sessions ?? 0)],
          ["Interruptions", String(data.summary.total_interruptions ?? 0)],
        ].map(([label, val]) => (
          <Card key={label} className="p-3.5">
            <div className="text-[11px] text-zinc-400">{label}</div>
            <div className="mt-1 font-mono text-lg font-semibold text-zinc-100">
              {val}
            </div>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader
          title="Working Hours Ledger"
          subtitle="Overlapping work sessions are merged so durations are never double-counted"
        />
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                <th className="px-4 py-3 font-medium">Entity / Period</th>
                <th className="px-3 py-3 font-medium">Department</th>
                <th className="px-3 py-3 font-medium">First Login</th>
                <th className="px-3 py-3 font-medium">Last Logout</th>
                <th className="px-3 py-3 font-medium">Session Span</th>
                <th className="px-3 py-3 font-medium">Tracked Time</th>
                <th className="px-3 py-3 font-medium">Active</th>
                <th className="px-3 py-3 font-medium">Idle</th>
                <th className="px-3 py-3 font-medium">Break</th>
                <th className="px-3 py-3 font-medium">Overtime</th>
                <th className="px-4 py-3 font-medium">Sessions / Interrupts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {data.items.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-5 py-8 text-center text-zinc-500">
                    No working hours records in this date window.
                  </td>
                </tr>
              ) : (
                data.items.map((r, idx) => (
                  <tr key={`${r.employee_id}-${r.period_label}-${idx}`} className="hover:bg-zinc-900/50">
                    <td className="px-4 py-3">
                      <div className="font-medium text-zinc-100">{r.employee_name}</div>
                      <div className="text-[11px] text-zinc-500">
                        {r.employee_code} · {r.period_label}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-zinc-300">{r.department_name}</td>
                    <td className="px-3 py-3 font-mono text-[11px] text-zinc-400">
                      {r.first_login ? new Date(r.first_login).toLocaleString() : "—"}
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-zinc-400">
                      {r.last_logout ? new Date(r.last_logout).toLocaleString() : "—"}
                    </td>
                    <td className="px-3 py-3 font-mono text-zinc-200">{r.total_session_hours}h</td>
                    <td className="px-3 py-3 font-mono font-semibold text-violet-300">
                      {r.total_tracked_hours}h
                    </td>
                    <td className="px-3 py-3 font-mono text-emerald-400">{r.active_hours}h</td>
                    <td className="px-3 py-3 font-mono text-amber-300">{r.idle_hours}h</td>
                    <td className="px-3 py-3 font-mono text-zinc-300">{r.break_hours}h</td>
                    <td className="px-3 py-3 font-mono text-rose-300">{r.overtime_hours}h</td>
                    <td className="px-4 py-3 font-mono text-zinc-300">
                      {r.work_sessions_count} / {r.session_interruptions}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-zinc-800/80 px-5 py-3 text-xs text-zinc-400">
          <span>
            Page {data.page} of {data.total_pages} ({data.total} rows)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={page >= data.total_pages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
}
