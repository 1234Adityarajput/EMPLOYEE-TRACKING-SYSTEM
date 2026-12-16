import type {
  EmployeeWorkloadItem,
  ProjectDetailResponse,
  ProjectMilestoneRead,
  ProjectRead,
  TaskAnalyticsResponse,
  TaskCalendarItem,
  TaskDetailResponse,
  TaskSummaryRead,
} from "@/types/task-management";

function isoDayOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export const DEMO_PROJECTS: ProjectRead[] = [
  {
    id: "demo-proj-1",
    name: "Core Platform Telemetry v2",
    code: "PLAT-202",
    description:
      "Enterprise heartbeat, WebSocket fanout, and policy-controlled desktop agent pipeline.",
    client_name: "Internal Engineering",
    start_date: isoDayOffset(-20),
    end_date: isoDayOffset(25),
    project_manager_id: "demo-emp-1",
    project_manager_name: "Aarav Mehta",
    department_id: "demo-dept-eng",
    department_name: "Engineering",
    priority: "high",
    status: "active",
    member_count: 4,
    total_tasks: 4,
    completed_tasks: 1,
    pending_tasks: 3,
    overdue_tasks: 1,
    progress_percent: 25,
    created_at: new Date(Date.now() - 20 * 86400_000).toISOString(),
    is_demo: true,
  },
  {
    id: "demo-proj-2",
    name: "Zero-Trust Compliance Audit",
    code: "SEC-109",
    description:
      "Privacy-first retention policy enforcement, audit logging, and SOC2 access controls.",
    client_name: "Security Office",
    start_date: isoDayOffset(-14),
    end_date: isoDayOffset(18),
    project_manager_id: "demo-emp-2",
    project_manager_name: "Priya Nair",
    department_id: "demo-dept-sec",
    department_name: "Operations & Security",
    priority: "critical",
    status: "active",
    member_count: 3,
    total_tasks: 3,
    completed_tasks: 1,
    pending_tasks: 2,
    overdue_tasks: 0,
    progress_percent: 33.3,
    created_at: new Date(Date.now() - 14 * 86400_000).toISOString(),
    is_demo: true,
  },
];

export const DEMO_TASKS: TaskSummaryRead[] = [
  {
    id: "demo-task-1",
    task_code: "TSK-201",
    title: "Implement idempotent offline sync queue",
    category: "Backend",
    project_id: "demo-proj-1",
    project_name: "Core Platform Telemetry v2",
    project_code: "PLAT-202",
    assigned_employee_id: "demo-emp-1",
    assigned_employee_name: "Aarav Mehta",
    assigned_employee_code: "EMP-1001",
    department_id: "demo-dept-eng",
    department_name: "Engineering",
    priority: "high",
    status: "in_progress",
    start_date: isoDayOffset(-4),
    due_date: isoDayOffset(3),
    is_overdue: false,
    estimated_hours: 12,
    actual_seconds: 21600,
    progress_percent: 65,
    is_archived: false,
    created_at: new Date(Date.now() - 4 * 86400_000).toISOString(),
    is_demo: true,
  },
  {
    id: "demo-task-2",
    task_code: "TSK-202",
    title: "Verify retention expiry purge audit logs",
    category: "Security",
    project_id: "demo-proj-2",
    project_name: "Zero-Trust Compliance Audit",
    project_code: "SEC-109",
    assigned_employee_id: "demo-emp-2",
    assigned_employee_name: "Priya Nair",
    assigned_employee_code: "EMP-1002",
    department_id: "demo-dept-sec",
    department_name: "Operations & Security",
    priority: "critical",
    status: "submitted",
    start_date: isoDayOffset(-6),
    due_date: isoDayOffset(1),
    is_overdue: false,
    estimated_hours: 8,
    actual_seconds: 25200,
    progress_percent: 100,
    is_archived: false,
    created_at: new Date(Date.now() - 6 * 86400_000).toISOString(),
    is_demo: true,
  },
  {
    id: "demo-task-3",
    task_code: "TSK-203",
    title: "Fix WebSocket reconnect backoff jitter",
    category: "Frontend",
    project_id: "demo-proj-1",
    project_name: "Core Platform Telemetry v2",
    project_code: "PLAT-202",
    assigned_employee_id: "demo-emp-3",
    assigned_employee_name: "Rohan Verma",
    assigned_employee_code: "EMP-1003",
    department_id: "demo-dept-eng",
    department_name: "Engineering",
    priority: "high",
    status: "to_do",
    start_date: isoDayOffset(-5),
    due_date: isoDayOffset(-1),
    is_overdue: true,
    estimated_hours: 6,
    actual_seconds: 3600,
    progress_percent: 15,
    is_archived: false,
    created_at: new Date(Date.now() - 5 * 86400_000).toISOString(),
    is_demo: true,
  },
  {
    id: "demo-task-4",
    task_code: "TSK-204",
    title: "Document Windows DPAPI token storage",
    category: "Documentation",
    project_id: "demo-proj-2",
    project_name: "Zero-Trust Compliance Audit",
    project_code: "SEC-109",
    assigned_employee_id: "demo-emp-2",
    assigned_employee_name: "Priya Nair",
    assigned_employee_code: "EMP-1002",
    department_id: "demo-dept-sec",
    department_name: "Operations & Security",
    priority: "medium",
    status: "completed",
    start_date: isoDayOffset(-10),
    due_date: isoDayOffset(-2),
    is_overdue: false,
    estimated_hours: 5,
    actual_seconds: 18000,
    progress_percent: 100,
    is_archived: false,
    created_at: new Date(Date.now() - 10 * 86400_000).toISOString(),
    is_demo: true,
  },
  {
    id: "demo-task-5",
    task_code: "TSK-205",
    title: "Review role guard on attachment downloads",
    category: "Security",
    project_id: "demo-proj-2",
    project_name: "Zero-Trust Compliance Audit",
    project_code: "SEC-109",
    assigned_employee_id: "demo-emp-4",
    assigned_employee_name: "Kavya Sharma",
    assigned_employee_code: "EMP-1004",
    department_id: "demo-dept-ops",
    department_name: "Product & Design",
    priority: "medium",
    status: "under_review",
    start_date: isoDayOffset(-3),
    due_date: isoDayOffset(4),
    is_overdue: false,
    estimated_hours: 4,
    actual_seconds: 10800,
    progress_percent: 90,
    is_archived: false,
    created_at: new Date(Date.now() - 3 * 86400_000).toISOString(),
    is_demo: true,
  },
];

