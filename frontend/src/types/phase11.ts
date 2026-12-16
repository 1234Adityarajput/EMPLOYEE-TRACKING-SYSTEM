export type AttendanceStatus11 =
  | "present"
  | "absent"
  | "late"
  | "half_day"
  | "on_leave"
  | "holiday"
  | "weekly_off"
  | "pending_verification";

export type CorrectionRequestType =
  | "missing_login"
  | "missing_logout"
  | "incorrect_duration"
  | "incorrect_status"
  | "missed_break"
  | "other";

export type CorrectionStatus = "pending" | "approved" | "rejected";

export interface AttendancePolicyRead {
  id: string;
  name: string;
  department_id: string | null;
  department_name: string | null;
  shift_id: string | null;
  shift_name: string | null;
  standard_daily_hours: number;
  login_grace_minutes: number;
  late_threshold_minutes: number;
  half_day_threshold_hours: number;
  early_logout_threshold_minutes: number;
  overtime_enabled: boolean;
  overtime_threshold_hours: number;
  min_working_hours_for_present: number;
  weekly_off_days: string[];
  holiday_handling: "exclude_from_working" | "pay_as_present" | "optional_work";
  calculation_method: "tracked_session_time" | "active_time";
  missing_logout_handling: "pending_verification" | "cap_at_shift_end" | "mark_half_day";
  late_login_alert_enabled: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface WeeklyOffConfigRead {
  id: string;
  name: string;
  department_id: string | null;
  department_name: string | null;
  employee_id: string | null;
  employee_name: string | null;
  weekly_off_days: string[];
  alternate_saturdays: boolean;
  effective_from: string;
  is_active: boolean;
}

export interface AttendanceTimelineItem {
  timestamp: string;
  event_kind: string;
  title: string;
  source: "actual_timestamp" | "system_calculated";
  details: string | null;
}

export interface AttendanceDetailViewResponse {
  attendance_id: string | null;
  employee_id: string;
  employee_code: string;
  employee_name: string;
  department_name: string;
  designation: string;
  attendance_date: string;
  assigned_shift: string | null;
  scheduled_login_time: string | null;
  actual_first_login: string | null;
  scheduled_logout_time: string | null;
  actual_last_logout: string | null;
  total_tracked_minutes: number;
  active_minutes: number;
  idle_minutes: number;
  break_minutes: number;
  late_arrival_minutes: number;
  early_departure_minutes: number;
  status: AttendanceStatus11;
  is_verified: boolean;
  is_regularized: boolean;
  notes: string | null;
  timeline: AttendanceTimelineItem[];
}

export interface AttendanceCorrectionRead {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  attendance_id: string | null;
  attendance_date: string;
  request_type: CorrectionRequestType;
  requested_check_in_at: string | null;
  requested_check_out_at: string | null;
  requested_status: AttendanceStatus11 | null;
  requested_break_minutes: number | null;
  reason: string;
  attachment_name: string | null;
  status: CorrectionStatus;
  original_snapshot_json: Record<string, unknown> | null;
  corrected_snapshot_json: Record<string, unknown> | null;
  reviewer_name: string | null;
  review_comments: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AttendanceAuditLogRead {
  id: string;
  attendance_id: string | null;
  correction_request_id: string | null;
  employee_id: string | null;
  actor_email: string | null;
  action: string;
  original_data_json: Record<string, unknown> | null;
  new_data_json: Record<string, unknown> | null;
  details: string | null;
  occurred_at: string;
}

export interface LeaveTypeConfigRead {
  id: string;
  code: string;
  name: string;
  description: string | null;
  annual_allocation: number;
  carry_forward_enabled: boolean;
  max_carry_forward_days: number;
  is_paid: boolean;
  is_enabled: boolean;
  min_duration_days: number;
  max_duration_days: number;
  requires_document: boolean;
  legacy_enum: string | null;
}

export interface LeaveBalanceRead {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  leave_type_id: string;
  leave_type_code: string;
  leave_type_name: string;
  is_paid: boolean;
  year: number;
  allocated_days: number;
  carried_forward_days: number;
  used_days: number;
  pending_days: number;
  remaining_days: number;
}

export interface LeaveApplicationRead {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  leave_type: "casual" | "sick" | "earned" | "paid" | "unpaid" | "emergency" | "other";
  leave_type_config_id: string | null;
  leave_type_name: string;
  start_date: string;
  end_date: string;
  number_of_days: number;
  is_half_day: boolean;
  half_day_session: string | null;
  reason: string;
  attachment_name: string | null;
  request_date: string;
  approval_status: "pending" | "approved" | "rejected" | "info_requested" | "cancelled";
  admin_comments: string | null;
  info_requested_message: string | null;
  reviewed_at: string | null;
  cancelled_at: string | null;
  approvals: Array<{
    id: string;
    actor_name: string;
    action: string;
    comments: string | null;
    occurred_at: string;
  }>;
  created_at: string;
  updated_at: string;
}

export interface LeaveAnalyticsSummary {
  total_requests: number;
  pending_approvals: number;
  approved_leaves: number;
  rejected_leaves: number;
  cancelled_leaves: number;
  employees_currently_on_leave: number;
  monthly_trends: Array<{ month: string; count: number; days: number }>;
  department_distribution: Array<{ department: string; count: number }>;
  type_distribution: Array<{ leave_type: string; count: number }>;
}

export interface ShiftRead11 {
  id: string;
  name: string;
  shift_code: string | null;
  shift_type: "general" | "morning" | "evening" | "night" | "flexible" | "custom";
  start_time: string;
  end_time: string;
  is_overnight: boolean;
  is_flexible: boolean;
  break_duration_minutes: number;
  grace_period_minutes: number;
  weekly_off_days: string[];
  department_id: string | null;
  department_name: string | null;
  timezone: string;
  is_active: boolean;
  assigned_employees_count: number;
  created_at: string;
  updated_at: string;
}

export interface ShiftAssignmentRead11 {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  shift_id: string;
  shift_name: string;
  shift_code: string | null;
  shift_type: "general" | "morning" | "evening" | "night" | "flexible" | "custom";
  start_time: string | null;
  end_time: string | null;
  is_overnight: boolean;
  is_flexible: boolean;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
  notes: string | null;
}
