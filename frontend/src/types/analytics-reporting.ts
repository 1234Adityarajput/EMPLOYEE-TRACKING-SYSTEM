export type AnalyticsDatePreset =
  | "today"
  | "yesterday"
  | "7d"
  | "30d"
  | "this_month"
  | "previous_month"
  | "custom";

export type ReportCategory =
  | "working_hours"
  | "attendance"
  | "active_idle"
  | "break_management"
  | "application_usage"
  | "website_usage"
  | "productivity_analytics"
  | "task_performance"
  | "project_performance"
  | "department_analytics";

export type ReportFormat = "pdf" | "xlsx" | "csv";
export type ScheduleFrequency = "daily" | "weekly" | "monthly";
export type DeliveryStatus = "pending" | "sent" | "failed" | "unconfigured";

export interface KpiDeltaCard {
  key: string;
  label: string;
  value: number;
  formatted_value: string;
  previous_value: number | null;
  formatted_previous: string | null;
  change_percent: number | null;
  trend_direction: "up" | "down" | "flat";
  trend_is_positive: boolean;
  comparison_label: string;
  has_data: boolean;
  unit: string;
}

export interface ProductivityRuleConfigRead {
  id: string | null;
  name: string;
  is_active: boolean;
  include_unclassified_in_denominator: boolean;
  exclude_idle_from_working_time: boolean;
  exclude_breaks_from_working_time: boolean;
  min_session_seconds_for_validity: number;
  default_daily_target_hours: number;
  formulas: Record<string, string>;
}

export interface DailyProductivityTrendPoint {
  date: string;
  label: string;
  working_hours: number;
  active_hours: number;
  idle_hours: number;
  break_hours: number;
  productive_app_hours: number;
  neutral_app_hours: number;
  unproductive_app_hours: number;
  productivity_percentage: number | null;
  tasks_completed: number;
  tasks_due: number;
}

export interface PeriodSummaryBucket {
  period_label: string;
  start_date: string;
  end_date: string;
  working_hours: number;
  active_hours: number;
  idle_hours: number;
  break_hours: number;
  productivity_percentage: number | null;
  tasks_completed: number;
}

export interface DepartmentComparisonPoint {
  department_id: string;
  department_name: string;
  employee_count: number;
  total_working_hours: number;
  avg_working_hours: number;
  active_hours: number;
  idle_hours: number;
  break_hours: number;
  productive_app_hours: number;
  neutral_app_hours: number;
  unproductive_app_hours: number;
  productivity_percentage: number | null;
  task_completion_rate: number | null;
  attendance_percentage: number | null;
  tasks_completed: number;
  tasks_due: number;
}

export interface TimeDistributionSlice {
  key: string;
  label: string;
  seconds: number;
  hours: number;
  percentage: number;
}

export interface AnalyticsOverviewResponse {
  date_range: AnalyticsDatePreset;
  start_date: string;
  end_date: string;
  previous_start_date: string;
  previous_end_date: string;
  timezone: string;
  scope_label: string;
  data_availability_note: string;
  kpis: KpiDeltaCard[];
  time_distribution: TimeDistributionSlice[];
  app_usage_distribution: TimeDistributionSlice[];
  daily_trends: DailyProductivityTrendPoint[];
  weekly_trends: PeriodSummaryBucket[];
  monthly_trends: PeriodSummaryBucket[];
  department_comparisons: DepartmentComparisonPoint[];
  rules: ProductivityRuleConfigRead;
}

export interface EmployeeAnalyticsItem {
  employee_id: string;
  employee_code: string;
  employee_name: string;
  department_id: string;
  department_name: string;
  designation: string;
  total_working_hours: number;
  active_hours: number;
  idle_hours: number;
  break_hours: number;
  productive_app_hours: number;
  neutral_app_hours: number;
  unproductive_app_hours: number;
  productivity_percentage: number | null;
  tasks_completed: number;
  tasks_pending: number;
  tasks_overdue: number;
  task_completion_rate: number | null;
  attendance_percentage: number | null;
  present_days: number;
  scheduled_days: number;
  has_tracking_data: boolean;
}