export const DEMO_MILESTONES: ProjectMilestoneRead[] = [
  {
    id: "demo-ms-1",
    project_id: "demo-proj-1",
    title: "Telemetry v2 Beta Cut",
    description: "Complete offline sync & heartbeat reconnect.",
    due_date: isoDayOffset(5),
    is_completed: false,
    completed_at: null,
  },
  {
    id: "demo-ms-2",
    project_id: "demo-proj-2",
    title: "Compliance Evidence Freeze",
    description: "Finalize DPAPI & retention verification docs.",
    due_date: isoDayOffset(8),
    is_completed: false,
    completed_at: null,
  },
];

export function buildDemoTaskAnalytics(tasks: TaskSummaryRead[]): TaskAnalyticsResponse {
  const dist: Record<string, number> = {
    to_do: 0,
    in_progress: 0,
    blocked: 0,
    submitted: 0,
    under_review: 0,
    completed: 0,
    rejected: 0,
  };
  const deptMap = new Map<string, { name: string; total: number; done: number }>();

  for (const t of tasks) {
    dist[t.status] = (dist[t.status] ?? 0) + 1;
    const dName = t.department_name ?? "Unassigned";
    const row = deptMap.get(dName) ?? { name: dName, total: 0, done: 0 };
    row.total += 1;
    if (t.status === "completed") row.done += 1;
    deptMap.set(dName, row);
  }

  return {
    total_tasks: tasks.length,
    pending_tasks: tasks.filter((t) => t.status === "to_do" || t.status === "blocked")
      .length,
    in_progress_tasks: tasks.filter((t) => t.status === "in_progress").length,
    completed_tasks: tasks.filter((t) => t.status === "completed").length,
    overdue_tasks: tasks.filter((t) => t.is_overdue && t.status !== "completed")
      .length,
    awaiting_review_tasks: tasks.filter(
      (t) => t.status === "submitted" || t.status === "under_review"
    ).length,
    status_distribution: dist,
    daily_trend: Array.from({ length: 7 }, (_, i) => {
      const d = isoDayOffset(i - 6);
      return {
        date: d,
        created_count: i % 2 === 0 ? 2 : 1,
        completed_count: i === 4 || i === 6 ? 1 : 0,
      };
    }),
    department_completion: Array.from(deptMap.values()).map((d, idx) => ({
      department_id: `demo-dept-${idx}`,
      department_name: d.name,
      total_tasks: d.total,
      completed_tasks: d.done,
      completion_rate: d.total ? Math.round((d.done / d.total) * 1000) / 10 : 0,
    })),
  };
}

export function buildDemoWorkload(tasks: TaskSummaryRead[]): EmployeeWorkloadItem[] {
  const byEmp = new Map<string, EmployeeWorkloadItem>();
  for (const t of tasks) {
    if (!t.assigned_employee_id) continue;
    const existing = byEmp.get(t.assigned_employee_id) ?? {
      employee_id: t.assigned_employee_id,
      employee_name: t.assigned_employee_name ?? "Demo Employee",
      employee_code: t.assigned_employee_code ?? "EMP-DEMO",
      department_name: t.department_name ?? "Engineering",
      active_tasks: 0,
      pending_tasks: 0,
      overdue_tasks: 0,
      completed_tasks: 0,
      estimated_hours: 0,
      actual_hours: 0,
      is_high_workload: false,
    };
    if (t.status === "completed") existing.completed_tasks += 1;
    else if (t.status === "in_progress") existing.active_tasks += 1;
    else existing.pending_tasks += 1;
    if (t.is_overdue && t.status !== "completed") existing.overdue_tasks += 1;
    existing.estimated_hours += t.estimated_hours;
    existing.actual_hours = Math.round(
      (existing.actual_hours + t.actual_seconds / 3600) * 100
    ) / 100;
    existing.is_high_workload =
      existing.active_tasks + existing.pending_tasks >= 3 ||
      existing.estimated_hours >= 35;
    byEmp.set(t.assigned_employee_id, existing);
  }
  return Array.from(byEmp.values());
}

