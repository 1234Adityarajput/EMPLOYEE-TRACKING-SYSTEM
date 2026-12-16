export type ProjectStatus =
  | "planning"
  | "active"
  | "on_hold"
  | "completed"
  | "archived";

export type TaskPriority = "low" | "medium" | "high" | "critical";

export type TaskStatus =
  | "to_do"
  | "in_progress"
  | "blocked"
  | "submitted"
  | "under_review"
  | "completed"
  | "rejected";

export type TaskDateRangeFilter = "today" | "week" | "month" | "custom";

export type NotificationCategory =
  | "task_assigned"
  | "task_reassigned"
  | "deadline_upcoming"
  | "task_overdue"
  | "task_submitted"
  | "task_approved"
  | "task_rejected"
  | "task_comment";

export interface ProjectMemberRead {
  employee_id: string;
  employee_name: string;
  employee_code: string;
  designation: string;
  role: string;
  assigned_at: string;
}

export interface ProjectMilestoneRead {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  due_date: string;
  is_completed: boolean;
  completed_at: string | null;
}

export interface ProjectRead {
  id: string;
  name: string;
  code: string;
  description: string | null;
  client_name: string | null;
  start_date: string;
  end_date: string | null;
  project_manager_id: string | null;
  project_manager_name: string | null;
  department_id: string | null;
  department_name: string | null;
  priority: TaskPriority;
  status: ProjectStatus;
  member_count: number;
  total_tasks: number;
  completed_tasks: number;
  pending_tasks: number;
  overdue_tasks: number;
  progress_percent: number;
  created_at: string;
  is_demo?: boolean;
}

export interface ProjectListResponse {
  items: ProjectRead[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface TaskSummaryRead {
  id: string;
  task_code: string;
  title: string;
  category: string;
  project_id: string;
  project_name: string;
  project_code: string;
  assigned_employee_id: string | null;
  assigned_employee_name: string | null;
  assigned_employee_code: string | null;
  department_id: string | null;
  department_name: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  start_date: string;
  due_date: string;
  is_overdue: boolean;
  estimated_hours: number;
  actual_seconds: number;
  progress_percent: number;
  is_archived: boolean;
  created_at: string;
  is_demo?: boolean;
}

export interface TaskListResponse {
  items: TaskSummaryRead[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface TaskCommentRead {
  id: string;
  task_id: string;
  author_user_id: string | null;
  author_name: string;
  parent_comment_id: string | null;
  body: string;
  is_internal: boolean;
  created_at: string;
}

export interface TaskAttachmentRead {
  id: string;
  task_id: string;
  uploaded_by_name: string;
  original_filename: string;
  content_type: string;
  file_size_bytes: number;
  is_deliverable: boolean;
  uploaded_at: string;
}

export interface TaskTimeEntryRead {
  id: string;
  task_id: string;
  project_id: string;
  employee_id: string;
  work_session_id: string | null;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number;
  is_paused: boolean;
  notes: string | null;
}

export interface TaskStatusHistoryRead {
  id: string;
  task_id: string;
  from_status: TaskStatus | null;
  to_status: TaskStatus;
  changed_by_name: string;
  comment: string | null;
  changed_at: string;
}

export interface TaskDetailResponse {
  task: TaskSummaryRead;
  description: string | null;
  additional_instructions: string | null;
  work_notes: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  review_comments: string | null;
  comments: TaskCommentRead[];
  attachments: TaskAttachmentRead[];
  time_entries: TaskTimeEntryRead[];
  status_history: TaskStatusHistoryRead[];
}

export interface ProjectDetailResponse {
  project: ProjectRead;
  members: ProjectMemberRead[];
  milestones: ProjectMilestoneRead[];
  recent_tasks: TaskSummaryRead[];
  recent_activity: TaskStatusHistoryRead[];
}

export interface ProjectAnalyticsResponse {
  project_id: string;
  project_name: string;
  total_tasks: number;
  completed_tasks: number;
  pending_tasks: number;
  overdue_tasks: number;
  awaiting_review_tasks: number;
  progress_percent: number;
  estimated_hours_total: number;
  actual_hours_total: number;
  status_breakdown: Record<string, number>;
}

export interface MyTasksResponse {
  total_assigned: number;
  pending_count: number;
  in_progress_count: number;
  due_today_count: number;
  overdue_count: number;
  completed_count: number;
  items: TaskSummaryRead[];
}

export interface TaskTrendPoint {
  date: string;
  created_count: number;
  completed_count: number;
}

export interface DepartmentCompletionItem {
  department_id: string | null;
  department_name: string;
  total_tasks: number;
  completed_tasks: number;
  completion_rate: number;
}

export interface TaskAnalyticsResponse {
  total_tasks: number;
  pending_tasks: number;
  in_progress_tasks: number;
  completed_tasks: number;
  overdue_tasks: number;
  awaiting_review_tasks: number;
  status_distribution: Record<string, number>;
  daily_trend: TaskTrendPoint[];
  department_completion: DepartmentCompletionItem[];
}

export interface TaskCalendarItem {
  id: string;
  item_type: "task" | "milestone";
  task_code: string | null;
  title: string;
  project_id: string;
  project_name: string;
  assigned_employee_id: string | null;
  assigned_employee_name: string | null;
  start_date: string;
  due_date: string;
  status: string;
  priority: string | null;
  is_overdue: boolean;
}

export interface EmployeeWorkloadItem {
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  active_tasks: number;
  pending_tasks: number;
  overdue_tasks: number;
  completed_tasks: number;
  estimated_hours: number;
  actual_hours: number;
  is_high_workload: boolean;
}

export interface AppNotificationRead {
  id: string;
  category: NotificationCategory;
  task_id: string | null;
  title: string;
  message: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface NotificationListResponse {
  items: AppNotificationRead[];
  unread_count: number;
}

export interface TaskFilterParams {
  search?: string;
  project_id?: string;
  employee_id?: string;
  department_id?: string;
  priority?: TaskPriority | "";
  status?: TaskStatus | "";
  overdue_only?: boolean;
  sort_by?: "due_date" | "priority" | "created_at";
  sort_order?: "asc" | "desc";
  page?: number;
  page_size?: number;
}