export interface EmployeeAnalyticsListResponse {
  start_date: string;
  end_date: string;
  timezone: string;
  items: EmployeeAnalyticsItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface EmployeeDetailAnalyticsResponse {
  employee: EmployeeAnalyticsItem;
  start_date: string;
  end_date: string;
  timezone: string;
  daily_trends: DailyProductivityTrendPoint[];
  weekly_summaries: PeriodSummaryBucket[];
  monthly_summaries: PeriodSummaryBucket[];
  activity_timeline: Array<{
    occurred_at: string;
    event_type: string;
    duration_seconds: number;
    idle_seconds: number;
    application_name: string | null;
  }>;
  application_distribution: Array<{
    application_name: string;
    executable_name: string;
    category: string;
    duration_seconds: number;
    duration_hours: number;
    percentage: number;
  }>;
  break_history: Array<{
    id: string;
    break_type: string;
    reason: string | null;
    started_at: string;
    ended_at: string | null;
    duration_minutes: number;
  }>;
  attendance_history: Array<{
    attendance_date: string;
    status: string;
    check_in_at: string | null;
    check_out_at: string | null;
    total_working_minutes: number;
    late_duration_minutes: number;
    notes: string | null;
  }>;
  task_history: Array<{
    task_id: string;
    task_code: string;
    title: string;
    project_name: string;
    status: string;
    priority: string;
    due_date: string;
    estimated_hours: number;
    actual_hours: number;
    is_overdue: boolean;
  }>;
  project_contributions: Array<{
    project_id: string;
    project_name: string;
    project_code: string;
    tasks_assigned: number;
    tasks_completed: number;
    logged_hours: number;
    estimated_hours: number;
  }>;
  rules: ProductivityRuleConfigRead;
}

export interface DepartmentAnalyticsListResponse {
  start_date: string;
  end_date: string;
  timezone: string;
  items: DepartmentComparisonPoint[];
  total: number;
}

export interface DepartmentDetailAnalyticsResponse {
  department: DepartmentComparisonPoint;
  start_date: string;
  end_date: string;
  timezone: string;
  daily_trends: DailyProductivityTrendPoint[];
  attendance_trends: Array<{
    date: string;
    present: number;
    late: number;
    absent: number;
    half_day: number;
  }>;
  employees: EmployeeAnalyticsItem[];
}

export interface WorkingHoursReportRow {
  employee_id: string;
  employee_code: string;
  employee_name: string;
  department_name: string;
  period_label: string;
  first_login: string | null;
  last_logout: string | null;
  total_session_hours: number;
  total_tracked_hours: number;
  active_hours: number;
  idle_hours: number;
  break_hours: number;
  overtime_hours: number;
  work_sessions_count: number;
  session_interruptions: number;
  scheduled_hours: number;
  has_tracking_data: boolean;
}

export interface WorkingHoursReportResponse {
  start_date: string;
  end_date: string;
  grouping: string;
  timezone: string;
  summary: Record<string, number>;
  items: WorkingHoursReportRow[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface AttendanceReportResponse {
  start_date: string;
  end_date: string;
  timezone: string;
  summary: {
    present_days: number;
    absent_days: number;
    half_days: number;
    late_logins: number;
    early_logouts: number;
    scheduled_working_days: number;
    approved_leave_days: number;
    attendance_percentage: number | null;
  };
  department_comparison: Array<{
    department_id: string;
    department_name: string;
    employee_count: number;
    attendance_percentage: number | null;
  }>;
  late_arrival_trends: Array<{
    date: string;
    late_count: number;
    present_count: number;
  }>;
  monthly_calendar: Array<{
    date: string;
    present: number;
    late: number;
    absent: number;
    half_day: number;
    on_leave: number;
    holiday: number;
  }>;
  items: Array<{
    employee_id: string;
    employee_code: string;
    employee_name: string;
    department_name: string;
    scheduled_working_days: number;
    present_days: number;
    absent_days: number;
    half_days: number;
    late_logins: number;
    early_logouts: number;
    approved_leave_days: number;
    attendance_percentage: number | null;
    total_working_hours: number;
  }>;
  history: Array<{
    attendance_date: string;
    employee_id: string;
    employee_code: string;
    employee_name: string;
    department_name: string;
    status: string;
    check_in_at: string | null;
    check_out_at: string | null;
    total_working_minutes: number;
    late_duration_minutes: number;
    notes: string | null;
  }>;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface AppUsageReportResponse {
  start_date: string;
  end_date: string;
  timezone: string;
  summary: Record<string, number>;
  most_used_applications: Array<{
    application_name: string;
    executable_name: string;
    category: string;
    duration_seconds: number;
    duration_hours: number;
    users_count: number;
  }>;
  employee_usage: Array<{
    employee_id: string;
    employee_code: string;
    employee_name: string;
    department_name: string;
    productive_hours: number;
    neutral_hours: number;
    unproductive_hours: number;
    unclassified_hours: number;
    total_hours: number;
    productivity_percentage: number | null;
  }>;
  department_usage: Array<{
    department_id: string;
    department_name: string;
    productive_hours: number;
    neutral_hours: number;
    unproductive_hours: number;
    unclassified_hours: number;
    total_hours: number;
  }>;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface WebsiteUsageReportResponse {
  start_date: string;
  end_date: string;
  timezone: string;
  summary: Record<string, number>;
  most_used_domains: Array<{
    domain: string;
    category: string;
    duration_seconds: number;
    duration_hours: number;
    users_count: number;
  }>;
  employee_usage: Array<{
    employee_id: string;
    employee_code: string;
    employee_name: string;
    department_name: string;
    productive_hours: number;
    neutral_hours: number;
    unproductive_hours: number;
    total_hours: number;
  }>;
  department_usage: Array<{
    department_id: string;
    department_name: string;
    productive_hours: number;
    neutral_hours: number;
    unproductive_hours: number;
    total_hours: number;
  }>;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface TaskPerformanceReportResponse {
  start_date: string;
  end_date: string;
  timezone: string;
  summary: Record<string, number | string | null>;
  employee_tasks: Array<{
    employee_id: string;
    employee_code: string;
    employee_name: string;
    department_name: string;
    total_assigned: number;
    completed: number;
    in_progress: number;
    awaiting_review: number;
    pending: number;
    overdue: number;
    estimated_hours: number;
    actual_hours: number;
    completion_rate: number | null;
  }>;
  department_tasks: Array<{
    department_id: string | null;
    department_name: string;
    total_assigned: number;
    completed: number;
    overdue: number;
    estimated_hours: number;
    actual_hours: number;
    completion_rate: number | null;
  }>;
  deadline_compliance: Array<{
    task_id: string;
    task_code: string;
    title: string;
    project_name: string;
    assignee: string;
    status: string;
    due_date: string;
    estimated_hours: number;
    actual_hours: number;
    compliance_state: string;
  }>;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ProjectPerformanceReportResponse {
  start_date: string;
  end_date: string;
  timezone: string;
  summary: Record<string, number>;
  projects: Array<{
    project_id: string;
    project_code: string;
    project_name: string;
    department_name: string;
    status: string;
    members_count: number;
    total_tasks: number;
    completed_tasks: number;
    overdue_tasks: number;
    completion_percentage: number;
    estimated_hours: number;
    actual_hours: number;
    variance_hours: number;
  }>;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ReportBuilderPayload {
  report_name: string;
  report_category: ReportCategory;
  file_format: ReportFormat;
  date_range: AnalyticsDatePreset;
  start_date?: string | null;
  end_date?: string | null;
  employee_ids?: string[];
  department_ids?: string[];
  project_ids?: string[];
  selected_metrics?: string[];
  grouping?: string;
  sort_by?: string;
  sort_order?: "asc" | "desc";
  timezone?: string;
}

export interface ReportPreviewResponse {
  report_name: string;
  report_category: ReportCategory;
  start_date: string;
  end_date: string;
  timezone: string;
  applied_filters: Record<string, unknown>;
  summary_kpis: Record<string, unknown>;
  columns: string[];
  rows: Array<Record<string, unknown>>;
  total_rows: number;
}

export interface GeneratedReportRead {
  id: string;
  report_name: string;
  report_category: ReportCategory;
  file_format: ReportFormat;
  date_range_preset: string;
  start_date: string;
  end_date: string;
  filters_json: Record<string, unknown> | null;
  summary_json: Record<string, unknown> | null;
  file_size_bytes: number;
  status: "pending" | "completed" | "failed";
  error_message: string | null;
  generated_by_user_id: string | null;
  generated_by_name: string;
  generated_at: string;
  scheduled_report_id: string | null;
}

export interface GeneratedReportListResponse {
  items: GeneratedReportRead[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ScheduledReportRead {
  id: string;
  report_name: string;
  report_category: ReportCategory;
  date_range_rule: string;
  frequency: ScheduleFrequency;
  export_format: ReportFormat;
  recipients: string[];
  filters_json: Record<string, unknown> | null;
  is_enabled: boolean;
  next_run_at: string;
  last_run_at: string | null;
  last_delivery_status: string | null;
  last_report_id: string | null;
  recent_deliveries: Array<{
    id: string;
    scheduled_report_id: string;
    generated_report_id: string | null;
    recipients: string[];
    status: DeliveryStatus;
    error_message: string | null;
    attempted_at: string;
    delivered_at: string | null;
  }>;
  created_at: string;
  updated_at: string;
}

export interface ScheduledReportListResponse {
  items: ScheduledReportRead[];
  total: number;
  smtp_configured: boolean;
}

export interface ReportAuditLogRead {
  id: string;
  report_id: string | null;
  scheduled_report_id: string | null;
  actor_user_id: string | null;
  actor_email: string | null;
  action: string;
  details: string | null;
  occurred_at: string;
}
