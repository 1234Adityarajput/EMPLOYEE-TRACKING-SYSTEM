"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  Calendar as CalendarIcon,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  FolderKanban,
  Kanban,
  ListTodo,
  PlayCircle,
  Plus,
  Search,
  Sparkles,
  Table2,
  Users,
} from "lucide-react";
import { useSystemTelemetry } from "@/components/layout/AppShell";
import { ProjectFormModal, type ProjectFormValues } from "@/components/tasks/ProjectFormModal";
import { TaskAnalyticsCharts } from "@/components/tasks/TaskAnalyticsCharts";
import { TaskCalendarView } from "@/components/tasks/TaskCalendarView";
import { TaskDetailDrawer } from "@/components/tasks/TaskDetailDrawer";
import { TaskFormModal, type TaskFormValues } from "@/components/tasks/TaskFormModal";
import { TaskKanbanBoard } from "@/components/tasks/TaskKanbanBoard";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { employeeApi } from "@/lib/employee-service";
import {
  buildDemoCalendar,
  buildDemoTaskAnalytics,
  buildDemoTaskDetail,
  buildDemoWorkload,
} from "@/lib/task-demo-data";
import { taskService } from "@/lib/task-service";
import type { DepartmentRead, EmployeeListItem } from "@/types/employee-management";
import type {
  EmployeeWorkloadItem,
  MyTasksResponse,
  ProjectRead,
  ProjectStatus,
  TaskAnalyticsResponse,
  TaskCalendarItem,
  TaskDateRangeFilter,
  TaskDetailResponse,
  TaskPriority,
  TaskStatus,
  TaskSummaryRead,
} from "@/types/task-management";

type WorkspaceTab = "tasks" | "projects" | "my_tasks" | "calendar" | "workload";
type TaskViewMode = "table" | "kanban";

const STATUS_BADGE: Record<TaskStatus, string> = {
  to_do: "border-[#D5B9A9] bg-[#E6D8CA] text-[#352C28]",
  in_progress: "border-[#D5B9A9] bg-[#C99591]/15 text-[#8A614A]",
  blocked: "border-[#BB6666]/35 bg-[#BB6666]/14 text-[#9E4949]",
  submitted: "border-[#C59653]/35 bg-[#C59653]/14 text-[#8C6429]",
  under_review: "border-indigo-500/40 bg-[#7189A8]/14 text-[#4E698A]",
  completed: "border-[#54856D]/35 bg-[#54856D]/14 text-[#3E6B55]",
  rejected: "border-orange-500/40 bg-[#B88B72]/15 text-[#8A614A]",
};

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  critical: "text-[#BB6666]",
  high: "text-[#A87A35]",
  medium: "text-[#B88B72]",
  low: "text-[#776B63]",
};

function fmtHours(sec: number): string {
  return `${(sec / 3600).toFixed(1)}h`;
}

