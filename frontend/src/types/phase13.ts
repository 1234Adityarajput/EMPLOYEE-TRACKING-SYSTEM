export type EmployeeDeviceConnectionStatus = "online" | "offline" | "idle";
export type EmployeeDeviceRegistrationStatus =
  | "pending_approval"
  | "active"
  | "revoked"
  | "disabled"
  | "rejected";
export type RegistrationApprovalStatus = "pending" | "approved" | "rejected";
export type AgentReleaseStatus = "draft" | "published" | "deprecated" | "disabled";
export type AgentUpdateState =
  | "up_to_date"
  | "update_available"
  | "downloading"
  | "installed"
  | "failed";
export type MonitoringPolicyStatus = "draft" | "active" | "archived";
export type AuditResult = "success" | "denied" | "failure";
export type BackupStatus = "creating" | "verified" | "failed" | "restored";

export interface SystemAdminOverviewResponse {
  total_registered_devices: number;
  active_devices: number;
  offline_devices: number;
  revoked_devices: number;
  windows_agent_versions_count: number;
  security_alerts_count: number;
  pending_device_approvals: number;
  total_system_users: number;
  device_status_distribution: Array<{ status: string; count: number }>;
  agent_version_distribution: Array<{ version: string; count: number }>;
  registrations_over_time: Array<{ date: string; count: number }>;
  security_event_trends: Array<{ date: string; count: number }>;
  department_device_distribution: Array<{ department: string; count: number }>;
}

export interface AdminDeviceRead {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_id?: string | null;
  department_name: string;
  device_name: string;
  device_identifier: string;
  os_name: string;
  os_version?: string | null;
  agent_version: string;
  registration_date: string;
  last_active_at?: string | null;
  last_sync_at?: string | null;
  connection_status: EmployeeDeviceConnectionStatus;
  approval_status: EmployeeDeviceRegistrationStatus;
  effective_status: string;
  update_required: boolean;
  has_active_credential: boolean;
  credential_prefix?: string | null;
  approved_at?: string | null;
  rejected_reason?: string | null;
}

export interface DeviceCredentialRead {
  id: string;
  token_prefix: string;
  is_active: boolean;
  issued_at: string;
  expires_at?: string | null;
  last_used_at?: string | null;
  revoked_at?: string | null;
  revoke_reason?: string | null;
}

export interface DeviceRegistrationRequestRead {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  employee_device_id?: string | null;
  device_name: string;
  device_identifier: string;
  os_name: string;
  os_version?: string | null;
  agent_version: string;
  status: RegistrationApprovalStatus;
  is_duplicate_detected: boolean;
  requested_at: string;
  reviewed_at?: string | null;
  review_notes?: string | null;
  ip_address?: string | null;
}

export interface DeviceRegisterRequest13 {
  employee_id?: string | null;
  device_name: string;
  device_identifier: string;
  os_name: string;
  os_version?: string | null;
  agent_version: string;
}

export interface DeviceRegisterResponse13 {
  device: AdminDeviceRead;
  registration_request: DeviceRegistrationRequestRead;
  device_credential_token?: string | null;
  approval_required: boolean;
}

export interface DeviceSecurityHistoryResponse {
  device: AdminDeviceRead;
  credentials: DeviceCredentialRead[];
  registration_history: DeviceRegistrationRequestRead[];
  security_events: Array<{
    id: string;
    event_type: string;
    severity: string;
    description: string;
    ip_address?: string | null;
    occurred_at: string;
  }>;
  recent_syncs: Array<{
    id: string;
    event_type: string;
    source_app?: string | null;
    recorded_at: string;
  }>;
}

export interface AgentReleaseRead {
  id: string;
  version: string;
  platform: string;
  min_os_version?: string | null;
  status: AgentReleaseStatus;
  is_stable: boolean;
  allow_auto_update: boolean;
  release_notes?: string | null;
  installer_filename?: string | null;
  installer_size_bytes: number;
  sha256_checksum?: string | null;
  published_at?: string | null;
  created_at: string;
  installed_count: number;
}

