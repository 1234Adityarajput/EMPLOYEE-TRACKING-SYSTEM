import { EmployeeApiError } from "@/lib/employee-service";
import { buildApiUrl } from "@/lib/env";
import type { BackendErrorPayload } from "@/types/api";
import type {
  EmployeeWorkloadItem,
  MyTasksResponse,
  NotificationListResponse,
  AppNotificationRead,
  ProjectAnalyticsResponse,
  ProjectDetailResponse,
  ProjectListResponse,
  ProjectMilestoneRead,
  ProjectRead,
  ProjectStatus,
  TaskAnalyticsResponse,
  TaskAttachmentRead,
  TaskCalendarItem,
  TaskCommentRead,
  TaskDateRangeFilter,
  TaskDetailResponse,
  TaskFilterParams,
  TaskListResponse,
  TaskPriority,
  TaskStatus,
  TaskStatusHistoryRead,
  TaskSummaryRead,
  TaskTimeEntryRead,
} from "@/types/task-management";

async function apiReq<T>(
  path: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const url = buildApiUrl(path);
  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
      cache: "no-store",
    });
  } catch {
    throw new EmployeeApiError(
      "Unable to reach FastAPI tasks & projects service.",
      0,
      "NETWORK_UNREACHABLE"
    );
  }

  if (res.status === 204) {
    return undefined as T;
  }

  let parsed: unknown = null;
  try {
    parsed = await res.json();
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    const errPayload = parsed as BackendErrorPayload | null;
    throw new EmployeeApiError(
      errPayload?.error?.message ?? `Request failed with HTTP ${res.status}`,
      res.status,
      errPayload?.error?.code ?? `HTTP_${res.status}`
    );
  }
  return parsed as T;
}

function buildTaskQs(params: TaskFilterParams): string {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.project_id) qs.set("project_id", params.project_id);
  if (params.employee_id) qs.set("employee_id", params.employee_id);
  if (params.department_id) qs.set("department_id", params.department_id);
  if (params.priority) qs.set("priority", params.priority);
  if (params.status) qs.set("status", params.status);
  if (params.overdue_only) qs.set("overdue_only", "true");
  if (params.sort_by) qs.set("sort_by", params.sort_by);
  if (params.sort_order) qs.set("sort_order", params.sort_order);
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));
  return qs.toString();
}

