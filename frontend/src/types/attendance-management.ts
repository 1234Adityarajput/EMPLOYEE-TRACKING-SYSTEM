export type AttendanceStatus =
  | "present"
  | "absent"
  | "late"
  | "half_day"
  | "on_leave"
  | "holiday"
  | "weekly_off"
  | "pending_verification";

export type DatePreset =
  | "today"
  | "yesterday"
  | "this_week"
  | "this_month"
  | "custom";

export type TrendRange = "7d" | "30d" | "90d";

export type ShiftType = "general" | "morning" | "evening" | "night" | "flexible" | "custom";
export type HolidayType = "public" | "company" | "regional" | "optional";
export type LeaveType = "casual" | "sick" | "earned" | "paid" | "unpaid" | "emergency" | "other";
export type LeaveApprovalStatus = "pending" | "approved" | "rejected" | "info_requested" | "cancelled";

export interface AttendanceDistribution {
  present: number;
  absent: number;
  late: number;
  on_leave: number;
  half_day: number;
  holiday: number;
  weekly_off?: number;
  pending_verification?: number;
}

export interface DailyAttendanceTrendPoint {
  date: string;
  label: string;
  present: number;
  absent: number;
  late: number;
  on_leave: number;
  attendance_percentage: number;
}

export interface DepartmentAttendanceComparisonItem {
  department_id: string;
  department_name: string;
  employee_count: number;
  attendance_percentage: number;
}

export interface AttendanceDashboardSummary {
  total_employees: number;
  present_today: number;
  absent_today: number;
  late_arrivals: number;
  on_leave: number;
  half_day: number;
  weekly_off?: number;
  pending_verification?: number;
  attendance_percentage?: number;
  average_working_hours: number;
  distribution: AttendanceDistribution;
  daily_trend: DailyAttendanceTrendPoint[];
}

export interface AttendanceRecordItem {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_id: string;
  department_name: string;
  attendance_date: string;
  check_in_at: string | null;
  check_out_at: string | null;
  total_working_minutes: number;
  active_minutes?: number;
  idle_minutes?: number;
  break_duration_minutes: number;
  late_duration_minutes: number;
  early_departure_minutes?: number;
  status: AttendanceStatus;
  schedule_name: string | null;
  shift_name: string | null;
  is_overnight: boolean;
  is_verified?: boolean;
  is_regularized?: boolean;
  notes: string | null;
  is_demo?: boolean;
}

export interface AttendanceListResponse {
  items: AttendanceRecordItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface EmployeeAttendanceHistorySummary {
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  designation: string;
  present_days: number;
  absent_days: number;
  late_arrivals: number;
  half_days: number;
  leave_days: number;
  holiday_days: number;
  total_working_hours: number;
  average_daily_working_hours: number;
}

export interface EmployeeAttendanceHistoryResponse {
  summary: EmployeeAttendanceHistorySummary;
  records: AttendanceRecordItem[];
}

export interface AttendanceCalendarDay {
  date: string;
  status: AttendanceStatus | null;
  check_in_at: string | null;
  check_out_at: string | null;
  total_working_minutes: number;
  break_duration_minutes: number;
  late_duration_minutes: number;
  holiday_name: string | null;
  leave_type: LeaveType | null;
  leave_reason: string | null;
  schedule_name: string | null;
  shift_name: string | null;
  is_overnight: boolean;
  notes: string | null;
}

export interface EmployeeAttendanceCalendarResponse {
  summary: EmployeeAttendanceHistorySummary;
  year: number;
  month: number;
  days: AttendanceCalendarDay[];
}

export interface WorkScheduleRead {
  id: string;
  name: string;
  working_days: string[];
  start_time: string;
  end_time: string;
  daily_working_hours: number;
  break_duration_minutes: number;
  grace_period_minutes: number;
  timezone: string;
  effective_from: string;
  is_active: boolean;
  department_id: string | null;
  department_name: string | null;
  assigned_employees_count: number;
  created_at: string;
  updated_at: string;
  is_demo?: boolean;
}

export interface WorkSchedulePayload {
  name: string;
  working_days: string[];
  start_time: string;
  end_time: string;
  daily_working_hours: number;
  break_duration_minutes: number;
  grace_period_minutes: number;
  timezone: string;
  effective_from: string;
  is_active: boolean;
  department_id?: string | null;
}

export interface ScheduleAssignmentRead {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  work_schedule_id: string;
  schedule_name: string;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
}

export interface ShiftRead {
  id: string;
  name: string;
  shift_type: ShiftType;
  start_time: string;
  end_time: string;
  is_overnight: boolean;
  break_duration_minutes: number;
  grace_period_minutes: number;
  timezone: string;
  is_active: boolean;
  assigned_employees_count: number;
  created_at: string;
  updated_at: string;
  is_demo?: boolean;
}

export interface ShiftPayload {
  name: string;
  shift_type: ShiftType;
  start_time: string;
  end_time: string;
  is_overnight?: boolean;
  break_duration_minutes: number;
  grace_period_minutes: number;
  timezone: string;
  is_active: boolean;
}

export interface ShiftAssignmentRead {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  shift_id: string;
  shift_name: string;
  shift_type: ShiftType;
  is_overnight: boolean;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
}

export interface HolidayRead {
  id: string;
  name: string;
  holiday_date: string;
  description: string | null;
  holiday_type: HolidayType;
  department_id: string | null;
  department_name: string | null;
  applicable_employee_ids: string[] | null;
  created_at: string;
  updated_at: string;
  is_demo?: boolean;
}

export interface HolidayPayload {
  name: string;
  holiday_date: string;
  description?: string | null;
  holiday_type: HolidayType;
  department_id?: string | null;
}

export interface LeaveRequestRead {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  department_name: string;
  leave_type: LeaveType;
  start_date: string;
  end_date: string;
  number_of_days: number;
  reason: string;
  request_date: string;
  approval_status: LeaveApprovalStatus;
  admin_comments: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  is_demo?: boolean;
}

export interface LeaveRequestPayload {
  employee_id: string;
  leave_type: LeaveType;
  start_date: string;
  end_date: string;
  reason: string;
}

export interface LeaveListResponse {
  items: LeaveRequestRead[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}
