"use client";

import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import {
  AnalyticsFilterBar,
  type FilterOption,
} from "@/components/analytics/AnalyticsFilterBar";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { DEMO_ATTENDANCE_REPORT } from "@/lib/analytics-demo-data";
import { analyticsService } from "@/lib/analytics-service";
import { employeeApi } from "@/lib/employee-service";
import type {
  AnalyticsDatePreset,
  AttendanceReportResponse,
  ReportFormat,
} from "@/types/analytics-reporting";

export default function AttendanceAnalyticsReportsPage() {
  const { authToken, isDemoMode, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const showLive = Boolean(authToken && !isDemoMode);

  const [dateRange, setDateRange] = useState<AnalyticsDatePreset>("30d");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [timezone, setTimezone] = useState("UTC");

  const [departments, setDepartments] = useState<FilterOption[]>([]);
  const [data, setData] = useState<AttendanceReportResponse>(DEMO_ATTENDANCE_REPORT);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    if (!showLive || !authToken) {
      setData(DEMO_ATTENDANCE_REPORT);
      return;
    }
    setLoading(true);
    try {
      const [deptRes, attRes] = await Promise.all([
        employeeApi.listDepartments(authToken, { page_size: 100 }),
        analyticsService.getAttendanceReport(authToken, {
          date_range: dateRange,
          start_date: dateRange === "custom" ? startDate || undefined : undefined,
          end_date: dateRange === "custom" ? endDate || undefined : undefined,
          department_id: departmentId || undefined,
          timezone,
          page_size: 50,
        }),
      ]);
      setDepartments(deptRes.items.map((d) => ({ id: d.id, label: d.name })));
      setData(attRes);
    } catch (err) {
      pushToast({
        title: "Failed to load attendance report",
        message: err instanceof Error ? err.message : "Error",
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [showLive, authToken, dateRange, startDate, endDate, departmentId, timezone, pushToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleExport(fmt: ReportFormat) {
    if (!authToken || !showLive) {
      openAuthModal();
      return;
    }
    try {
      const created = await analyticsService.generateReport(authToken, {
        report_name: "Attendance & Punctuality Report",
        report_category: "attendance",
        file_format: fmt,
        date_range: dateRange,
        start_date: dateRange === "custom" ? startDate || null : null,
        end_date: dateRange === "custom" ? endDate || null : null,
        department_ids: departmentId ? [departmentId] : [],
        timezone,
      });
      await analyticsService.downloadReportFile(
        authToken,
        created.id,
        `attendance_report.${fmt}`
      );
      pushToast({ title: `Downloaded ${fmt.toUpperCase()}`, type: "success" });
    } catch (err) {
      pushToast({
        title: "Export failed",
        message: err instanceof Error ? err.message : "Error",
        type: "error",
      });
    }
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      {!showLive ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <span>
            <Badge variant="amber">DEMO DATA</Badge> Sign in to inspect database attendance rules (temporary agent disconnects are never inferred as absences).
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
        onDateRangeChange={setDateRange}
        startDate={startDate}
        onStartDateChange={setStartDate}
        endDate={endDate}
        onEndDateChange={setEndDate}
        departmentId={departmentId}
        onDepartmentChange={setDepartmentId}
        departments={departments}
        timezone={timezone}
        onTimezoneChange={setTimezone}
        onRefresh={() => void loadData()}
        loading={loading}
        isDemoMode={!showLive}
      />

      <div className="flex flex-wrap items-center justify-end gap-2">
        {(["pdf", "xlsx", "csv"] as const).map((fmt) => (
          <button
            key={fmt}
            type="button"
            onClick={() => void handleExport(fmt)}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-[#111114] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-violet-500/40"
          >
            <Download className="h-3.5 w-3.5 text-violet-400" />
            <span>Export {fmt.toUpperCase()}</span>
          </button>
        ))}
      </div>

      {/* 8 Summary Metrics */}
      <div className="grid gap-3 sm:grid-cols-4 lg:grid-cols-8">
        {[
          ["Present Days", String(data.summary.present_days)],
          ["Absent Days", String(data.summary.absent_days)],
          ["Half Days", String(data.summary.half_days)],
          ["Late Logins", String(data.summary.late_logins)],
          ["Early Logouts", String(data.summary.early_logouts)],
          [
            "Attendance %",
            data.summary.attendance_percentage !== null
              ? `${data.summary.attendance_percentage}%`
              : "—",
          ],
          ["Scheduled Days", String(data.summary.scheduled_working_days)],
          ["Approved Leave", `${data.summary.approved_leave_days}d`],
        ].map(([label, val]) => (
          <Card key={label} className="p-3.5">
            <div className="text-[11px] text-zinc-400">{label}</div>
            <div className="mt-1 font-mono text-lg font-semibold text-zinc-100">
              {val}
            </div>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Monthly Attendance Calendar Grid */}
        <Card className="lg:col-span-2">
          <CardHeader
            title="Attendance Calendar Breakdown"
            subtitle="Daily presence, late logins, absences, and approved leave counts"
          />
          <div className="grid grid-cols-4 gap-2 p-4 sm:grid-cols-7">
            {data.monthly_calendar.slice(-28).map((day) => (
              <div
                key={day.date}
                className="rounded-md border border-zinc-800/80 bg-zinc-950/70 p-2 text-[11px]"
              >
                <div className="font-mono text-zinc-400">{day.date.slice(5)}</div>
                <div className="mt-1 flex flex-wrap gap-1 font-mono text-[10px]">
                  <span className="text-emerald-400">P:{day.present}</span>
                  {day.late > 0 ? <span className="text-amber-300">L:{day.late}</span> : null}
                  {day.absent > 0 ? <span className="text-rose-400">A:{day.absent}</span> : null}
                  {day.on_leave > 0 ? <span className="text-violet-300">Lv:{day.on_leave}</span> : null}
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Department Attendance Comparison */}
        <Card>
          <CardHeader
            title="Department Attendance Comparison"
            subtitle="Attendance % by department"
          />
          <div className="space-y-3 p-4">
            {data.department_comparison.map((d) => (
              <div key={d.department_id} className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-200">{d.department_name}</span>
                  <span className="font-mono text-emerald-400">
                    {d.attendance_percentage !== null ? `${d.attendance_percentage}%` : "—"}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{ width: `${d.attendance_percentage ?? 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Employee Attendance Table */}
      <Card>
        <CardHeader
          title="Employee Attendance & Punctuality Table"
          subtitle="Calculated using existing shift, schedule, holiday, and approved leave rules"
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                <th className="px-4 py-3">Employee</th>
                <th className="px-3 py-3">Department</th>
                <th className="px-3 py-3">Scheduled</th>
                <th className="px-3 py-3">Present</th>
                <th className="px-3 py-3">Absent</th>
                <th className="px-3 py-3">Half Day</th>
                <th className="px-3 py-3">Late Logins</th>
                <th className="px-3 py-3">Early Logouts</th>
                <th className="px-3 py-3">Leaves</th>
                <th className="px-4 py-3">Attendance %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {data.items.map((r) => (
                <tr key={r.employee_id} className="hover:bg-zinc-900/50">
                  <td className="px-4 py-3 font-medium text-zinc-100">
                    {r.employee_name} <span className="text-zinc-500">({r.employee_code})</span>
                  </td>
                  <td className="px-3 py-3 text-zinc-300">{r.department_name}</td>
                  <td className="px-3 py-3 font-mono text-zinc-300">{r.scheduled_working_days}</td>
                  <td className="px-3 py-3 font-mono text-emerald-400">{r.present_days}</td>
                  <td className="px-3 py-3 font-mono text-rose-400">{r.absent_days}</td>
                  <td className="px-3 py-3 font-mono text-amber-300">{r.half_days}</td>
                  <td className="px-3 py-3 font-mono text-amber-300">{r.late_logins}</td>
                  <td className="px-3 py-3 font-mono text-zinc-300">{r.early_logouts}</td>
                  <td className="px-3 py-3 font-mono text-violet-300">{r.approved_leave_days}</td>
                  <td className="px-4 py-3 font-mono font-semibold text-emerald-300">
                    {r.attendance_percentage !== null ? `${r.attendance_percentage}%` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