export const taskService = {
  // Projects
  listProjects: (
    token: string,
    params: {
      search?: string;
      status?: ProjectStatus | "";
      department_id?: string;
      page?: number;
      page_size?: number;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set("search", params.search);
    if (params.status) qs.set("status", params.status);
    if (params.department_id) qs.set("department_id", params.department_id);
    if (params.page) qs.set("page", String(params.page));
    if (params.page_size) qs.set("page_size", String(params.page_size));
    const q = qs.toString();
    return apiReq<ProjectListResponse>(`/projects${q ? `?${q}` : ""}`, token);
  },

  createProject: (
    token: string,
    payload: {
      name: string;
      code: string;
      description?: string | null;
      client_name?: string | null;
      start_date: string;
      end_date?: string | null;
      project_manager_id?: string | null;
      department_id?: string | null;
      assigned_employee_ids?: string[];
      priority: TaskPriority;
      status: ProjectStatus;
    }
  ) =>
    apiReq<ProjectRead>("/projects", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getProjectDetail: (token: string, projectId: string) =>
    apiReq<ProjectDetailResponse>(`/projects/${projectId}`, token),

  updateProject: (
    token: string,
    projectId: string,
    payload: Partial<{
      name: string;
      description: string | null;
      client_name: string | null;
      start_date: string;
      end_date: string | null;
      project_manager_id: string | null;
      department_id: string | null;
      assigned_employee_ids: string[];
      priority: TaskPriority;
      status: ProjectStatus;
    }>
  ) =>
    apiReq<ProjectRead>(`/projects/${projectId}`, token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  archiveProject: (token: string, projectId: string, hardDelete = false) =>
    apiReq<void>(
      `/projects/${projectId}${hardDelete ? "?hard_delete=true" : ""}`,
      token,
      { method: "DELETE" }
    ),

  getProjectAnalytics: (token: string, projectId: string) =>
    apiReq<ProjectAnalyticsResponse>(`/projects/${projectId}/analytics`, token),

  addProjectMilestone: (
    token: string,
    projectId: string,
    payload: { title: string; description?: string | null; due_date: string }
  ) =>
    apiReq<ProjectMilestoneRead>(`/projects/${projectId}/milestones`, token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Tasks & Analytics
  getAnalytics: (
    token: string,
    params: {
      date_range?: TaskDateRangeFilter;
      start_date?: string;
      end_date?: string;
      department_id?: string;
      project_id?: string;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.date_range) qs.set("date_range", params.date_range);
    if (params.start_date) qs.set("start_date", params.start_date);
    if (params.end_date) qs.set("end_date", params.end_date);
    if (params.department_id) qs.set("department_id", params.department_id);
    if (params.project_id) qs.set("project_id", params.project_id);
    const q = qs.toString();
    return apiReq<TaskAnalyticsResponse>(
      `/tasks/analytics${q ? `?${q}` : ""}`,
      token
    );
  },

  listTasks: (token: string, params: TaskFilterParams = {}) => {
    const q = buildTaskQs(params);
    return apiReq<TaskListResponse>(`/tasks${q ? `?${q}` : ""}`, token);
  },

  getMyTasks: (token: string) => apiReq<MyTasksResponse>("/tasks/my-tasks", token),

  createTask: (
    token: string,
    payload: {
      title: string;
      description?: string | null;
      additional_instructions?: string | null;
      category: string;
      project_id: string;
      assigned_employee_id?: string | null;
      department_id?: string | null;
      priority: TaskPriority;
      status: TaskStatus;
      start_date: string;
      due_date: string;
      estimated_hours: number;
    }
  ) =>
    apiReq<TaskSummaryRead>("/tasks", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getTaskDetail: (token: string, taskId: string) =>
    apiReq<TaskDetailResponse>(`/tasks/${taskId}`, token),

  updateTask: (
    token: string,
    taskId: string,
    payload: Partial<{
      title: string;
      description: string | null;
      additional_instructions: string | null;
      category: string;
      project_id: string;
      assigned_employee_id: string | null;
      department_id: string | null;
      priority: TaskPriority;
      start_date: string;
      due_date: string;
      estimated_hours: number;
      progress_percent: number;
      work_notes: string | null;
      is_archived: boolean;
    }>
  ) =>
    apiReq<TaskSummaryRead>(`/tasks/${taskId}`, token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  deleteTask: (token: string, taskId: string, hardDelete = false) =>
    apiReq<void>(
      `/tasks/${taskId}${hardDelete ? "?hard_delete=true" : ""}`,
      token,
      { method: "DELETE" }
    ),

  updateTaskStatus: (
    token: string,
    taskId: string,
    payload: {
      status: TaskStatus;
      progress_percent?: number;
      work_notes?: string | null;
      comment?: string | null;
    }
  ) =>
    apiReq<TaskSummaryRead>(`/tasks/${taskId}/status`, token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  submitTask: (
    token: string,
    taskId: string,
    payload: { work_notes?: string | null; comment?: string | null }
  ) =>
    apiReq<TaskSummaryRead>(`/tasks/${taskId}/submit`, token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  reviewTask: (
    token: string,
    taskId: string,
    payload: { decision: "approve" | "reject"; review_comments?: string | null }
  ) =>
    apiReq<TaskSummaryRead>(`/tasks/${taskId}/review`, token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getTaskHistory: (token: string, taskId: string) =>
    apiReq<TaskStatusHistoryRead[]>(`/tasks/${taskId}/history`, token),

  addComment: (
    token: string,
    taskId: string,
    payload: {
      body: string;
      parent_comment_id?: string | null;
      is_internal?: boolean;
    }
  ) =>
    apiReq<TaskCommentRead>(`/tasks/${taskId}/comments`, token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  uploadAttachment: async (
    token: string,
    taskId: string,
    file: File,
    isDeliverable = false
  ): Promise<TaskAttachmentRead> => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("is_deliverable", isDeliverable ? "true" : "false");
    const res = await fetch(buildApiUrl(`/tasks/${taskId}/attachments`), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
      cache: "no-store",
    });
    const parsed = (await res.json().catch(() => null)) as
      | TaskAttachmentRead
      | BackendErrorPayload
      | null;
    if (!res.ok) {
      const err = parsed as BackendErrorPayload | null;
      throw new EmployeeApiError(
        err?.error?.message ?? `Attachment upload failed (HTTP ${res.status})`,
        res.status,
        err?.error?.code ?? "UPLOAD_FAILED"
      );
    }
    return parsed as TaskAttachmentRead;
  },

  downloadAttachment: async (
    token: string,
    taskId: string,
    attachmentId: string,
    filename: string
  ) => {
    const res = await fetch(
      buildApiUrl(`/tasks/${taskId}/attachments/${attachmentId}/download`),
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }
    );
    if (!res.ok) {
      throw new EmployeeApiError(
        `Attachment download failed (HTTP ${res.status})`,
        res.status,
        "DOWNLOAD_FAILED"
      );
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Timers
  startTimer: (token: string, taskId: string, workSessionId?: string) =>
    apiReq<TaskTimeEntryRead>(
      `/tasks/${taskId}/timer/start${
        workSessionId ? `?work_session_id=${workSessionId}` : ""
      }`,
      token,
      { method: "POST" }
    ),

  pauseTimer: (token: string, taskId: string) =>
    apiReq<TaskTimeEntryRead>(`/tasks/${taskId}/timer/pause`, token, {
      method: "POST",
    }),

  resumeTimer: (token: string, taskId: string) =>
    apiReq<TaskTimeEntryRead>(`/tasks/${taskId}/timer/resume`, token, {
      method: "POST",
    }),

  stopTimer: (token: string, taskId: string) =>
    apiReq<TaskTimeEntryRead>(`/tasks/${taskId}/timer/stop`, token, {
      method: "POST",
    }),

  getCalendar: (
    token: string,
    params: {
      start_date?: string;
      end_date?: string;
      project_id?: string;
      employee_id?: string;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.start_date) qs.set("start_date", params.start_date);
    if (params.end_date) qs.set("end_date", params.end_date);
    if (params.project_id) qs.set("project_id", params.project_id);
    if (params.employee_id) qs.set("employee_id", params.employee_id);
    const q = qs.toString();
    return apiReq<TaskCalendarItem[]>(`/tasks/calendar${q ? `?${q}` : ""}`, token);
  },

  getWorkload: (token: string, departmentId?: string) =>
    apiReq<EmployeeWorkloadItem[]>(
      `/tasks/workload${departmentId ? `?department_id=${departmentId}` : ""}`,
      token
    ),

  exportTasksCsv: async (token: string, params: TaskFilterParams = {}) => {
    const q = buildTaskQs(params);
    const res = await fetch(buildApiUrl(`/tasks/export${q ? `?${q}` : ""}`), {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) {
      throw new EmployeeApiError(
        `Tasks CSV export failed (HTTP ${res.status})`,
        res.status,
        "EXPORT_FAILED"
      );
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "workforce360_tasks.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Notifications
  listNotifications: (token: string, limit = 30) =>
    apiReq<NotificationListResponse>(`/notifications?limit=${limit}`, token),

  checkDeadlines: (token: string) =>
    apiReq<{ created_count: number }>("/notifications/check-deadlines", token, {
      method: "POST",
    }),

  markNotificationRead: (token: string, notificationId: string) =>
    apiReq<AppNotificationRead>(`/notifications/${notificationId}/read`, token, {
      method: "POST",
    }),

  markAllNotificationsRead: (token: string) =>
    apiReq<{ marked_read: number }>("/notifications/read-all", token, {
      method: "POST",
    }),
};