export default function TasksAndProjectsPage() {
  const {
    authToken,
    currentUser,
    isDemoMode,
    setDemoMode,
    openAuthModal,
    demoEmployees,
    demoDepartments,
    demoProjects,
    setDemoProjects,
    demoTasks,
    setDemoTasks,
    demoMilestones,
    refreshNotifications,
  } = useSystemTelemetry();
  const { pushToast } = useToast();

  const isPrivileged =
    isDemoMode ||
    currentUser?.role === "admin" ||
    currentUser?.role === "manager";
  const showLive = Boolean(authToken && !isDemoMode);

  const [tab, setTab] = useState<WorkspaceTab>("tasks");
  const [taskView, setTaskView] = useState<TaskViewMode>("table");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Date filter for KPI + charts
  const [dateRange, setDateRange] = useState<TaskDateRangeFilter>("month");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");

  // Task listing filters
  const [search, setSearch] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | "">("");
  const [statusFilter, setStatusFilter] = useState<TaskStatus | "">("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"due_date" | "priority" | "created_at">(
    "due_date"
  );
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);

  // Live datasets
  const [liveProjects, setLiveProjects] = useState<ProjectRead[]>([]);
  const [liveTasks, setLiveTasks] = useState<TaskSummaryRead[]>([]);
  const [liveTaskTotal, setLiveTaskTotal] = useState(0);
  const [liveTaskPages, setLiveTaskPages] = useState(1);
  const [liveAnalytics, setLiveAnalytics] = useState<TaskAnalyticsResponse | null>(
    null
  );
  const [liveMyTasks, setLiveMyTasks] = useState<MyTasksResponse | null>(null);
  const [liveCalendar, setLiveCalendar] = useState<TaskCalendarItem[]>([]);
  const [liveWorkload, setLiveWorkload] = useState<EmployeeWorkloadItem[]>([]);
  const [liveDepartments, setLiveDepartments] = useState<DepartmentRead[]>([]);
  const [liveEmployees, setLiveEmployees] = useState<EmployeeListItem[]>([]);

  // Calendar filters
  const [calProjectFilter, setCalProjectFilter] = useState("");
  const [calEmployeeFilter, setCalEmployeeFilter] = useState("");

  // Modals & Drawers
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectRead | null>(null);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskSummaryRead | null>(null);
  const [editingTaskDetail, setEditingTaskDetail] =
    useState<TaskDetailResponse | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerDetail, setDrawerDetail] = useState<TaskDetailResponse | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<{
    kind: "task" | "project";
    id: string;
    label: string;
  } | null>(null);

  const loadLiveWorkspace = useCallback(async () => {
    if (!authToken || isDemoMode) return;
    setLoading(true);
    setError(null);
    try {
      const [
        projRes,
        taskRes,
        myRes,
        calRes,
        deptRes,
        empRes,
      ] = await Promise.all([
        taskService.listProjects(authToken, { page_size: 100 }),
        taskService.listTasks(authToken, {
          search: search || undefined,
          project_id: projectFilter || undefined,
          employee_id: employeeFilter || undefined,
          department_id: departmentFilter || undefined,
          priority: priorityFilter || undefined,
          status: statusFilter || undefined,
          overdue_only: overdueOnly,
          sort_by: sortBy,
          sort_order: sortOrder,
          page,
          page_size: taskView === "kanban" ? 100 : 12,
        }),
        taskService.getMyTasks(authToken),
        taskService.getCalendar(authToken, {
          project_id: calProjectFilter || undefined,
          employee_id: calEmployeeFilter || undefined,
        }),
        employeeApi.listDepartments(authToken, { page_size: 100 }),
        isPrivileged
          ? employeeApi.listEmployees(authToken, { page_size: 100 })
          : Promise.resolve({ items: [], total: 0, page: 1, page_size: 100, total_pages: 1 }),
      ]);

      setLiveProjects(projRes.items);
      setLiveTasks(taskRes.items);
      setLiveTaskTotal(taskRes.total);
      setLiveTaskPages(taskRes.total_pages);
      setLiveMyTasks(myRes);
      setLiveCalendar(calRes);
      setLiveDepartments(deptRes.items);
      setLiveEmployees(empRes.items);

      if (isPrivileged) {
        const [analyticsRes, workloadRes] = await Promise.all([
          taskService.getAnalytics(authToken, {
            date_range: dateRange,
            start_date: dateRange === "custom" ? customStart || undefined : undefined,
            end_date: dateRange === "custom" ? customEnd || undefined : undefined,
            department_id: departmentFilter || undefined,
            project_id: projectFilter || undefined,
          }),
          taskService.getWorkload(authToken, departmentFilter || undefined),
        ]);
        setLiveAnalytics(analyticsRes);
        setLiveWorkload(workloadRes);
      } else {
        setLiveAnalytics(buildDemoTaskAnalytics(myRes.items));
        setLiveWorkload([]);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load tasks & projects."
      );
    } finally {
      setLoading(false);
    }
  }, [
    authToken,
    isDemoMode,
    isPrivileged,
    search,
    projectFilter,
    employeeFilter,
    departmentFilter,
    priorityFilter,
    statusFilter,
    overdueOnly,
    sortBy,
    sortOrder,
    page,
    taskView,
    dateRange,
    customStart,
    customEnd,
    calProjectFilter,
    calEmployeeFilter,
  ]);

  useEffect(() => {
    void loadLiveWorkspace();
  }, [loadLiveWorkspace]);

  // Filtered demo tasks
  const filteredDemoTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return demoTasks
      .filter((t) => !t.is_archived)
      .filter((t) =>
        q
          ? t.title.toLowerCase().includes(q) ||
            t.task_code.toLowerCase().includes(q)
          : true
      )
      .filter((t) => (projectFilter ? t.project_id === projectFilter : true))
      .filter((t) =>
        employeeFilter ? t.assigned_employee_id === employeeFilter : true
      )
      .filter((t) => (departmentFilter ? t.department_id === departmentFilter : true))
      .filter((t) => (priorityFilter ? t.priority === priorityFilter : true))
      .filter((t) => (statusFilter ? t.status === statusFilter : true))
      .filter((t) =>
        overdueOnly ? t.is_overdue && t.status !== "completed" : true
      )
      .sort((a, b) => {
        const cmp =
          sortBy === "due_date"
            ? a.due_date.localeCompare(b.due_date)
            : sortBy === "created_at"
              ? a.created_at.localeCompare(b.created_at)
              : a.priority.localeCompare(b.priority);
        return sortOrder === "asc" ? cmp : -cmp;
      });
  }, [
    demoTasks,
    search,
    projectFilter,
    employeeFilter,
    departmentFilter,
    priorityFilter,
    statusFilter,
    overdueOnly,
    sortBy,
    sortOrder,
  ]);

  const projects = showLive ? liveProjects : demoProjects;
  const tasks = showLive ? liveTasks : filteredDemoTasks;
  const departments = showLive ? liveDepartments : demoDepartments;
  const employees = showLive ? liveEmployees : demoEmployees;

  const analytics: TaskAnalyticsResponse = useMemo(() => {
    if (showLive && liveAnalytics) return liveAnalytics;
    return buildDemoTaskAnalytics(demoTasks.filter((t) => !t.is_archived));
  }, [showLive, liveAnalytics, demoTasks]);

  const myTasksSummary: MyTasksResponse = useMemo(() => {
    if (showLive && liveMyTasks) return liveMyTasks;
    const today = new Date().toISOString().slice(0, 10);
    const items = demoTasks.filter((t) => !t.is_archived);
    return {
      total_assigned: items.length,
      pending_count: items.filter((t) => t.status === "to_do").length,
      in_progress_count: items.filter((t) => t.status === "in_progress").length,
      due_today_count: items.filter(
        (t) => t.due_date === today && t.status !== "completed"
      ).length,
      overdue_count: items.filter((t) => t.is_overdue && t.status !== "completed")
        .length,
      completed_count: items.filter((t) => t.status === "completed").length,
      items,
    };
  }, [showLive, liveMyTasks, demoTasks]);

  const calendarItems = useMemo(() => {
    if (showLive) return liveCalendar;
    return buildDemoCalendar(demoTasks, demoMilestones, demoProjects).filter(
      (item) =>
        (!calProjectFilter || item.project_id === calProjectFilter) &&
        (!calEmployeeFilter || item.assigned_employee_id === calEmployeeFilter)
    );
  }, [
    showLive,
    liveCalendar,
    demoTasks,
    demoMilestones,
    demoProjects,
    calProjectFilter,
    calEmployeeFilter,
  ]);

  const workloadItems = useMemo(() => {
    if (showLive) return liveWorkload;
    return buildDemoWorkload(demoTasks.filter((t) => !t.is_archived));
  }, [showLive, liveWorkload, demoTasks]);

  const openTaskDrawer = useCallback(
    async (taskOrId: TaskSummaryRead | string) => {
      const id = typeof taskOrId === "string" ? taskOrId : taskOrId.id;
      setDrawerOpen(true);
      if (showLive && authToken) {
        setDrawerLoading(true);
        try {
          const detail = await taskService.getTaskDetail(authToken, id);
          setDrawerDetail(detail);
        } catch (err) {
          pushToast({
            type: "error",
            title: "Unable to open task",
            message: err instanceof Error ? err.message : "Failed to load task.",
          });
          setDrawerOpen(false);
        } finally {
          setDrawerLoading(false);
        }
      } else {
        const found = demoTasks.find((t) => t.id === id);
        if (found) setDrawerDetail(buildDemoTaskDetail(found));
      }
    },
    [showLive, authToken, demoTasks, pushToast]
  );

  // Handlers
  const handleSaveProject = async (values: ProjectFormValues) => {
    setBusy(true);
    try {
      if (showLive && authToken) {
        if (editingProject) {
          await taskService.updateProject(authToken, editingProject.id, {
            name: values.name,
            description: values.description || null,
            client_name: values.client_name || null,
            start_date: values.start_date,
            end_date: values.end_date || null,
            project_manager_id: values.project_manager_id || null,
            department_id: values.department_id || null,
            assigned_employee_ids: values.assigned_employee_ids,
            priority: values.priority,
            status: values.status,
          });
          pushToast({ type: "success", title: "Project updated" });
        } else {
          await taskService.createProject(authToken, {
            name: values.name,
            code: values.code,
            description: values.description || null,
            client_name: values.client_name || null,
            start_date: values.start_date,
            end_date: values.end_date || null,
            project_manager_id: values.project_manager_id || null,
            department_id: values.department_id || null,
            assigned_employee_ids: values.assigned_employee_ids,
            priority: values.priority,
            status: values.status,
          });
          pushToast({ type: "success", title: "Project created" });
        }
        await loadLiveWorkspace();
      } else {
        const deptName =
          demoDepartments.find((d) => d.id === values.department_id)?.name ??
          null;
        const mgrName =
          demoEmployees.find((e) => e.id === values.project_manager_id)?.full_name ??
          null;
        if (editingProject) {
          setDemoProjects((prev) =>
            prev.map((p) =>
              p.id === editingProject.id
                ? {
                    ...p,
                    name: values.name,
                    description: values.description || null,
                    client_name: values.client_name || null,
                    start_date: values.start_date,
                    end_date: values.end_date || null,
                    project_manager_id: values.project_manager_id || null,
                    project_manager_name: mgrName,
                    department_id: values.department_id || null,
                    department_name: deptName,
                    priority: values.priority,
                    status: values.status,
                  }
                : p
            )
          );
          pushToast({ type: "success", title: "Demo project updated" });
        } else {
          const created: ProjectRead = {
            id: `demo-proj-${Date.now()}`,
            name: values.name,
            code: values.code,
            description: values.description || null,
            client_name: values.client_name || null,
            start_date: values.start_date,
            end_date: values.end_date || null,
            project_manager_id: values.project_manager_id || null,
            project_manager_name: mgrName,
            department_id: values.department_id || null,
            department_name: deptName,
            priority: values.priority,
            status: values.status,
            member_count: values.assigned_employee_ids.length,
            total_tasks: 0,
            completed_tasks: 0,
            pending_tasks: 0,
            overdue_tasks: 0,
            progress_percent: 0,
            created_at: new Date().toISOString(),
            is_demo: true,
          };
          setDemoProjects((prev) => [created, ...prev]);
          pushToast({ type: "success", title: "Demo project created" });
        }
      }
      setProjectModalOpen(false);
      setEditingProject(null);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Save failed",
        message: err instanceof Error ? err.message : "Could not save project.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTask = async (values: TaskFormValues) => {
    setBusy(true);
    try {
      if (showLive && authToken) {
        if (editingTask) {
          await taskService.updateTask(authToken, editingTask.id, {
            title: values.title,
            description: values.description || null,
            additional_instructions: values.additional_instructions || null,
            category: values.category,
            project_id: values.project_id,
            assigned_employee_id: values.assigned_employee_id || null,
            department_id: values.department_id || null,
            priority: values.priority,
            start_date: values.start_date,
            due_date: values.due_date,
            estimated_hours: values.estimated_hours,
          });
          pushToast({ type: "success", title: "Task updated" });
        } else {
          await taskService.createTask(authToken, {
            title: values.title,
            description: values.description || null,
            additional_instructions: values.additional_instructions || null,
            category: values.category,
            project_id: values.project_id,
            assigned_employee_id: values.assigned_employee_id || null,
            department_id: values.department_id || null,
            priority: values.priority,
            status: values.status,
            start_date: values.start_date,
            due_date: values.due_date,
            estimated_hours: values.estimated_hours,
          });
          pushToast({ type: "success", title: "Task created & assigned" });
        }
        await Promise.all([loadLiveWorkspace(), refreshNotifications()]);
      } else {
        const proj = demoProjects.find((p) => p.id === values.project_id);
        const emp = demoEmployees.find(
          (e) => e.id === values.assigned_employee_id
        );
        const dept = demoDepartments.find((d) => d.id === values.department_id);
        if (editingTask) {
          setDemoTasks((prev) =>
            prev.map((t) =>
              t.id === editingTask.id
                ? {
                    ...t,
                    title: values.title,
                    category: values.category,
                    project_id: values.project_id,
                    project_name: proj?.name ?? t.project_name,
                    project_code: proj?.code ?? t.project_code,
                    assigned_employee_id: values.assigned_employee_id || null,
                    assigned_employee_name: emp?.full_name ?? null,
                    assigned_employee_code: emp?.employee_code ?? null,
                    department_id: values.department_id || null,
                    department_name: dept?.name ?? emp?.department_name ?? null,
                    priority: values.priority,
                    start_date: values.start_date,
                    due_date: values.due_date,
                    estimated_hours: values.estimated_hours,
                  }
                : t
            )
          );
          pushToast({ type: "success", title: "Demo task updated" });
        } else {
          const created: TaskSummaryRead = {
            id: `demo-task-${Date.now()}`,
            task_code: `TSK-${210 + demoTasks.length}`,
            title: values.title,
            category: values.category,
            project_id: values.project_id,
            project_name: proj?.name ?? "Demo Project",
            project_code: proj?.code ?? "DEMO",
            assigned_employee_id: values.assigned_employee_id || null,
            assigned_employee_name: emp?.full_name ?? null,
            assigned_employee_code: emp?.employee_code ?? null,
            department_id: values.department_id || null,
            department_name: dept?.name ?? emp?.department_name ?? null,
            priority: values.priority,
            status: values.status,
            start_date: values.start_date,
            due_date: values.due_date,
            is_overdue: values.due_date < new Date().toISOString().slice(0, 10),
            estimated_hours: values.estimated_hours,
            actual_seconds: 0,
            progress_percent: 0,
            is_archived: false,
            created_at: new Date().toISOString(),
            is_demo: true,
          };
          setDemoTasks((prev) => [created, ...prev]);
          pushToast({ type: "success", title: "Demo task created" });
        }
      }
      setTaskModalOpen(false);
      setEditingTask(null);
      setEditingTaskDetail(null);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Save failed",
        message: err instanceof Error ? err.message : "Could not save task.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleTransitionStatus = async (
    task: TaskSummaryRead,
    targetStatus: TaskStatus,
    progressPercent?: number,
    workNotes?: string
  ) => {
    setBusy(true);
    try {
      if (showLive && authToken) {
        await taskService.updateTaskStatus(authToken, task.id, {
          status: targetStatus,
          progress_percent: progressPercent,
          work_notes: workNotes,
        });
        await loadLiveWorkspace();
        if (drawerOpen && drawerDetail?.task.id === task.id) {
          const fresh = await taskService.getTaskDetail(authToken, task.id);
          setDrawerDetail(fresh);
        }
      } else {
        setDemoTasks((prev) =>
          prev.map((t) =>
            t.id === task.id
              ? {
                  ...t,
                  status: targetStatus,
                  progress_percent:
                    targetStatus === "completed"
                      ? 100
                      : (progressPercent ?? t.progress_percent),
                }
              : t
          )
        );
        if (drawerOpen && drawerDetail?.task.id === task.id) {
          setDrawerDetail((prev) =>
            prev
              ? {
                  ...prev,
                  work_notes: workNotes ?? prev.work_notes,
                  task: {
                    ...prev.task,
                    status: targetStatus,
                    progress_percent:
                      progressPercent ?? prev.task.progress_percent,
                  },
                }
              : null
          );
        }
      }
      pushToast({
        type: "success",
        title: `Moved to ${targetStatus.replace("_", " ")}`,
      });
    } catch (err) {
      pushToast({
        type: "error",
        title: "Transition blocked",
        message:
          err instanceof Error ? err.message : "Invalid status transition.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    setBusy(true);
    try {
      if (showLive && authToken) {
        if (archiveTarget.kind === "project") {
          await taskService.archiveProject(authToken, archiveTarget.id);
        } else {
          await taskService.deleteTask(authToken, archiveTarget.id);
        }
        await loadLiveWorkspace();
      } else if (archiveTarget.kind === "project") {
        setDemoProjects((prev) =>
          prev.map((p) =>
            p.id === archiveTarget.id
              ? { ...p, status: "archived" as ProjectStatus }
              : p
          )
        );
      } else {
        setDemoTasks((prev) =>
          prev.map((t) =>
            t.id === archiveTarget.id ? { ...t, is_archived: true } : t
          )
        );
      }
      pushToast({
        type: "success",
        title: `${archiveTarget.kind === "project" ? "Project" : "Task"} archived`,
      });
      setArchiveTarget(null);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Archive failed",
        message: err instanceof Error ? err.message : "Action failed.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = async () => {
    if (showLive && authToken) {
      try {
        await taskService.exportTasksCsv(authToken, {
          search: search || undefined,
          project_id: projectFilter || undefined,
          employee_id: employeeFilter || undefined,
          department_id: departmentFilter || undefined,
          priority: priorityFilter || undefined,
          status: statusFilter || undefined,
          overdue_only: overdueOnly,
        });
        pushToast({ type: "success", title: "Exported tasks CSV" });
      } catch (err) {
        pushToast({
          type: "error",
          title: "Export failed",
          message: err instanceof Error ? err.message : "CSV export failed.",
        });
      }
    } else {
      const header = "Task Code,Title,Project,Employee,Priority,Status,Due Date\n";
      const rows = tasks
        .map(
          (t) =>
            `"${t.task_code}","${t.title.replace(/"/g, '""')}","${t.project_name}","${t.assigned_employee_name ?? "Unassigned"}","${t.priority}","${t.status}","${t.due_date}"`
        )
        .join("\n");
      const blob = new Blob([header + rows], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "workforce360_demo_tasks.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      pushToast({ type: "success", title: "Exported demo tasks CSV" });
    }
  };

  if (!authToken && !isDemoMode) {
    return (
      <div className="mx-auto max-w-2xl py-16">
        <Card>
          <div className="space-y-4 p-5 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#D5B9A9] bg-[#C99591]/12 text-[#8A614A]">
              <FolderKanban className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-semibold text-[#352C28]">
              Tasks & Project Management
            </h1>
            <p className="text-sm text-[#776B63]">
              Sign in with your Workforce360 account to manage real projects,
              task assignments, approvals, and time tracking — or launch Demo
              Mode with clearly labeled sample records.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={openAuthModal}
                className="rounded-lg bg-[#C99591] px-4 py-2 text-xs font-medium text-white hover:bg-[#B98283]"
              >
                Sign In to Live Backend
              </button>
              <button
                type="button"
                onClick={() => setDemoMode(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#C59653]/35 bg-[#C59653]/10 px-4 py-2 text-xs font-medium text-[#8C6429] hover:bg-[#C59653]/22"
              >
                <Sparkles className="h-3.5 w-3.5" /> Enter Demo Mode
              </button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-[#352C28]">
              Tasks & Projects
            </h1>
            {isDemoMode ? (
              <span className="rounded-md border border-[#C59653]/35 bg-[#C59653]/10 px-2 py-0.5 text-[11px] font-medium text-[#8C6429]">
                DEMO MODE
              </span>
            ) : (
              <span className="rounded-md border border-[#54856D]/35 bg-[#54856D]/10 px-2 py-0.5 text-[11px] font-medium text-[#3E6B55]">
                LIVE DATABASE
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#776B63]">
            Assign deliverables, track project velocity, review submissions, and
            balance team workload.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E9DED2] bg-[#E8D9C7]/55 px-3 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          {isPrivileged && (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditingProject(null);
                  setProjectModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D5B9A9] bg-[#E8D9C7]/55 px-3 py-2 text-xs font-medium text-[#352C28] hover:bg-[#E8D9C7]/75"
              >
                <Plus className="h-3.5 w-3.5" /> New Project
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingTask(null);
                  setEditingTaskDetail(null);
                  setTaskModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#C99591] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#B98283]"
              >
                <Plus className="h-3.5 w-3.5" /> Create Task
              </button>
            </>
          )}
        </div>
      </div>

      {isDemoMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C59653]/30 bg-[#C59653]/10 px-4 py-2.5 text-xs text-[#7A5722]">
          <span>
            Viewing simulated <strong>DEMO</strong> tasks, projects, and workload
            analytics. No live PostgreSQL records are shown here.
          </span>
          <button
            type="button"
            onClick={() => (authToken ? setDemoMode(false) : openAuthModal())}
            className="rounded border border-amber-400/40 px-2.5 py-1 font-medium text-[#7A5722] hover:bg-[#C59653]/22"
          >
            {authToken ? "Switch to Live Data" : "Sign In for Live Data"}
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#BB6666]/35 bg-[#BB6666]/10 px-4 py-3 text-xs text-[#9E4949]">
          {error}
        </div>
      )}

      {/* 6 KPI Cards + Date Range Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#E9DED2] bg-white p-1 text-xs">
          {(
            [
              { id: "today", label: "Today" },
              { id: "week", label: "This Week" },
              { id: "month", label: "This Month" },
              { id: "custom", label: "Custom" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setDateRange(f.id)}
              className={`rounded-md px-3 py-1 transition ${
                dateRange === f.id
                  ? "bg-[#C99591] text-white"
                  : "text-[#776B63] hover:text-[#352C28]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {dateRange === "custom" && (
          <div className="flex items-center gap-2 text-xs">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-lg border border-[#E9DED2] bg-white px-2.5 py-1 text-[#352C28]"
            />
            <span className="text-[#352C28]0">to</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-lg border border-[#E9DED2] bg-white px-2.5 py-1 text-[#352C28]"
            />
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {[
          {
            label: "Total Tasks",
            value: analytics.total_tasks,
            icon: ListTodo,
            accent: "text-[#352C28]",
          },
          {
            label: "Pending Tasks",
            value: analytics.pending_tasks,
            icon: Clock,
            accent: "text-[#352C28]",
          },
          {
            label: "In Progress",
            value: analytics.in_progress_tasks,
            icon: PlayCircle,
            accent: "text-[#B88B72]",
          },
          {
            label: "Completed Tasks",
            value: analytics.completed_tasks,
            icon: CheckCircle2,
            accent: "text-[#54856D]",
          },
          {
            label: "Overdue Tasks",
            value: analytics.overdue_tasks,
            icon: AlertTriangle,
            accent: "text-[#BB6666]",
          },
          {
            label: "Awaiting Review",
            value: analytics.awaiting_review_tasks,
            icon: ClipboardCheck,
            accent: "text-[#A87A35]",
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label}>
              <div className="flex items-center justify-between p-4">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[#776B63]">
                    {kpi.label}
                  </p>
                  <p className={`mt-1 text-2xl font-semibold ${kpi.accent}`}>
                    {kpi.value}
                  </p>
                </div>
                <Icon className={`h-5 w-5 ${kpi.accent}`} />
              </div>
            </Card>
          );
        })}
      </div>

      {/* Analytics Charts */}
      <TaskAnalyticsCharts analytics={analytics} />

      {/* Workspace Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E9DED2] pb-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "tasks" as const, label: "All Tasks", icon: ListTodo },
            { id: "projects" as const, label: "Projects", icon: FolderKanban },
            { id: "my_tasks" as const, label: "My Tasks", icon: ClipboardCheck },
            { id: "calendar" as const, label: "Task Calendar", icon: CalendarIcon },
            ...(isPrivileged
              ? [{ id: "workload" as const, label: "Employee Workload", icon: Users }]
              : []),
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  tab === item.id
                    ? "bg-[#C99591]/20 text-[#8A614A] ring-1 ring-purple-500/40"
                    : "text-[#776B63] hover:bg-[#E8D9C7]/55 hover:text-[#352C28]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {tab === "tasks" && (
          <div className="flex overflow-hidden rounded-lg border border-[#E9DED2] bg-white text-xs">
            <button
              type="button"
              onClick={() => setTaskView("table")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 ${
                taskView === "table"
                  ? "bg-[#C99591] text-white"
                  : "text-[#776B63] hover:text-[#352C28]"
              }`}
            >
              <Table2 className="h-3.5 w-3.5" /> Table
            </button>
            <button
              type="button"
              onClick={() => setTaskView("kanban")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 ${
                taskView === "kanban"
                  ? "bg-[#C99591] text-white"
                  : "text-[#776B63] hover:text-[#352C28]"
              }`}
            >
              <Kanban className="h-3.5 w-3.5" /> Kanban Board
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: ALL TASKS (TABLE + KANBAN) */}
      {tab === "tasks" && (
        <div className="space-y-4">
          <div className="grid gap-2.5 rounded-xl border border-[#E9DED2] bg-[#FAF7F2] p-3 md:grid-cols-6">
            <div className="relative md:col-span-2">
              <Search className="absolute top-2.5 left-3 h-3.5 w-3.5 text-[#352C28]0" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search title or TSK code..."
                className="w-full rounded-lg border border-[#E9DED2] bg-white py-1.5 pr-3 pl-8 text-xs text-[#352C28]"
              />
            </div>

            <select
              value={projectFilter}
              onChange={(e) => {
                setProjectFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
            >
              <option value="">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <select
              value={departmentFilter}
              onChange={(e) => {
                setDepartmentFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value as TaskPriority | "");
                setPage(1);
              }}
              className="rounded-lg border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
            >
              <option value="">All Priorities</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as TaskStatus | "");
                setPage(1);
              }}
              className="rounded-lg border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
            >
              <option value="">All Statuses</option>
              <option value="to_do">To Do</option>
              <option value="in_progress">In Progress</option>
              <option value="blocked">Blocked</option>
              <option value="submitted">Submitted</option>
              <option value="under_review">Under Review</option>
              <option value="completed">Completed</option>
              <option value="rejected">Rejected</option>
            </select>

            {employees.length > 0 && (
              <select
                value={employeeFilter}
                onChange={(e) => {
                  setEmployeeFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
              >
                <option value="">All Employees</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name}
                  </option>
                ))}
              </select>
            )}

            <label className="flex items-center gap-2 px-2 text-xs text-[#352C28]">
              <input
                type="checkbox"
                checked={overdueOnly}
                onChange={(e) => {
                  setOverdueOnly(e.target.checked);
                  setPage(1);
                }}
                className="accent-rose-500"
              />
              Overdue Only
            </label>

            <select
              value={`${sortBy}:${sortOrder}`}
              onChange={(e) => {
                const [f, o] = e.target.value.split(":") as [
                  "due_date" | "priority" | "created_at",
                  "asc" | "desc",
                ];
                setSortBy(f);
                setSortOrder(o);
              }}
              className="rounded-lg border border-[#E9DED2] bg-white px-2.5 py-1.5 text-xs text-[#352C28]"
            >
              <option value="due_date:asc">Sort: Due Date (Soonest)</option>
              <option value="due_date:desc">Sort: Due Date (Latest)</option>
              <option value="priority:desc">Sort: Priority</option>
              <option value="created_at:desc">Sort: Newest Created</option>
            </select>
          </div>

          {loading ? (
            <Card>
              <div className="py-10 text-center text-xs text-[#776B63]">
                Loading tasks...
              </div>
            </Card>
          ) : taskView === "kanban" ? (
            <TaskKanbanBoard
              tasks={tasks}
              onOpenTask={(t) => void openTaskDrawer(t)}
              onTransitionStatus={handleTransitionStatus}
            />
          ) : (
            <Card>
              <div className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[11px] uppercase tracking-wider text-[#776B63]">
                      <tr>
                        <th className="px-4 py-3">Task ID</th>
                        <th className="px-4 py-3">Task Title</th>
                        <th className="px-4 py-3">Project</th>
                        <th className="px-4 py-3">Assigned Employee</th>
                        <th className="px-4 py-3">Department</th>
                        <th className="px-4 py-3">Priority</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Dates</th>
                        <th className="px-4 py-3">Est / Actual</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E9DED2]">
                      {tasks.length === 0 ? (
                        <tr>
                          <td
                            colSpan={10}
                            className="px-4 py-10 text-center text-[#352C28]0"
                          >
                            No tasks match the active filters.
                          </td>
                        </tr>
                      ) : (
                        tasks.map((t) => (
                          <tr
                            key={t.id}
                            className="hover:bg-[#E8D9C7]/55/50"
                          >
                            <td className="px-4 py-3 font-mono text-[#8A614A]">
                              {t.task_code}
                              {t.is_demo && (
                                <span className="ml-1.5 rounded bg-[#C59653]/14 px-1 py-0.5 text-[9px] text-[#8C6429]">
                                  DEMO
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => void openTaskDrawer(t)}
                                className="text-left font-medium text-[#352C28] hover:text-[#8A614A]"
                              >
                                {t.title}
                              </button>
                              <div className="mt-1 h-1 w-24 overflow-hidden rounded-full bg-[#E6D8CA]">
                                <div
                                  className="h-full rounded-full bg-[#54856D]"
                                  style={{ width: `${t.progress_percent}%` }}
                                />
                              </div>
                            </td>
                            <td className="px-4 py-3 text-[#352C28]">
                              <Link
                                href={`/tasks/projects/${t.project_id}`}
                                className="hover:text-[#8A614A] hover:underline"
                              >
                                {t.project_name}
                              </Link>
                            </td>
                            <td className="px-4 py-3 text-[#352C28]">
                              {t.assigned_employee_name ?? "Unassigned"}
                            </td>
                            <td className="px-4 py-3 text-[#776B63]">
                              {t.department_name ?? "—"}
                            </td>
                            <td
                              className={`px-4 py-3 font-semibold uppercase ${
                                PRIORITY_BADGE[t.priority]
                              }`}
                            >
                              {t.priority}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`rounded border px-2 py-0.5 text-[11px] capitalize ${
                                  STATUS_BADGE[t.status]
                                }`}
                              >
                                {t.status.replace("_", " ")}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-[#776B63]">
                              <div>{t.start_date}</div>
                              <div
                                className={
                                  t.is_overdue && t.status !== "completed"
                                    ? "font-medium text-[#BB6666]"
                                    : "text-[#352C28]0"
                                }
                              >
                                Due: {t.due_date}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-[#352C28] tabular-nums">
                              {t.estimated_hours}h / {fmtHours(t.actual_seconds)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void openTaskDrawer(t)}
                                  className="rounded border border-[#D5B9A9] px-2 py-1 text-[11px] text-[#352C28] hover:bg-[#E8D9C7]/75"
                                >
                                  Open
                                </button>
                                {isPrivileged && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        setEditingTask(t);
                                        if (showLive && authToken) {
                                          const d = await taskService
                                            .getTaskDetail(authToken, t.id)
                                            .catch(() => null);
                                          setEditingTaskDetail(d);
                                        }
                                        setTaskModalOpen(true);
                                      }}
                                      className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75 hover:text-[#352C28]"
                                      title="Edit Task"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setArchiveTarget({
                                          kind: "task",
                                          id: t.id,
                                          label: `${t.task_code}: ${t.title}`,
                                        })
                                      }
                                      className="rounded p-1 text-[#776B63] hover:bg-[#E8D9C7]/75 hover:text-[#BB6666]"
                                      title="Archive Task"
                                    >
                                      <Archive className="h-3.5 w-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {showLive && liveTaskPages > 1 && (
                  <div className="flex items-center justify-between border-t border-[#E9DED2] px-4 py-3 text-xs text-[#776B63]">
                    <span>
                      Page {page} of {liveTaskPages} ({liveTaskTotal} total tasks)
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => p - 1)}
                        className="rounded border border-[#D5B9A9] px-2.5 py-1 disabled:opacity-40"
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={page >= liveTaskPages}
                        onClick={() => setPage((p) => p + 1)}
                        className="rounded border border-[#D5B9A9] px-2.5 py-1 disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* TAB 2: PROJECTS */}
      {tab === "projects" && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => (
            <Card key={p.id}>
              <CardHeader
                title={p.name}
                subtitle={`${p.code}${p.client_name ? ` · ${p.client_name}` : ""}`}
                action={
                  <span className="rounded border border-[#D5B9A9] bg-[#C99591]/12 px-2 py-0.5 text-[10px] font-medium uppercase text-[#8A614A]">
                    {p.status.replace("_", " ")}
                  </span>
                }
              />
              <div className="space-y-3 p-5 text-xs">
                <p className="line-clamp-2 text-[#776B63]">
                  {p.description || "No project description provided."}
                </p>
                <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#E9DED2] bg-[#F5EFE6]/75 p-2.5">
                  <div>
                    <span className="text-[#352C28]0">Manager:</span>{" "}
                    <span className="text-[#352C28]">
                      {p.project_manager_name ?? "Unassigned"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#352C28]0">Team:</span>{" "}
                    <span className="text-[#352C28]">{p.member_count} members</span>
                  </div>
                  <div>
                    <span className="text-[#352C28]0">Tasks:</span>{" "}
                    <span className="text-[#352C28]">
                      {p.completed_tasks}/{p.total_tasks} done
                    </span>
                  </div>
                  <div>
                    <span className="text-[#352C28]0">Overdue:</span>{" "}
                    <span
                      className={
                        p.overdue_tasks > 0 ? "text-[#BB6666]" : "text-[#54856D]"
                      }
                    >
                      {p.overdue_tasks}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span className="text-[#776B63]">Progress</span>
                    <span className="font-semibold text-[#54856D]">
                      {p.progress_percent}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E6D8CA]">
                    <div
                      className="h-full rounded-full bg-[#54856D]"
                      style={{ width: `${p.progress_percent}%` }}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-[#E9DED2] pt-2">
                  <Link
                    href={`/tasks/projects/${p.id}`}
                    className="font-medium text-[#B88B72] hover:underline"
                  >
                    View Project Details &rarr;
                  </Link>
                  {isPrivileged && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProject(p);
                          setProjectModalOpen(true);
                        }}
                        className="rounded border border-[#D5B9A9] px-2 py-1 text-[11px] text-[#352C28] hover:bg-[#E8D9C7]/75"
                      >
                        Edit
                      </button>
                      {p.status !== "archived" && (
                        <button
                          type="button"
                          onClick={() =>
                            setArchiveTarget({
                              kind: "project",
                              id: p.id,
                              label: `[${p.code}] ${p.name}`,
                            })
                          }
                          className="rounded border border-[#D5B9A9] px-2 py-1 text-[11px] text-[#9E4949] hover:bg-[#E8D9C7]/75"
                        >
                          Archive
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* TAB 3: MY TASKS */}
      {tab === "my_tasks" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "Assigned", val: myTasksSummary.total_assigned },
              { label: "Pending", val: myTasksSummary.pending_count },
              { label: "In Progress", val: myTasksSummary.in_progress_count },
              { label: "Due Today", val: myTasksSummary.due_today_count },
              { label: "Overdue", val: myTasksSummary.overdue_count },
              { label: "Completed", val: myTasksSummary.completed_count },
            ].map((s) => (
              <Card key={s.label}>
                <div className="p-3">
                  <p className="text-[11px] text-[#776B63]">{s.label}</p>
                  <p className="mt-1 text-xl font-semibold text-[#352C28]">
                    {s.val}
                  </p>
                </div>
              </Card>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {myTasksSummary.items.length === 0 ? (
              <Card className="md:col-span-2 lg:col-span-3">
                <div className="py-10 text-center text-xs text-[#352C28]0">
                  No tasks currently assigned to your employee profile.
                </div>
              </Card>
            ) : (
              myTasksSummary.items.map((t) => (
                <Card key={t.id}>
                  <div className="space-y-3 p-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-[#8A614A]">
                        {t.task_code}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] capitalize ${
                          STATUS_BADGE[t.status]
                        }`}
                      >
                        {t.status.replace("_", " ")}
                      </span>
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-[#352C28]">
                        {t.title}
                      </h3>
                      <p className="text-xs text-[#776B63]">{t.project_name}</p>
                    </div>
                    <div className="flex justify-between text-[11px] text-[#776B63]">
                      <span>Priority: {t.priority.toUpperCase()}</span>
                      <span
                        className={
                          t.is_overdue && t.status !== "completed"
                            ? "text-[#BB6666]"
                            : ""
                        }
                      >
                        Due: {t.due_date}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-[#E9DED2] pt-2">
                      <span className="text-[11px] text-[#352C28]0">
                        Est {t.estimated_hours}h · Logged{" "}
                        {fmtHours(t.actual_seconds)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void openTaskDrawer(t)}
                        className="rounded-lg bg-[#C99591] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#B98283]"
                      >
                        Open Workspace
                      </button>
                    </div>
                  </div>
                </Card>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: TASK CALENDAR */}
      {tab === "calendar" && (
        <TaskCalendarView
          items={calendarItems}
          projects={projects}
          employees={employees}
          selectedProjectId={calProjectFilter}
          selectedEmployeeId={calEmployeeFilter}
          onProjectFilterChange={setCalProjectFilter}
          onEmployeeFilterChange={setCalEmployeeFilter}
          onSelectTaskItem={(tid) => void openTaskDrawer(tid)}
        />
      )}

      {/* TAB 5: EMPLOYEE WORKLOAD */}
      {tab === "workload" && isPrivileged && (
        <Card>
          <CardHeader
            title="Employee Workload Distribution"
            subtitle="Task assignments & estimated hours by employee (task count is capacity guidance only, not a productivity score)."
          />
          <div className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E9DED2] bg-[#F5EFE6]/75 text-[11px] uppercase tracking-wider text-[#776B63]">
                  <tr>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Active Tasks</th>
                    <th className="px-4 py-3">Pending Tasks</th>
                    <th className="px-4 py-3">Overdue</th>
                    <th className="px-4 py-3">Completed</th>
                    <th className="px-4 py-3">Estimated Workload</th>
                    <th className="px-4 py-3">Actual Hours</th>
                    <th className="px-4 py-3">Capacity Flag</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9DED2]">
                  {workloadItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="px-4 py-8 text-center text-[#352C28]0"
                      >
                        No active employee assignments recorded.
                      </td>
                    </tr>
                  ) : (
                    workloadItems.map((w) => (
                      <tr key={w.employee_id} className="hover:bg-[#E8D9C7]/55/50">
                        <td className="px-4 py-3 font-medium text-[#352C28]">
                          {w.employee_name}{" "}
                          <span className="ml-1 font-mono text-[10px] text-[#352C28]0">
                            {w.employee_code}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[#776B63]">
                          {w.department_name}
                        </td>
                        <td className="px-4 py-3 text-[#8A614A]">
                          {w.active_tasks}
                        </td>
                        <td className="px-4 py-3 text-[#352C28]">
                          {w.pending_tasks}
                        </td>
                        <td
                          className={`px-4 py-3 font-medium ${
                            w.overdue_tasks > 0
                              ? "text-[#BB6666]"
                              : "text-[#776B63]"
                          }`}
                        >
                          {w.overdue_tasks}
                        </td>
                        <td className="px-4 py-3 text-[#54856D]">
                          {w.completed_tasks}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-[#352C28]">
                          {w.estimated_hours.toFixed(1)}h
                        </td>
                        <td className="px-4 py-3 tabular-nums text-[#776B63]">
                          {w.actual_hours.toFixed(1)}h
                        </td>
                        <td className="px-4 py-3">
                          {w.is_high_workload ? (
                            <span className="rounded border border-[#C59653]/35 bg-[#C59653]/10 px-2 py-0.5 text-[10px] font-medium text-[#8C6429]">
                              High Load
                            </span>
                          ) : (
                            <span className="rounded border border-[#54856D]/30 bg-[#54856D]/10 px-2 py-0.5 text-[10px] font-medium text-[#3E6B55]">
                              Balanced
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </Card>
      )}

      {/* Modals & Drawers */}
      <ProjectFormModal
        open={projectModalOpen}
        initialProject={editingProject}
        departments={departments}
        employees={employees}
        busy={busy}
        onClose={() => {
          setProjectModalOpen(false);
          setEditingProject(null);
        }}
        onSubmit={handleSaveProject}
      />

      <TaskFormModal
        open={taskModalOpen}
        initialTask={editingTask}
        initialDescription={editingTaskDetail?.description}
        initialInstructions={editingTaskDetail?.additional_instructions}
        projects={projects}
        departments={departments}
        employees={employees}
        busy={busy}
        onClose={() => {
          setTaskModalOpen(false);
          setEditingTask(null);
          setEditingTaskDetail(null);
        }}
        onSubmit={handleSaveTask}
      />

      <TaskDetailDrawer
        open={drawerOpen}
        detail={drawerDetail}
        loading={drawerLoading}
        isPrivileged={isPrivileged}
        isDemo={isDemoMode}
        busy={busy}
        onClose={() => setDrawerOpen(false)}
        onUpdateStatus={async (taskId, nextStatus, prog, notes) => {
          const target = drawerDetail?.task;
          if (target) await handleTransitionStatus(target, nextStatus, prog, notes);
        }}
        onSubmitTask={async (taskId, notes, comment) => {
          setBusy(true);
          try {
            if (showLive && authToken) {
              await taskService.submitTask(authToken, taskId, {
                work_notes: notes || null,
                comment: comment || null,
              });
              const fresh = await taskService.getTaskDetail(authToken, taskId);
              setDrawerDetail(fresh);
              await Promise.all([loadLiveWorkspace(), refreshNotifications()]);
            } else {
              setDemoTasks((prev) =>
                prev.map((t) =>
                  t.id === taskId
                    ? { ...t, status: "submitted", progress_percent: 100 }
                    : t
                )
              );
              setDrawerDetail((prev) =>
                prev
                  ? {
                      ...prev,
                      work_notes: notes,
                      task: {
                        ...prev.task,
                        status: "submitted",
                        progress_percent: 100,
                      },
                    }
                  : null
              );
            }
            pushToast({ type: "success", title: "Task submitted for review" });
          } catch (err) {
            pushToast({
              type: "error",
              title: "Submission failed",
              message: err instanceof Error ? err.message : "Failed to submit.",
            });
          } finally {
            setBusy(false);
          }
        }}
        onReviewTask={async (taskId, decision, reviewComments) => {
          setBusy(true);
          try {
            if (showLive && authToken) {
              await taskService.reviewTask(authToken, taskId, {
                decision,
                review_comments: reviewComments || null,
              });
              const fresh = await taskService.getTaskDetail(authToken, taskId);
              setDrawerDetail(fresh);
              await Promise.all([loadLiveWorkspace(), refreshNotifications()]);
            } else {
              const nextStatus: TaskStatus =
                decision === "approve" ? "completed" : "in_progress";
              setDemoTasks((prev) =>
                prev.map((t) =>
                  t.id === taskId ? { ...t, status: nextStatus } : t
                )
              );
              setDrawerDetail((prev) =>
                prev
                  ? {
                      ...prev,
                      review_comments: reviewComments || prev.review_comments,
                      task: { ...prev.task, status: nextStatus },
                    }
                  : null
              );
            }
            pushToast({
              type: "success",
              title:
                decision === "approve"
                  ? "Task approved & completed"
                  : "Task returned to In Progress",
            });
          } catch (err) {
            pushToast({
              type: "error",
              title: "Review failed",
              message: err instanceof Error ? err.message : "Failed to review.",
            });
          } finally {
            setBusy(false);
          }
        }}
        onAddComment={async (taskId, body, isInternal, parentId) => {
          setBusy(true);
          try {
            if (showLive && authToken) {
              await taskService.addComment(authToken, taskId, {
                body,
                is_internal: isInternal,
                parent_comment_id: parentId ?? null,
              });
              const fresh = await taskService.getTaskDetail(authToken, taskId);
              setDrawerDetail(fresh);
              await refreshNotifications();
            } else {
              setDrawerDetail((prev) =>
                prev
                  ? {
                      ...prev,
                      comments: [
                        ...prev.comments,
                        {
                          id: `demo-c-${Date.now()}`,
                          task_id: taskId,
                          author_user_id: "demo-user",
                          author_name: "Demo Reviewer",
                          parent_comment_id: parentId ?? null,
                          body,
                          is_internal: isInternal,
                          created_at: new Date().toISOString(),
                        },
                      ],
                    }
                  : null
              );
            }
            pushToast({ type: "success", title: "Comment posted" });
          } catch (err) {
            pushToast({
              type: "error",
              title: "Comment failed",
              message: err instanceof Error ? err.message : "Failed.",
            });
          } finally {
            setBusy(false);
          }
        }}
        onUploadAttachment={async (taskId, file, isDeliverable) => {
          setBusy(true);
          try {
            if (showLive && authToken) {
              await taskService.uploadAttachment(
                authToken,
                taskId,
                file,
                isDeliverable
              );
              const fresh = await taskService.getTaskDetail(authToken, taskId);
              setDrawerDetail(fresh);
              pushToast({ type: "success", title: "Attachment uploaded" });
            } else {
              setDrawerDetail((prev) =>
                prev
                  ? {
                      ...prev,
                      attachments: [
                        {
                          id: `demo-att-${Date.now()}`,
                          task_id: taskId,
                          uploaded_by_name: "Demo User",
                          original_filename: file.name,
                          content_type: file.type || "application/octet-stream",
                          file_size_bytes: file.size,
                          is_deliverable: isDeliverable,
                          uploaded_at: new Date().toISOString(),
                        },
                        ...prev.attachments,
                      ],
                    }
                  : null
              );
              pushToast({ type: "success", title: "Demo attachment added" });
            }
          } catch (err) {
            pushToast({
              type: "error",
              title: "Upload failed",
              message: err instanceof Error ? err.message : "Failed to upload.",
            });
          } finally {
            setBusy(false);
          }
        }}
        onDownloadAttachment={async (taskId, attId, filename) => {
          if (!showLive || !authToken) {
            pushToast({
              type: "info",
              title: "Demo Mode",
              message: "Switch to Live Backend to download stored files.",
            });
            return;
          }
          try {
            await taskService.downloadAttachment(
              authToken,
              taskId,
              attId,
              filename
            );
          } catch (err) {
            pushToast({
              type: "error",
              title: "Download failed",
              message: err instanceof Error ? err.message : "Failed.",
            });
          }
        }}
        onTimerAction={async (taskId, action) => {
          setBusy(true);
          try {
            if (showLive && authToken) {
              if (action === "start") await taskService.startTimer(authToken, taskId);
              else if (action === "pause")
                await taskService.pauseTimer(authToken, taskId);
              else if (action === "resume")
                await taskService.resumeTimer(authToken, taskId);
              else await taskService.stopTimer(authToken, taskId);
              const fresh = await taskService.getTaskDetail(authToken, taskId);
              setDrawerDetail(fresh);
              await loadLiveWorkspace();
              pushToast({ type: "success", title: `Timer ${action}ed` });
            } else {
              pushToast({
                type: "info",
                title: "Demo Timer Action",
                message: "Live task timers persist entries in PostgreSQL.",
              });
            }
          } catch (err) {
            pushToast({
              type: "error",
              title: "Timer action blocked",
              message: err instanceof Error ? err.message : "Timer failed.",
            });
          } finally {
            setBusy(false);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={`Archive ${archiveTarget?.kind === "project" ? "Project" : "Task"}`}
        description={`Archive "${archiveTarget?.label}"? It will be hidden from active workflows without losing audit history.`}
        confirmLabel="Archive"
        variant="danger"
        busy={busy}
        onConfirm={() => void handleConfirmArchive()}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}
