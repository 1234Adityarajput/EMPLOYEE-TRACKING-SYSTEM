import type { DateRangeFilter } from "@/types/usage-monitoring";

export type ScreenshotUploadStatus = "uploaded" | "pending" | "failed";

export interface ScreenshotSummaryResponse {
  total_screenshots: number;
  captured_today: number;
  employees_monitored: number;
  pending_uploads: number;
  failed_uploads: number;
  total_storage_bytes: number;
  average_size_bytes: number;
  expiring_soon_count: number;
}

export interface ScreenshotItemRead {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_id: string | null;
  department_name: string;
  device_id: string | null;
  device_name: string;
  work_session_id: string;
  captured_at: string;
  active_application: string | null;
  image_format: string;
  image_width: number;
  image_height: number;
  file_size_bytes: number;
  content_type: string;
  upload_status: ScreenshotUploadStatus;
  retention_expires_at: string | null;
  is_privacy_paused: boolean;
  created_at: string;
  demo_image_url?: string;
}

export interface ScreenshotListResponse {
  items: ScreenshotItemRead[];
  summary: ScreenshotSummaryResponse;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ScreenshotSessionGroup {
  work_session_id: string;
  session_date: string;
  started_at: string;
  ended_at: string | null;
  session_status: string;
  device_name: string;
  screenshots: ScreenshotItemRead[];
}

export interface EmployeeScreenshotTimelineResponse {
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  start_date: string;
  end_date: string;
  total_screenshots: number;
  total_storage_bytes: number;
  session_groups: ScreenshotSessionGroup[];
}

export interface ScreenshotPolicyRead {
  id: string;
  name: string;
  is_enabled: boolean;
  is_default: boolean;
  capture_interval_seconds: number;
  image_format: "jpeg" | "png";
  image_quality: number;
  retention_days: number;
  allow_privacy_pause: boolean;
  department_id: string | null;
  department_name: string | null;
  employee_id: string | null;
  employee_name: string | null;
  work_schedule_id: string | null;
  work_schedule_name: string | null;
  viewer_roles: ("admin" | "manager")[];
  effective_start_date: string | null;
  effective_end_date: string | null;
  updated_at: string;
}

export interface DepartmentStorageStat {
  department_id: string | null;
  department_name: string;
  screenshot_count: number;
  storage_bytes: number;
  share_percentage: number;
}

export interface EmployeeStorageStat {
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  screenshot_count: number;
  storage_bytes: number;
  average_size_bytes: number;
  latest_capture_at: string | null;
}

export interface ScreenshotStorageAnalyticsResponse {
  total_storage_bytes: number;
  screenshot_count: number;
  average_size_bytes: number;
  expiring_within_7d_count: number;
  by_department: DepartmentStorageStat[];
  by_employee: EmployeeStorageStat[];
}

export interface ScreenshotAuditLogRead {
  id: string;
  screenshot_id: string | null;
  policy_id: string | null;
  employee_id: string | null;
  actor_email: string | null;
  action: string;
  details: string | null;
  occurred_at: string;
}

export interface ScreenshotFilterParams {
  date_range?: DateRangeFilter;
  start_date?: string;
  end_date?: string;
  department_id?: string;
  employee_id?: string;
  upload_status?: ScreenshotUploadStatus | "";
  search?: string;
  page?: number;
  page_size?: number;
}
