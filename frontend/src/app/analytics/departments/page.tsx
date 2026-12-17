"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import {
  DepartmentComparisonChart,
  WorkingVsActiveChart,
} from "@/components/analytics/AnalyticsCharts";
import { AnalyticsFilterBar } from "@/components/analytics/AnalyticsFilterBar";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { DEMO_DEPARTMENT_ANALYTICS } from "@/lib/analytics-demo-data";
import { analyticsService } from "@/lib/analytics-service";
import type {
  AnalyticsDatePreset,
  DepartmentAnalyticsListResponse,
  DepartmentDetailAnalyticsResponse,
} from "@/types/analytics-reporting";

export default function DepartmentAnalyticsPage() {
  const { authToken, isDemoMode, openAuthModal } = useSystemTelemetry();
  const showLive = Boolean(authToken && !isDemoMode);

  const [dateRange, setDateRange] = useState<AnalyticsDatePreset>("30d");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [timezone, setTimezone] = useState("UTC");

  const [data, setData] = useState<DepartmentAnalyticsListResponse>(
    DEMO_DEPARTMENT_ANALYTICS
  );
  const [selectedDeptId, setSelectedDeptId] = useState<string | null>(null);
  const [deptDetail, setDeptDetail] =
    useState<DepartmentDetailAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDepartments = useCallback(async () => {
    if (!showLive || !authToken) {
      setData(DEMO_DEPARTMENT_ANALYTICS);
      setDeptDetail(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await analyticsService.listDepartments(authToken, {
        date_range: dateRange,
        start_date: dateRange === "custom" ? startDate || undefined : undefined,
        end_date: dateRange === "custom" ? endDate || undefined : undefined,
        timezone,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load department analytics."
      );
    } finally {
      setLoading(false);
    }
  }, [showLive, authToken, dateRange, startDate, endDate, timezone]);

  const loadDepartmentDetail = useCallback(
    async (deptId: string) => {
      if (!showLive || !authToken) return;
      try {
        const res = await analyticsService.getDepartmentDetail(authToken, deptId, {
          date_range: dateRange,
          start_date: dateRange === "custom" ? startDate || undefined : undefined,
          end_date: dateRange === "custom" ? endDate || undefined : undefined,
          timezone,
        });
        setDeptDetail(res);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load department details."
        );
      }
    },
    [showLive, authToken, dateRange, startDate, endDate, timezone]
  );

  useEffect(() => {
    void loadDepartments();
  }, [loadDepartments]);

  useEffect(() => {
    if (selectedDeptId) {
      void loadDepartmentDetail(selectedDeptId);
    }
  }, [selectedDeptId, loadDepartmentDetail]);

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      {!showLive ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#C59653]/30 bg-[#C59653]/10 px-4 py-3 text-xs text-[#7A5722]">
          <span>
            <Badge variant="amber">DEMO DATA</Badge> Sign in to inspect permitted department analytics.
          </span>
          <button
            type="button"
            onClick={openAuthModal}
            className="rounded-md bg-[#C99591] px-3 py-1.5 font-medium text-white hover:bg-[#B98283]"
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
        timezone={timezone}
        onTimezoneChange={setTimezone}
        onRefresh={() => void loadDepartments()}
        loading={loading}
        isDemoMode={!showLive}
      />

      {error ? (
        <div className="rounded-lg border border-[#BB6666]/30 bg-[#BB6666]/10 px-4 py-3 text-xs text-[#8C3B3B]">
          {error}
        </div>
      ) : null}

      <DepartmentComparisonChart departments={data.items} />

      <Card>
        <CardHeader
          title="Department Benchmarks"
          subtitle="Click a department row to drill into its employee roster, attendance trends, and active time"
        />
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                <th className="px-4 py-3 font-medium">Department</th>
                <th className="px-3 py-3 font-medium">Employees</th>
                <th className="px-3 py-3 font-medium">Total Working</th>
                <th className="px-3 py-3 font-medium">Avg Working</th>
                <th className="px-3 py-3 font-medium">Active</th>
                <th className="px-3 py-3 font-medium">Idle</th>
                <th className="px-3 py-3 font-medium">Breaks</th>
                <th className="px-3 py-3 font-medium">App Productivity</th>
                <th className="px-3 py-3 font-medium">Task Completion</th>
                <th className="px-4 py-3 font-medium">Attendance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9DED2]">
              {data.items.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-5 py-8 text-center text-[#352C28]0">
                    No departments accessible for your account.
                  </td>
                </tr>
              ) : (
                data.items.map((d) => {
                  const selected = selectedDeptId === d.department_id;
                  return (
                    <tr
                      key={d.department_id}
                      onClick={() => showLive && setSelectedDeptId(d.department_id)}
                      className={`cursor-pointer transition-colors ${
                        selected ? "bg-[#C99591]/12" : "hover:bg-[#E8D9C7]/55"
                      }`}
                    >
                      <td className="px-4 py-3 font-medium text-[#352C28]">
                        <div className="flex items-center gap-1.5">
                          <span>{d.department_name}</span>
                          {showLive ? <ChevronRight className="h-3.5 w-3.5 text-[#352C28]0" /> : null}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-mono text-[#352C28]">{d.employee_count}</td>
                      <td className="px-3 py-3 font-mono text-[#352C28]">{d.total_working_hours}h</td>
                      <td className="px-3 py-3 font-mono text-[#352C28]">{d.avg_working_hours}h</td>
                      <td className="px-3 py-3 font-mono text-[#54856D]">{d.active_hours}h</td>
                      <td className="px-3 py-3 font-mono text-[#8C6429]">{d.idle_hours}h</td>
                      <td className="px-3 py-3 font-mono text-[#8A614A]">{d.break_hours}h</td>
                      <td className="px-3 py-3 font-mono text-[#3E6B55]">
                        {d.productivity_percentage !== null ? `${d.productivity_percentage}%` : "No data"}
                      </td>
                      <td className="px-3 py-3 font-mono text-[#352C28]">
                        {d.task_completion_rate !== null ? `${d.task_completion_rate}%` : "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#352C28]">
                        {d.attendance_percentage !== null ? `${d.attendance_percentage}%` : "—"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {deptDetail ? (
        <div className="space-y-4">
          <WorkingVsActiveChart dailyTrends={deptDetail.daily_trends} />

          <Card>
            <CardHeader
              title={`${deptDetail.department.department_name} — Team Breakdown`}
              subtitle="Employees belonging to selected department"
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                    <th className="px-4 py-2.5">Employee</th>
                    <th className="px-3 py-2.5">Working</th>
                    <th className="px-3 py-2.5">Active</th>
                    <th className="px-3 py-2.5">Productivity</th>
                    <th className="px-3 py-2.5">Tasks Completed</th>
                    <th className="px-4 py-2.5 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9DED2]">
                  {deptDetail.employees.map((e) => (
                    <tr key={e.employee_id}>
                      <td className="px-4 py-2.5 font-medium text-[#352C28]">
                        {e.employee_name} ({e.employee_code})
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[#352C28]">
                        {e.total_working_hours}h
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[#54856D]">
                        {e.active_hours}h
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[#352C28]">
                        {e.productivity_percentage !== null ? `${e.productivity_percentage}%` : "No data"}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[#352C28]">{e.tasks_completed}</td>
                      <td className="px-4 py-2.5 text-right">
                        <Link
                          href={`/analytics/employees/${e.employee_id}`}
                          className="text-[#8A614A] hover:underline"
                        >
                          View Profile
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
