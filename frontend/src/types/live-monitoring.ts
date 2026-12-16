import type {
  DeviceConnectionStatus,
  DeviceRegistrationStatus,
} from "@/types/employee-management";

export type LiveWorkStatus =
  | "active"
  | "idle"
  | "on_break"
  | "offline"
  | "not_started";

export type SessionStatus = "active" | "on_break" | "ended";

export type ActivityEventType =
  | "USER_ACTIVE"
  | "USER_IDLE"
  | "BREAK_STARTED"
  | "BREAK_ENDED"
  | "HEARTBEAT"
  | "SESSION_STARTED"
  | "SESSION_ENDED"
  | "DEVICE_CONNECTED"
  | "DEVICE_DISCONNECTED";

export interface MonitoringKpiOverview {
  total_employees: number;
  currently_active: number;
  currently_idle: number;
  on_break: number;
  offline_employees: number;
  not_started_employees: number;
  active_work_sessions: number;
  active_pct: number;
  idle_pct: number;
  break_pct: number;
  offline_pct: number;
  heartbeat_timeout_seconds: number;
  default_idle_threshold_seconds: number;
  last_synced_at: string;
}

export interface LiveEmployeeDeviceInfo {
  id: string;
  device_name: string;
  device_identifier: string;
  os_name: string;
  os_version: string | null;
  agent_version: string;
  connection_status: DeviceConnectionStatus;
  registration_status: DeviceRegistrationStatus;
  last_seen_at: string | null;
  is_demo: boolean;
}

export interface LiveEmployeeBoardItem {
  employee_id: string;
  employee_code: string;
  full_name: string;
  email: string;
  profile_photo_url: string | null;
  department_id: string;
  department_name: string;
  designation: string;
  status: LiveWorkStatus;
  current_session_id: string | null;
  session_status: SessionStatus | null;
  session_started_at: string | null;
  total_session_seconds: number;
  active_seconds: number;
  idle_seconds: number;
  break_seconds: number;
  device: LiveEmployeeDeviceInfo | null;
  last_activity_at: string | null;
  last_heartbeat_at: string | null;
  current_application: string | null;
  idle_threshold_seconds: number;
  is_demo?: boolean;
}

export interface LiveEmployeeBoardResponse {
  items: LiveEmployeeBoardItem[];
  overview: MonitoringKpiOverview;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ActivityEventRead {
  id: string;
  employee_id: string;
  work_session_id: string | null;
  employee_device_id: string | null;
  event_type: ActivityEventType;
  occurred_at: string;
  duration_seconds: number;
  idle_seconds: number;
  application_name: string | null;
  metadata_json: Record<string, unknown> | null;
}

export interface RecentApplicationActivityRead {
  application_name: string;
  usage_duration_seconds: number;
  last_activity_at: string;
  events_count: number;
}

export interface WorkSessionRead {
  id: string;
  employee_id: string | null;
  employee_name: string | null;
  employee_code: string | null;
  employee_device_id: string | null;
  device_name: string | null;
  status: SessionStatus;
  started_at: string;
  ended_at: string | null;
  last_activity_at: string | null;
  break_started_at: string | null;
  active_seconds: number;
  idle_seconds: number;
  break_seconds: number;
  total_duration_seconds: number;
}

export interface LiveEmployeeDetailResponse {
  employee: LiveEmployeeBoardItem;
  current_session: WorkSessionRead | null;
  timeline: ActivityEventRead[];
  recent_applications: RecentApplicationActivityRead[];
}

export type MonitoringSortField =
  | "active_seconds"
  | "session_started_at"
  | "full_name"
  | "last_activity_at";

export interface MonitoringWsMessage {
  event:
    | "connected"
    | "pong"
    | "employee_status_updated"
    | "work_session_updated"
    | "heartbeat_received"
    | "device_status_changed"
    | "monitoring_overview_updated";
  timestamp: string;
  data?: Record<string, unknown>;
}
