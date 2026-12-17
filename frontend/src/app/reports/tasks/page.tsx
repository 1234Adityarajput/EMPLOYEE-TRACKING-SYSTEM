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
import {
  DEMO_PROJECTS_REPORT,
  DEMO_TASKS_REPORT,
} from "@/lib/analytics-demo-data";
import { analyticsService } from "@/lib/analytics-service";
import { employeeApi } from "@/lib/employee-service";
import { taskService } from "@/lib/task-service";
import type {
  AnalyticsDatePreset,
  ProjectPerformanceReportResponse,
  ReportFormat,
  TaskPerformanceReportResponse,
} from "@/types/analytics-reporting";

export default function TaskProjectPerformanceReportsPage() {
  const { authToken, isDemoMode, openAuthModal } = useSystemTelemetry();
  const { pushToast } = useToast();
  const showLive = Boolean(authToken && !isDemoMode);

  const [dateRange, setDateRange] = useState<AnalyticsDatePreset>("30d");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [tab, setTab] = useState<"employee" | "department" | "projects" | "compliance">("employee");

  const [departments, setDepartments] = useState<FilterOption[]>([]);
  const [projectsOpt, setProjectsOpt] = useState<FilterOption[]>([]);
  const [taskData, setTaskData] = useState<TaskPerformanceReportResponse>(DEMO_TASKS_REPORT);
  const [projData, setProjData] = useState<ProjectPerformanceReportResponse>(DEMO_PROJECTS_REPORT);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    if (!showLive || !authToken) {
      setTaskData(DEMO_TASKS_REPORT);
      setProjData(DEMO_PROJECTS_REPORT);
      return;
    }
    setLoading(true);
    try {
      const [deptRes, projListRes, tasksRep, projRep] = await Promise.all([
        employeeApi.listDepartments(authToken, { page_size: 100 }),
        taskService.listProjects(authToken, { page_size: 100 }),
        analyticsService.getTasksReport(authToken, {
          date_range: dateRange,
          start_date: dateRange === "custom" ? startDate || undefined : undefined,
          end_date: dateRange === "custom" ? endDate || undefined : undefined,
          department_id: departmentId || undefined,
          project_id: projectId || undefined,
          timezone,
          page_size: 50,
        }),
        analyticsService.getProjectsReport(authToken, {
          date_range: dateRange,
          start_date: dateRange === "custom" ? startDate || undefined : undefined,
          end_date: dateRange === "custom" ? endDate || undefined : undefined,
          department_id: departmentId || undefined,
          project_id: projectId || undefined,
          timezone,
          page_size: 50,
        }),
      ]);
      setDepartments(deptRes.items.map((d) => ({ id: d.id, label: d.name })));
      setProjectsOpt(projListRes.items.map((p) => ({ id: p.id, label: `${p.code} · ${p.name}` })));
      setTaskData(tasksRep);
      setProjData(projRep);
    } catch (err) {
      pushToast({
        title: "Failed to load task & project reports",
        message: err instanceof Error ? err.message : "Error",
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [showLive, authToken, dateRange, startDate, endDate, departmentId, projectId, timezone, pushToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleExport(fmt: ReportFormat) {
    if (!authToken || !showLive) {
      openAuthModal();
      return;
    }
    const cat = tab === "projects" ? "project_performance" : "task_performance";
    try {
      const created = await analyticsService.generateReport(authToken, {
        report_name: tab === "projects" ? "Project Performance Report" : "Task Performance Report",
        report_category: cat,
        file_format: fmt,
        date_range: dateRange,
        start_date: dateRange === "custom" ? startDate || null : null,
        end_date: dateRange === "custom" ? endDate || null : null,
        department_ids: departmentId ? [departmentId] : [],
        project_ids: projectId ? [projectId] : [],
        grouping: tab === "department" ? "department" : "employee",
        timezone,
      });
      await analyticsService.downloadReportFile(authToken, created.id, `${cat}.${fmt}`);
      pushToast({ title: `Exported ${fmt.toUpperCase()}`, type: "success" });
    } catch (err) {
      pushToast({
        title: "Export failed",
        message: err instanceof Error ? err.message : "Error",
        type: "error",
      });
    }
  }

  const s = taskData.summary;

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      {!showLive ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#C59653]/30 bg-[#C59653]/10 px-4 py-3 text-xs text-[#7A5722]">
          <span>
            <Badge variant="amber">DEMO DATA</Badge> Sign in to inspect real task & project performance reports.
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
        departmentId={departmentId}
        onDepartmentChange={setDepartmentId}
        departments={departments}
        projectId={projectId}
        onProjectChange={setProjectId}
        projects={projectsOpt}
        timezone={timezone}
        onTimezoneChange={setTimezone}
        onRefresh={() => void loadData()}
        loading={loading}
        isDemoMode={!showLive}
      />

      <div className="grid gap-3 sm:grid-cols-4 lg:grid-cols-8">
        {[
          ["Assigned", String(s.total_assigned_tasks ?? 0)],
          ["Completed", String(s.completed_tasks ?? 0)],
          ["In Progress", String(s.in_progress_tasks ?? 0)],
          ["Pending", String(s.pending_tasks ?? 0)],
          ["Overdue", String(s.overdue_tasks ?? 0)],
          ["Awaiting Review", String(s.awaiting_review_tasks ?? 0)],
          ["Avg Cycle", `${s.avg_completion_hours ?? 0}h`],
          ["Est / Actual", `${s.estimated_hours ?? 0}h / ${s.actual_hours ?? 0}h`],
        ].map(([label, val]) => (
          <Card key={label} className="p-3.5">
            <div className="text-[11px] text-[#776B63]">{label}</div>
            <div className="mt-1 font-mono text-base font-semibold text-[#352C28]">{val}</div>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            ["employee", "Employee-Wise Tasks"],
            ["department", "Department-Wise Tasks"],
            ["projects", "Project-Wise Performance"],
            ["compliance", "Deadline Compliance"],
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k as typeof tab)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
                tab === k
                  ? "border-[#D5B9A9] bg-[#C99591]/15 text-[#493A34]"
                  : "border-[#E9DED2] bg-white text-[#776B63]"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {(["pdf", "xlsx", "csv"] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => void handleExport(fmt)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E9DED2] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#352C28] hover:border-[#D5B9A9]"
            >
              <Download className="h-3.5 w-3.5 text-[#B88B72]" />
              <span>Export {fmt.toUpperCase()}</span>
            </button>
          ))}
        </div>
      </div>

      <Card>
        <CardHeader
          title="Task & Project Delivery Matrix"
          subtitle="Task throughput is tracked independently from application-based productivity indicators."
        />
        <div className="overflow-x-auto">
          {tab === "employee" ? (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-3 py-3">Department</th>
                  <th className="px-3 py-3">Assigned</th>
                  <th className="px-3 py-3">Completed</th>
                  <th className="px-3 py-3">In Progress</th>
                  <th className="px-3 py-3">Review</th>
                  <th className="px-3 py-3">Overdue</th>
                  <th className="px-3 py-3">Est / Actual</th>
                  <th className="px-4 py-3">Completion %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9DED2]">
                {taskData.employee_tasks.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-[#352C28]0">
                      No employee task assignments found.
                    </td>
                  </tr>
                ) : (
                  taskData.employee_tasks.map((r) => (
                    <tr key={r.employee_id}>
                      <td className="px-4 py-3 font-medium text-[#352C28]">{r.employee_name}</td>
                      <td className="px-3 py-3 text-[#352C28]">{r.department_name}</td>
                      <td className="px-3 py-3 font-mono text-[#352C28]">{r.total_assigned}</td>
                      <td className="px-3 py-3 font-mono text-[#54856D]">{r.completed}</td>
                      <td className="px-3 py-3 font-mono text-[#8A614A]">{r.in_progress}</td>
                      <td className="px-3 py-3 font-mono text-[#8C6429]">{r.awaiting_review}</td>
                      <td className="px-3 py-3 font-mono text-[#BB6666]">{r.overdue}</td>
                      <td className="px-3 py-3 font-mono text-[#352C28]">
                        {r.estimated_hours}h / {r.actual_hours}h
                      </td>
                      <td className="px-4 py-3 font-mono text-[#3E6B55]">
                        {r.completion_rate !== null ? `${r.completion_rate}%` : "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : tab === "department" ? (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                  <th className="px-4 py-3">Department</th>
                  <th className="px-3 py-3">Assigned</th>
                  <th className="px-3 py-3">Completed</th>
                  <th className="px-3 py-3">Overdue</th>
                  <th className="px-3 py-3">Est / Actual</th>
                  <th className="px-4 py-3">Completion %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9DED2]">
                {taskData.department_tasks.map((d, i) => (
                  <tr key={`${d.department_name}-${i}`}>
                    <td className="px-4 py-3 font-medium text-[#352C28]">{d.department_name}</td>
                    <td className="px-3 py-3 font-mono text-[#352C28]">{d.total_assigned}</td>
                    <td className="px-3 py-3 font-mono text-[#54856D]">{d.completed}</td>
                    <td className="px-3 py-3 font-mono text-[#BB6666]">{d.overdue}</td>
                    <td className="px-3 py-3 font-mono text-[#352C28]">
                      {d.estimated_hours}h / {d.actual_hours}h
                    </td>
                    <td className="px-4 py-3 font-mono text-[#3E6B55]">
                      {d.completion_rate !== null ? `${d.completion_rate}%` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : tab === "projects" ? (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                  <th className="px-4 py-3">Project</th>
                  <th className="px-3 py-3">Department</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Completed / Total</th>
                  <th className="px-3 py-3">Est / Actual</th>
                  <th className="px-4 py-3">Completion %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9DED2]">
                {projData.projects.map((p) => (
                  <tr key={p.project_id}>
                    <td className="px-4 py-3 font-medium text-[#352C28]">
                      {p.project_code} · {p.project_name}
                    </td>
                    <td className="px-3 py-3 text-[#352C28]">{p.department_name}</td>
                    <td className="px-3 py-3 capitalize text-[#352C28]">{p.status}</td>
                    <td className="px-3 py-3 font-mono text-[#352C28]">
                      {p.completed_tasks} / {p.total_tasks}
                    </td>
                    <td className="px-3 py-3 font-mono text-[#352C28]">
                      {p.estimated_hours}h / {p.actual_hours}h
                    </td>
                    <td className="px-4 py-3 font-mono text-[#54856D]">
                      {p.completion_percentage}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[#776B63]">
                  <th className="px-4 py-3">Task</th>
                  <th className="px-3 py-3">Project</th>
                  <th className="px-3 py-3">Assignee</th>
                  <th className="px-3 py-3">Due Date</th>
                  <th className="px-3 py-3">Est / Actual</th>
                  <th className="px-4 py-3">Compliance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9DED2]">
                {taskData.deadline_compliance.map((t) => (
                  <tr key={t.task_id}>
                    <td className="px-4 py-3 font-medium text-[#352C28]">
                      {t.task_code} · {t.title}
                    </td>
                    <td className="px-3 py-3 text-[#352C28]">{t.project_name}</td>
                    <td className="px-3 py-3 text-[#352C28]">{t.assignee}</td>
                    <td className="px-3 py-3 font-mono text-[#776B63]">{t.due_date}</td>
                    <td className="px-3 py-3 font-mono text-[#352C28]">
                      {t.estimated_hours}h / {t.actual_hours}h
                    </td>
                    <td className="px-4 py-3 capitalize">
                      <span
                        className={
                          t.compliance_state === "on_time"
                            ? "text-[#54856D]"
                            : t.compliance_state === "overdue"
                              ? "text-[#BB6666]"
                              : "text-[#8C6429]"
                        }
                      >
                        {t.compliance_state.replace("_", " ")}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </div>
  );
}