export function buildDemoCalendar(
  tasks: TaskSummaryRead[],
  milestones: ProjectMilestoneRead[],
  projects: ProjectRead[]
): TaskCalendarItem[] {
  const projName = new Map(projects.map((p) => [p.id, p.name]));
  const items: TaskCalendarItem[] = tasks.map((t) => ({
    id: t.id,
    item_type: "task",
    task_code: t.task_code,
    title: t.title,
    project_id: t.project_id,
    project_name: t.project_name,
    assigned_employee_id: t.assigned_employee_id,
    assigned_employee_name: t.assigned_employee_name,
    start_date: t.start_date,
    due_date: t.due_date,
    status: t.status,
    priority: t.priority,
    is_overdue: t.is_overdue,
  }));
  for (const ms of milestones) {
    items.push({
      id: ms.id,
      item_type: "milestone",
      task_code: null,
      title: ms.title,
      project_id: ms.project_id,
      project_name: projName.get(ms.project_id) ?? "Demo Project",
      assigned_employee_id: null,
      assigned_employee_name: null,
      start_date: ms.due_date,
      due_date: ms.due_date,
      status: ms.is_completed ? "completed" : "scheduled",
      priority: null,
      is_overdue: false,
    });
  }
  return items;
}

export function buildDemoTaskDetail(task: TaskSummaryRead): TaskDetailResponse {
  return {
    task,
    description:
      "Simulated DEMO task details. Sign in with a live backend account to inspect real PostgreSQL task comments, attachments, and desktop-agent time entries.",
    additional_instructions:
      "Verify deterministic test coverage before submitting for review.",
    work_notes:
      task.status === "submitted" || task.status === "completed"
        ? "Completed implementation and verified all test assertions."
        : "Working through core pipeline changes.",
    submitted_at:
      task.status === "submitted" || task.status === "completed"
        ? new Date(Date.now() - 3600_000).toISOString()
        : null,
    reviewed_at:
      task.status === "completed"
        ? new Date(Date.now() - 1800_000).toISOString()
        : null,
    review_comments:
      task.status === "completed" ? "Approved cleanly. Meets privacy & security rules." : null,
    comments: [
      {
        id: `${task.id}-c1`,
        task_id: task.id,
        author_user_id: "demo-mgr",
        author_name: "Manager Demo",
        parent_comment_id: null,
        body: "Please attach verification output when ready for review.",
        is_internal: false,
        created_at: new Date(Date.now() - 7200_000).toISOString(),
      },
    ],
    attachments: [],
    time_entries: [
      {
        id: `${task.id}-te1`,
        task_id: task.id,
        project_id: task.project_id,
        employee_id: task.assigned_employee_id ?? "demo-emp-1",
        work_session_id: null,
        started_at: new Date(Date.now() - 5400_000).toISOString(),
        ended_at: new Date(Date.now() - 1800_000).toISOString(),
        duration_seconds: 3600,
        is_paused: false,
        notes: "Simulated desktop timer segment (DEMO)",
      },
    ],
    status_history: [
      {
        id: `${task.id}-h1`,
        task_id: task.id,
        from_status: "to_do",
        to_status: task.status,
        changed_by_name: "Workforce360 Demo",
        comment: "Simulated workflow transition",
        changed_at: new Date(Date.now() - 3600_000).toISOString(),
      },
    ],
  };
}

export function buildDemoProjectDetail(
  project: ProjectRead,
  tasks: TaskSummaryRead[],
  milestones: ProjectMilestoneRead[]
): ProjectDetailResponse {
  const projTasks = tasks.filter((t) => t.project_id === project.id);
  return {
    project,
    members: [
      {
        employee_id: "demo-emp-1",
        employee_name: "Aarav Mehta",
        employee_code: "EMP-1001",
        designation: "Senior Platform Engineer",
        role: "lead",
        assigned_at: project.created_at,
      },
      {
        employee_id: "demo-emp-2",
        employee_name: "Priya Nair",
        employee_code: "EMP-1002",
        designation: "Security Architect",
        role: "member",
        assigned_at: project.created_at,
      },
    ],
    milestones: milestones.filter((m) => m.project_id === project.id),
    recent_tasks: projTasks,
    recent_activity: projTasks.slice(0, 4).map((t) => ({
      id: `demo-act-${t.id}`,
      task_id: t.id,
      from_status: "to_do",
      to_status: t.status,
      changed_by_name: t.assigned_employee_name ?? "Team Member",
      comment: `${t.task_code}: ${t.title}`,
      changed_at: t.created_at,
    })),
  };
}