export interface AgentReleaseCreate {
  version: string;
  platform?: string;
  min_os_version?: string | null;
  release_notes?: string | null;
  is_stable?: boolean;
  allow_auto_update?: boolean;
  status?: AgentReleaseStatus;
}

export interface AgentReleaseUpdate {
  status?: AgentReleaseStatus;
  is_stable?: boolean;
  allow_auto_update?: boolean;
  min_os_version?: string | null;
  release_notes?: string | null;
}

export interface AgentUpdateStatusRead {
  id: string;
  employee_device_id: string;
  device_name: string;
  employee_name: string;
  employee_code: string;
  installed_version: string;
  target_version?: string | null;
  state: AgentUpdateState;
  last_checked_at?: string | null;
  last_updated_at?: string | null;
  error_message?: string | null;
}

export interface AgentVersionsOverviewResponse {
  current_stable_version?: string | null;
  latest_available_version?: string | null;
  total_installed_agents: number;
  agents_requiring_updates: number;
  outdated_agent_count: number;
  failed_update_count: number;
  platform_scope: string;
  releases: AgentReleaseRead[];
  update_statuses: AgentUpdateStatusRead[];
}

export interface OrganizationSettingRead {
  id: string;
  organization_name: string;
  company_logo_url?: string | null;
  official_email?: string | null;
  contact_number?: string | null;
  address?: string | null;
  website?: string | null;
  timezone: string;
  date_format: string;
  time_format: string;
  week_start_day: string;
  default_working_days_json: string[];
  default_daily_hours: number;
  default_shift_name: string;
  default_break_minutes: number;
  default_idle_threshold_seconds: number;
  require_device_approval: boolean;
  password_min_length: number;
  password_require_special: boolean;
  max_failed_login_attempts: number;
  lockout_duration_minutes: number;
  session_expiration_minutes: number;
  allow_optional_2fa: boolean;
  updated_at: string;
}

export type OrganizationSettingUpdate = Partial<
  Omit<OrganizationSettingRead, "id" | "updated_at">
>;

export interface MonitoringPolicyVersionRead {
  id: string;
  policy_id: string;
  version_number: number;
  status: MonitoringPolicyStatus;
  effective_date: string;
  session_handling_mode: string;
  session_timeout_minutes: number;
  missed_logout_handling: string;
  idle_threshold_seconds: number;
  app_tracking_enabled: boolean;
  domain_tracking_enabled: boolean;
  permitted_break_minutes: number;
  break_categories_json: string[];
  break_alert_threshold_minutes: number;
  screenshot_enabled: boolean;
  screenshot_interval_seconds: number;
  screenshot_retention_days: number;
  visible_tray_indicator_required: boolean;
  allow_private_session_exclusion: boolean;
  covert_monitoring_blocked: boolean;
  keylogging_blocked: boolean;
  webcam_mic_blocked: boolean;
  change_notes?: string | null;
  published_at?: string | null;
  created_at: string;
}

export interface MonitoringPolicyUpdate {
  effective_date?: string;
  session_handling_mode?: string;
  session_timeout_minutes?: number;
  missed_logout_handling?: string;
  idle_threshold_seconds?: number;
  app_tracking_enabled?: boolean;
  domain_tracking_enabled?: boolean;
  permitted_break_minutes?: number;
  break_categories_json?: string[];
  break_alert_threshold_minutes?: number;
  screenshot_enabled?: boolean;
  screenshot_interval_seconds?: number;
  screenshot_retention_days?: number;
  allow_private_session_exclusion?: boolean;
  change_notes?: string | null;
}

export interface MonitoringPolicyResponse {
  policy_id: string;
  name: string;
  current_version: number;
  active_version: MonitoringPolicyVersionRead;
  history: MonitoringPolicyVersionRead[];
}

export interface AdminUserRead {
  id: string;
  email: string;
  full_name: string;
  role: "admin" | "manager" | "employee";
  role_id?: string | null;
  role_name?: string | null;
  is_super_admin: boolean;
  department?: string | null;
  is_active: boolean;
  failed_login_attempts: number;
  locked_until?: string | null;
  last_login_at?: string | null;
  two_factor_enabled: boolean;
  created_at: string;
}

