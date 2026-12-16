import { buildApiUrl } from "@/lib/env";
import { EmployeeApiError } from "@/lib/employee-service";
import type { BackendErrorPayload } from "@/types/api";
import type {
  AttendanceDashboardSummary,
  AttendanceListResponse,
  AttendanceRecordItem,
  AttendanceStatus,
  DatePreset,
  EmployeeAttendanceCalendarResponse,
  EmployeeAttendanceHistoryResponse,
  HolidayPayload,
  HolidayRead,
  LeaveApprovalStatus,
  LeaveListResponse,
  LeaveRequestPayload,
  LeaveRequestRead,
  LeaveType,
  ScheduleAssignmentRead,
  ShiftAssignmentRead,
  ShiftPayload,
  ShiftRead,
  TrendRange,
  WorkSchedulePayload,
  WorkScheduleRead,
} from "@/types/attendance-management";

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
      "Unable to reach the FastAPI backend server.",
      0,
      "NETWORK_UNREACHABLE"
    );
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

export interface AttendanceQueryParams {
  search?: string;
  department_id?: string;
  employee_id?: string;
  status?: AttendanceStatus | "";
  start_date?: string;
  end_date?: string;
  sort_by?: string;
  sort_order?: "asc" | "desc";
  page?: number;
  page_size?: number;
}

function buildAttendanceQs(params: AttendanceQueryParams): string {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.department_id) qs.set("department_id", params.department_id);
  if (params.employee_id) qs.set("employee_id", params.employee_id);
  if (params.status) qs.set("status", params.status);
  if (params.start_date) qs.set("start_date", params.start_date);
  if (params.end_date) qs.set("end_date", params.end_date);
  if (params.sort_by) qs.set("sort_by", params.sort_by);
  if (params.sort_order) qs.set("sort_order", params.sort_order);
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));
  const str = qs.toString();
  return str ? `?${str}` : "";
}

