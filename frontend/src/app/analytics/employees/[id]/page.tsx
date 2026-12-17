"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import {
  PeriodTrendBarCard,
  WorkingVsActiveChart,
} from "@/components/analytics/AnalyticsCharts";
import { AnalyticsFilterBar } from "@/components/analytics/AnalyticsFilterBar";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { analyticsService } from "@/lib/analytics-service";
import type {
  AnalyticsDatePreset,
  EmployeeDetailAnalyticsResponse,
} from "@/types/analytics-reporting";

export default function EmployeeDetailAnalyticsPage() {
  const params = useParams<{ id: string }>();
  const employeeId = params?.id ?? "";
  const { authToken, isDemoMode, openAuthModal } = useSystemTelemetry();
  const showLive = Boolean(authToken && !isDemoMode);

  const [dateRange, setDateRange] = useState<AnalyticsDatePreset>("30d");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [timezone, setTimezone] = useState("UTC");

  const [detail, setDetail] = useState<EmployeeDetailAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!showLive || !authToken || !employeeId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await analyticsService.getEmployeeDetail(authToken, employeeId, {
        date_range: dateRange,
        start_date: dateRange === "custom" ? startDate || undefined : undefined,
        end_date: dateRange === "custom" ? endDate || undefined : undefined,
        timezone,
      });
      setDetail(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load employee profile analytics."
      );
    } finally {
      setLoading(false);
    }
  }, [showLive, authToken, employeeId, dateRange, startDate, endDate, timezone]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  if (!showLive) {
    return (
      <div className="mx-auto max-w-[1440px] space-y-4">
        <Card className="p-8 text-center">
          <h2 className="text-sm font-semibold text-[#352C28]">
            Authentication Required for Employee Profile Analytics
          </h2>
          <p className="mt-2 text-xs text-[#776B63]">
            Sign in to view database-driven timelines, application distribution, breaks, attendance, and project contributions.
          </p>
          <button
            type="button"
            onClick={openAuthModal}
            className="mt-4 rounded-md bg-[#C99591] px-4 py-2 text-xs font-medium text-white hover:bg-[#B98283]"
          >
            Sign In
          </button>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/analytics/employees"
          className="inline-flex items-center gap-1.5 text-xs text-[#776B63] hover:text-[#352C28]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Employee Analytics</span>
        </Link>
      </div>

      <AnalyticsFilterBar
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
        startDate={startDate}
        onStartDateChange={setStartDate}
        endDate={endDate}
        onEndDateChange={setEndDate}
        timezone={timezone}
        onTimezoneChange={setTimezone}
        onRefresh={() => void loadDetail()}
        loading={loading}
        isDemoMode={false}
      />

      {error ? (
        <div className="rounded-lg border border-[#BB6666]/30 bg-[#BB6666]/10 px-4 py-3 text-xs text-[#8C3B3B]">
          {error}
        </div>
      ) : null}

      {detail ? (
        <>
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="text-lg font-semibold text-[#352C28]">
                    {detail.employee.employee_name}
                  </h1>
                  <Badge variant="purple">{detail.employee.employee_code}</Badge>
                </div>
                <p className="mt-1 text-xs text-[#776B63]">
                  {detail.employee.department_name} · {detail.employee.designation} · Window:{" "}
                  {detail.start_date} to {detail.end_date}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-4 text-right sm:grid-cols-6">
                <div>
                  <div className="text-[10px] uppercase text-[#352C28]0">Working</div>
                  <div className="font-mono text-sm font-semibold text-[#352C28]">
                    {detail.employee.total_working_hours}h
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[#352C28]0">Active</div>
                  <div className="font-mono text-sm font-semibold text-[#54856D]">
                    {detail.employee.active_hours}h
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[#352C28]0">Idle</div>
                  <div className="font-mono text-sm font-semibold text-[#8C6429]">
                    {detail.employee.idle_hours}h
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[#352C28]0">Breaks</div>
                  <div className="font-mono text-sm font-semibold text-[#8A614A]">
                    {detail.employee.break_hours}h
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[#352C28]0">Productivity</div>
                  <div className="font-mono text-sm font-semibold text-[#3E6B55]">
                    {detail.employee.productivity_percentage !== null
                      ? `${detail.employee.productivity_percentage}%`
                      : "No data"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[#352C28]0">Attendance</div>
                  <div className="font-mono text-sm font-semibold text-[#352C28]">
                    {detail.employee.attendance_percentage !== null
                      ? `${detail.employee.attendance_percentage}%`
                      : "—"}
                  </div>
                </div>
              </div>
            </div>
          </Card>

          <WorkingVsActiveChart dailyTrends={detail.daily_trends} />

          <div className="grid gap-4 lg:grid-cols-2">
            <PeriodTrendBarCard
              title="Weekly Summaries"
              subtitle="Working hours and productivity ratio by week"
              buckets={detail.weekly_summaries}
            />
            <PeriodTrendBarCard
              title="Monthly Summaries"
              subtitle="Working hours and productivity ratio by month"
              buckets={detail.monthly_summaries}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Application Usage Distribution */}
            <Card>
              <CardHeader
                title="Application Usage Distribution"
                subtitle="Non-overlapping foreground software duration"
              />
              <div className="space-y-2.5 p-5">
                {detail.application_distribution.length === 0 ? (
                  <p className="text-xs text-[#352C28]0">No application usage logs recorded.</p>
                ) : (
                  detail.application_distribution.map((app) => (
                    <div key={app.executable_name} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-[#352C28]">
                          {app.application_name}{" "}
                          <span className="text-[#352C28]0">({app.category})</span>
                        </span>
                        <span className="font-mono text-[#352C28]">
                          {app.duration_hours}h ({app.percentage}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E8D9C7]/55">
                        <div
                          className={`h-full rounded-full ${
                            app.category === "productive"
                              ? "bg-[#54856D]"
                              : app.category === "unproductive"
                                ? "bg-[#BB6666]"
                                : "bg-[#C99591]"
                          }`}
                          style={{ width: `${app.percentage}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>

            {/* Project-Wise Contribution */}
            <Card>
              <CardHeader
                title="Project-Wise Contribution"
                subtitle="Assigned tasks and logged hours per project"
              />
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                      <th className="px-4 py-2.5">Project</th>
                      <th className="px-3 py-2.5">Tasks</th>
                      <th className="px-3 py-2.5">Completed</th>
                      <th className="px-4 py-2.5">Est / Logged</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9DED2]">
                    {detail.project_contributions.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-[#352C28]0">
                          No project tasks assigned.
                        </td>
                      </tr>
                    ) : (
                      detail.project_contributions.map((p) => (
                        <tr key={p.project_id}>
                          <td className="px-4 py-2.5 font-medium text-[#352C28]">
                            {p.project_code} · {p.project_name}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[#352C28]">
                            {p.tasks_assigned}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[#54856D]">
                            {p.tasks_completed}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[#352C28]">
                            {p.estimated_hours}h / {p.logged_hours}h
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          {/* Active/Idle Timeline & Break History */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Active / Idle Activity Timeline"
                subtitle="Recent workstation activity events"
              />
              <div className="max-h-72 overflow-y-auto divide-y divide-[#E9DED2]">
                {detail.activity_timeline.length === 0 ? (
                  <p className="p-5 text-xs text-[#352C28]0">No activity events in this window.</p>
                ) : (
                  detail.activity_timeline.map((ev, idx) => (
                    <div
                      key={`${ev.occurred_at}-${idx}`}
                      className="flex items-center justify-between px-4 py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-medium text-[#352C28]">{ev.event_type}</span>
                        {ev.application_name ? (
                          <span className="ml-2 text-[#352C28]0">· {ev.application_name}</span>
                        ) : null}
                      </div>
                      <div className="font-mono text-[#776B63]">
                        {Math.round(ev.duration_seconds / 60)}m ·{" "}
                        {new Date(ev.occurred_at).toLocaleString()}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Break History"
                subtitle="Declared session breaks"
              />
              <div className="max-h-72 overflow-y-auto divide-y divide-[#E9DED2]">
                {detail.break_history.length === 0 ? (
                  <p className="p-5 text-xs text-[#352C28]0">No break records in this window.</p>
                ) : (
                  detail.break_history.map((br) => (
                    <div
                      key={br.id}
                      className="flex items-center justify-between px-4 py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-medium capitalize text-[#352C28]">
                          {br.break_type}
                        </span>
                        {br.reason ? (
                          <span className="ml-2 text-[#352C28]0">· {br.reason}</span>
                        ) : null}
                      </div>
                      <div className="font-mono text-[#776B63]">
                        {br.duration_minutes}m · {new Date(br.started_at).toLocaleString()}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>

          {/* Attendance & Task History */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title="Attendance History" />
              <div className="max-h-72 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                      <th className="px-4 py-2">Date</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Worked</th>
                      <th className="px-4 py-2">Late</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9DED2]">
                    {detail.attendance_history.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-[#352C28]0">
                          No attendance records in this window.
                        </td>
                      </tr>
                    ) : (
                      detail.attendance_history.map((a) => (
                        <tr key={a.attendance_date}>
                          <td className="px-4 py-2 font-mono text-[#352C28]">{a.attendance_date}</td>
                          <td className="px-3 py-2 capitalize text-[#352C28]">{a.status}</td>
                          <td className="px-3 py-2 font-mono text-[#352C28]">
                            {(a.total_working_minutes / 60).toFixed(1)}h
                          </td>
                          <td className="px-4 py-2 font-mono text-[#8C6429]">
                            {a.late_duration_minutes}m
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card>
              <CardHeader title="Task Completion History" />
              <div className="max-h-72 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                      <th className="px-4 py-2">Task</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Due</th>
                      <th className="px-4 py-2">Hours</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9DED2]">
                    {detail.task_history.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-[#352C28]0">
                          No tasks assigned.
                        </td>
                      </tr>
                    ) : (
                      detail.task_history.map((t) => (
                        <tr key={t.task_id}>
                          <td className="px-4 py-2">
                            <div className="font-medium text-[#352C28]">{t.title}</div>
                            <div className="text-[11px] text-[#352C28]0">
                              {t.task_code} · {t.project_name}
                            </div>
                          </td>
                          <td className="px-3 py-2 capitalize text-[#352C28]">
                            {t.status.replace("_", " ")}
                          </td>
                          <td className="px-3 py-2 font-mono text-[#776B63]">{t.due_date}</td>
                          <td className="px-4 py-2 font-mono text-[#352C28]">
                            {t.actual_hours}h / {t.estimated_hours}h
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}
