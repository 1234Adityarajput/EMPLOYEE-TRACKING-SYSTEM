"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import {
  AnalyticsFilterBar,
  type FilterOption,
} from "@/components/analytics/AnalyticsFilterBar";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { DEMO_EMPLOYEE_ANALYTICS } from "@/lib/analytics-demo-data";
import { analyticsService } from "@/lib/analytics-service";
import { employeeApi } from "@/lib/employee-service";
import { taskService } from "@/lib/task-service";
import type {
  AnalyticsDatePreset,
  EmployeeAnalyticsListResponse,
} from "@/types/analytics-reporting";

export default function EmployeeAnalyticsListPage() {
  const { authToken, isDemoMode, openAuthModal } = useSystemTelemetry();
  const showLive = Boolean(authToken && !isDemoMode);

  const [dateRange, setDateRange] = useState<AnalyticsDatePreset>("30d");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [departments, setDepartments] = useState<FilterOption[]>([]);
  const [employeesOpt, setEmployeesOpt] = useState<FilterOption[]>([]);
  const [projects, setProjects] = useState<FilterOption[]>([]);

  const [data, setData] = useState<EmployeeAnalyticsListResponse>(
    DEMO_EMPLOYEE_ANALYTICS
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadFilters = useCallback(async () => {
    if (!authToken || isDemoMode) return;
    try {
      const [deptRes, empRes, projRes] = await Promise.all([
        employeeApi.listDepartments(authToken, { page_size: 100 }),
        employeeApi.listEmployees(authToken, { page_size: 100 }),
        taskService.listProjects(authToken, { page_size: 100 }),
      ]);
      setDepartments(deptRes.items.map((d) => ({ id: d.id, label: d.name })));
      setEmployeesOpt(
        empRes.items.map((e) => ({
          id: e.id,
          label: `${e.employee_code} · ${e.full_name}`,
        }))
      );
      setProjects(
        projRes.items.map((p) => ({ id: p.id, label: `${p.code} · ${p.name}` }))
      );
    } catch {
      // non-fatal
    }
  }, [authToken, isDemoMode]);

  const loadEmployees = useCallback(async () => {
    if (!showLive || !authToken) {
      setData(DEMO_EMPLOYEE_ANALYTICS);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await analyticsService.listEmployees(authToken, {
        date_range: dateRange,
        start_date: dateRange === "custom" ? startDate || undefined : undefined,
        end_date: dateRange === "custom" ? endDate || undefined : undefined,
        department_id: departmentId || undefined,
        employee_id: employeeId || undefined,
        project_id: projectId || undefined,
        search: search || undefined,
        page,
        page_size: 15,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load employee analytics."
      );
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
    employeeId,
    projectId,
    search,
    page,
  ]);

  useEffect(() => {
    void loadFilters();
  }, [loadFilters]);

  useEffect(() => {
    void loadEmployees();
  }, [loadEmployees]);

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      {!showLive ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#C59653]/30 bg-[#C59653]/10 px-4 py-3 text-xs text-[#7A5722]">
          <span>
            <Badge variant="amber">DEMO DATA</Badge> Sign in to inspect real employee productivity records.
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
        employeeId={employeeId}
        onEmployeeChange={(v) => {
          setEmployeeId(v);
          setPage(1);
        }}
        employees={employeesOpt}
        projectId={projectId}
        onProjectChange={(v) => {
          setProjectId(v);
          setPage(1);
        }}
        projects={projects}
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        onRefresh={() => void loadEmployees()}
        loading={loading}
        isDemoMode={!showLive}
      />

      {error ? (
        <div className="rounded-lg border border-[#BB6666]/30 bg-[#BB6666]/10 px-4 py-3 text-xs text-[#8C3B3B]">
          {error}
        </div>
      ) : null}

      <Card>
        <CardHeader
          title="Employee Productivity Matrix"
          subtitle={`Window: ${data.start_date} to ${data.end_date} · Click any employee to open detailed profile analytics`}
          action={<Badge variant={showLive ? "emerald" : "amber"}>{data.total} Employees</Badge>}
        />
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                <th className="px-4 py-3 font-medium">Employee</th>
                <th className="px-3 py-3 font-medium">Department</th>
                <th className="px-3 py-3 font-medium">Designation</th>
                <th className="px-3 py-3 font-medium">Working</th>
                <th className="px-3 py-3 font-medium">Active</th>
                <th className="px-3 py-3 font-medium">Idle</th>
                <th className="px-3 py-3 font-medium">Breaks</th>
                <th className="px-3 py-3 font-medium">Productive Apps</th>
                <th className="px-3 py-3 font-medium">Productivity</th>
                <th className="px-3 py-3 font-medium">Tasks (Done / Pend / Ovd)</th>
                <th className="px-3 py-3 font-medium">Attendance</th>
                <th className="px-4 py-3 font-medium text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9DED2]">
              {data.items.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-5 py-10 text-center text-[#352C28]0">
                    No employees matched the current filters.
                  </td>
                </tr>
              ) : (
                data.items.map((emp) => (
                  <tr key={emp.employee_id} className="hover:bg-[#E8D9C7]/55/50">
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#352C28]">{emp.employee_name}</div>
                      <div className="font-mono text-[11px] text-[#352C28]0">{emp.employee_code}</div>
                    </td>
                    <td className="px-3 py-3 text-[#352C28]">{emp.department_name}</td>
                    <td className="px-3 py-3 text-[#776B63]">{emp.designation}</td>
                    <td className="px-3 py-3 font-mono text-[#352C28]">{emp.total_working_hours}h</td>
                    <td className="px-3 py-3 font-mono text-[#54856D]">{emp.active_hours}h</td>
                    <td className="px-3 py-3 font-mono text-[#8C6429]">{emp.idle_hours}h</td>
                    <td className="px-3 py-3 font-mono text-[#8A614A]">{emp.break_hours}h</td>
                    <td className="px-3 py-3 font-mono text-[#3E6B55]">{emp.productive_app_hours}h</td>
                    <td className="px-3 py-3 font-mono">
                      {emp.productivity_percentage !== null ? (
                        <span className="font-semibold text-[#54856D]">
                          {emp.productivity_percentage}%
                        </span>
                      ) : (
                        <span className="text-[#352C28]0">No data</span>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono text-[#352C28]">
                      <span className="text-[#54856D]">{emp.tasks_completed}</span> /{" "}
                      <span className="text-[#352C28]">{emp.tasks_pending}</span> /{" "}
                      <span className={emp.tasks_overdue > 0 ? "text-[#BB6666]" : "text-[#352C28]0"}>
                        {emp.tasks_overdue}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono">
                      {emp.attendance_percentage !== null ? (
                        <span className="text-[#352C28]">{emp.attendance_percentage}%</span>
                      ) : (
                        <span className="text-[#352C28]0">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {showLive ? (
                        <Link
                          href={`/analytics/employees/${emp.employee_id}`}
                          className="inline-flex items-center gap-1 rounded border border-[#D5B9A9] bg-[#C99591]/12 px-2.5 py-1 text-[11px] font-medium text-[#493A34] hover:bg-[#C99591]/25"
                        >
                          <span>Inspect</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      ) : (
                        <span className="text-[11px] text-[#352C28]0">Sign in</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-[#E9DED2] px-5 py-3 text-xs text-[#776B63]">
          <span>
            Page {data.page} of {data.total_pages} ({data.total} employees)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded border border-[#E9DED2] bg-white px-2.5 py-1 text-[#352C28] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={page >= data.total_pages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 rounded border border-[#E9DED2] bg-white px-2.5 py-1 text-[#352C28] disabled:opacity-40"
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