export const attendanceApi = {
  getSummary: (
    token: string,
    params: {
      preset: DatePreset;
      start_date?: string;
      end_date?: string;
      trend_range: TrendRange;
      department_id?: string;
      employee_id?: string;
    }
  ) => {
    const qs = new URLSearchParams({
      preset: params.preset,
      trend_range: params.trend_range,
    });
    if (params.start_date) qs.set("start_date", params.start_date);
    if (params.end_date) qs.set("end_date", params.end_date);
    if (params.department_id) qs.set("department_id", params.department_id);
    if (params.employee_id) qs.set("employee_id", params.employee_id);
    return apiReq<AttendanceDashboardSummary>(
      `/attendance/summary?${qs.toString()}`,
      token
    );
  },

  getAnalytics: (
    token: string,
    params: {
      date_range?: string;
      start_date?: string;
      end_date?: string;
      department_id?: string;
      employee_id?: string;
    }
  ) => {
    const qs = new URLSearchParams();
    if (params.date_range) qs.set("date_range", params.date_range);
    if (params.start_date) qs.set("start_date", params.start_date);
    if (params.end_date) qs.set("end_date", params.end_date);
    if (params.department_id) qs.set("department_id", params.department_id);
    if (params.employee_id) qs.set("employee_id", params.employee_id);
    const str = qs.toString();
    return apiReq<{
      department_comparison?: Array<{
        department_id: string;
        department_name: string;
        employee_count: number;
        attendance_percentage: number;
      }>;
    }>(`/attendance/analytics${str ? `?${str}` : ""}`, token);
  },

  listAttendance: (token: string, params: AttendanceQueryParams) =>
    apiReq<AttendanceListResponse>(
      `/attendance${buildAttendanceQs(params)}`,
      token
    ),

  recalculate: (
    token: string,
    payload: { target_date: string; end_date?: string; employee_id?: string }
  ) =>
    apiReq<AttendanceRecordItem[]>("/attendance/recalculate", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  exportCsv: async (
    token: string,
    params: AttendanceQueryParams
  ): Promise<string> => {
    const url = buildApiUrl(`/attendance/export${buildAttendanceQs(params)}`);
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) {
      throw new EmployeeApiError(
        `Export failed with HTTP ${res.status}`,
        res.status
      );
    }
    return res.text();
  },

  getEmployeeHistory: (token: string, employeeId: string) =>
    apiReq<EmployeeAttendanceHistoryResponse>(
      `/attendance/employees/${employeeId}/history`,
      token
    ),

  getEmployeeCalendar: (
    token: string,
    employeeId: string,
    year: number,
    month: number
  ) =>
    apiReq<EmployeeAttendanceCalendarResponse>(
      `/attendance/employees/${employeeId}/calendar?year=${year}&month=${month}`,
      token
    ),

  // Work Schedules
  listSchedules: (token: string) =>
    apiReq<WorkScheduleRead[]>("/schedules", token),

  createSchedule: (token: string, payload: WorkSchedulePayload) =>
    apiReq<WorkScheduleRead>("/schedules", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateSchedule: (
    token: string,
    id: string,
    payload: Partial<WorkSchedulePayload>
  ) =>
    apiReq<WorkScheduleRead>(`/schedules/${id}`, token, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  toggleScheduleActive: (token: string, id: string) =>
    apiReq<WorkScheduleRead>(`/schedules/${id}/toggle-active`, token, {
      method: "POST",
    }),

  listScheduleAssignments: (token: string) =>
    apiReq<ScheduleAssignmentRead[]>("/schedules/assignments", token),

  assignScheduleToEmployees: (
    token: string,
    scheduleId: string,
    payload: { employee_ids: string[]; effective_from: string }
  ) =>
    apiReq<ScheduleAssignmentRead[]>(
      `/schedules/${scheduleId}/assign-employees`,
      token,
      { method: "POST", body: JSON.stringify(payload) }
    ),

  assignScheduleToDepartment: (
    token: string,
    scheduleId: string,
    payload: {
      department_id: string;
      effective_from: string;
      apply_to_existing_employees: boolean;
    }
  ) =>
    apiReq<WorkScheduleRead>(
      `/schedules/${scheduleId}/assign-department`,
      token,
      { method: "POST", body: JSON.stringify(payload) }
    ),

  // Shifts
  listShifts: (token: string) => apiReq<ShiftRead[]>("/shifts", token),

  createShift: (token: string, payload: ShiftPayload) =>
    apiReq<ShiftRead>("/shifts", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateShift: (token: string, id: string, payload: Partial<ShiftPayload>) =>
    apiReq<ShiftRead>(`/shifts/${id}`, token, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  listShiftAssignments: (token: string) =>
    apiReq<ShiftAssignmentRead[]>("/shifts/assignments", token),

  assignShiftToEmployees: (
    token: string,
    shiftId: string,
    payload: { employee_ids: string[]; effective_from: string }
  ) =>
    apiReq<ShiftAssignmentRead[]>(
      `/shifts/${shiftId}/assign-employees`,
      token,
      { method: "POST", body: JSON.stringify(payload) }
    ),

  // Holidays
  listHolidays: (token: string, year?: number) =>
    apiReq<HolidayRead[]>(
      `/holidays${year ? `?year=${year}` : ""}`,
      token
    ),

  createHoliday: (token: string, payload: HolidayPayload) =>
    apiReq<HolidayRead>("/holidays", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateHoliday: (
    token: string,
    id: string,
    payload: Partial<HolidayPayload>
  ) =>
    apiReq<HolidayRead>(`/holidays/${id}`, token, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteHoliday: (token: string, id: string) =>
    apiReq<{ message: string }>(`/holidays/${id}`, token, {
      method: "DELETE",
    }),

  // Leaves
  listLeaves: (
    token: string,
    params: {
      search?: string;
      approval_status?: LeaveApprovalStatus | "";
      leave_type?: LeaveType | "";
      page?: number;
      page_size?: number;
    }
  ) => {
    const qs = new URLSearchParams();
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.approval_status)
      qs.set("approval_status", params.approval_status);
    if (params.leave_type) qs.set("leave_type", params.leave_type);
    if (params.page) qs.set("page", String(params.page));
    if (params.page_size) qs.set("page_size", String(params.page_size));
    const q = qs.toString();
    return apiReq<LeaveListResponse>(`/leaves${q ? `?${q}` : ""}`, token);
  },

  createLeave: (token: string, payload: LeaveRequestPayload) =>
    apiReq<LeaveRequestRead>("/leaves", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  approveLeave: (token: string, leaveId: string, adminComments?: string) =>
    apiReq<LeaveRequestRead>(`/leaves/${leaveId}/approve`, token, {
      method: "POST",
      body: JSON.stringify({ admin_comments: adminComments || null }),
    }),

  rejectLeave: (token: string, leaveId: string, adminComments?: string) =>
    apiReq<LeaveRequestRead>(`/leaves/${leaveId}/reject`, token, {
      method: "POST",
      body: JSON.stringify({ admin_comments: adminComments || null }),
    }),
};