export interface AdminUserCreate {
  email: string;
  full_name: string;
  password: string;
  role: "admin" | "manager" | "employee";
  role_id?: string | null;
  is_super_admin?: boolean;
  department?: string | null;
  is_active?: boolean;
}

export interface AdminUserUpdate {
  full_name?: string;
  role?: "admin" | "manager" | "employee";
  role_id?: string | null;
  is_super_admin?: boolean;
  department?: string | null;
  is_active?: boolean;
  two_factor_enabled?: boolean;
}

export interface PermissionRead {
  id: string;
  code: string;
  module: string;
  action: string;
  description?: string | null;
}

export interface RoleRead {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  base_role: string;
  is_system_role: boolean;
  is_super_admin: boolean;
  permission_codes: string[];
  user_count: number;
}

export interface RoleCreate {
  code: string;
  name: string;
  description?: string | null;
  base_role: string;
  permission_codes: string[];
}

export interface RoleUpdate {
  name?: string;
  description?: string | null;
  base_role?: string;
  permission_codes?: string[];
}

export interface PermissionMatrixResponse {
  roles: RoleRead[];
  permissions: PermissionRead[];
  modules: string[];
  actions: string[];
}

export interface UserSessionRead {
  id: string;
  user_id: string;
  user_email: string;
  user_name: string;
  ip_address?: string | null;
  user_agent?: string | null;
  issued_at: string;
  expires_at: string;
  last_activity_at?: string | null;
  is_active: boolean;
}

export interface LoginHistoryRead {
  id: string;
  user_id?: string | null;
  email: string;
  success: boolean;
  failure_reason?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  occurred_at: string;
}

export interface SecurityEventRead {
  id: string;
  event_type: string;
  severity: string;
  description: string;
  ip_address?: string | null;
  occurred_at: string;
}

export interface SystemAuditLogRead {
  id: string;
  actor_user_id?: string | null;
  actor_email?: string | null;
  actor_role?: string | null;
  action: string;
  module: string;
  entity_type?: string | null;
  entity_reference?: string | null;
  ip_address?: string | null;
  result: AuditResult;
  details?: string | null;
  metadata_json?: Record<string, unknown> | null;
  occurred_at: string;
}

export interface SystemAuditLogPaginatedResponse {
  items: SystemAuditLogRead[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface DataRetentionPolicyRead {
  id: string;
  category: string;
  label: string;
  retention_days: number;
  auto_cleanup_enabled: boolean;
  legal_hold: boolean;
  last_cleanup_at?: string | null;
  last_deleted_count: number;
  current_record_count: number;
}

export interface DataRetentionUpdateItem {
  category: string;
  retention_days: number;
  auto_cleanup_enabled: boolean;
  legal_hold: boolean;
}

export interface StorageSummaryResponse {
  total_storage_bytes: number;
  screenshot_storage_bytes: number;
  screenshot_count: number;
  report_storage_bytes: number;
  report_count: number;
  agent_release_bytes: number;
  backup_storage_bytes: number;
  database_storage_bytes?: number | null;
  available_disk_bytes?: number | null;
  failed_screenshot_uploads: number;
  monthly_usage: Array<{ month: string; bytes: number; files: number }>;
  category_breakdown: Array<{ category: string; bytes: number }>;
}

export interface SystemHealthResponse {
  checked_at: string;
  api_status: string;
  database_status: string;
  database_dialect: string;
  websocket_status: string;
  active_ws_connections: number;
  background_jobs_status: string;
  storage_status: string;
  email_service_status: string;
  windows_agent_sync_status: string;
  last_agent_sync_at?: string | null;
  last_successful_backup_at?: string | null;
  failed_background_jobs: number;
  recent_errors: Array<Record<string, unknown>>;
}

export interface BackupRecordRead {
  id: string;
  backup_code: string;
  status: BackupStatus;
  backup_type: string;
  file_path?: string | null;
  size_bytes: number;
  sha256_checksum?: string | null;
  verification_status: string;
  verified_at?: string | null;
  restored_at?: string | null;
  notes?: string | null;
  created_at: string;
}
