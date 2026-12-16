import { EmployeeApiError } from "@/lib/employee-service";
import { buildApiUrl } from "@/lib/env";
import type { BackendErrorPayload } from "@/types/api";
import type { EmployeeAttendanceHistoryResponse } from "@/types/attendance-management";
import type {
  AttendanceAuditLogRead,
  AttendanceCorrectionRead,
  AttendanceDetailViewResponse,
  AttendancePolicyRead,
  CorrectionRequestType,
  LeaveAnalyticsSummary,
  LeaveApplicationRead,
  LeaveBalanceRead,
  LeaveTypeConfigRead,
  ShiftAssignmentRead11,
  ShiftRead11,
  WeeklyOffConfigRead,
} from "@/types/phase11";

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
        ...(options.body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
      cache: "no-store",
    });
  } catch {
    throw new EmployeeApiError(
      "Unable to reach FastAPI Attendance & Leave service.",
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
    const err = parsed as BackendErrorPayload | null;
    throw new EmployeeApiError(
      err?.error?.message ?? `Request failed with HTTP ${res.status}`,
      res.status,
      err?.error?.code ?? `HTTP_${res.status}`
    );
  }
  return parsed as T;
}

export const phase11Service = {
  // Policies & Weekly Offs
  listPolicies: (token: string) =>
    apiReq<AttendancePolicyRead[]>("/attendance/policies", token),
  createPolicy: (token: string, payload: Record<string, unknown>) =>
    apiReq<AttendancePolicyRead>("/attendance/policies", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updatePolicy: (token: string, id: string, payload: Record<string, unknown>) =>
    apiReq<AttendancePolicyRead>(`/attendance/policies/${id}`, token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deletePolicy: (token: string, id: string) =>
    apiReq<{ message: string }>(`/attendance/policies/${id}`, token, {
      method: "DELETE",
    }),

  listWeeklyOffs: (token: string) =>
    apiReq<WeeklyOffConfigRead[]>("/attendance/weekly-offs", token),
  createWeeklyOff: (token: string, payload: Record<string, unknown>) =>
    apiReq<WeeklyOffConfigRead>("/attendance/weekly-offs", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteWeeklyOff: (token: string, id: string) =>
    apiReq<{ message: string }>(`/attendance/weekly-offs/${id}`, token, {
      method: "DELETE",
    }),

  // Attendance Detail & Self-Service
  getMyAttendance: (token: string) =>
    apiReq<EmployeeAttendanceHistoryResponse>("/attendance/my", token),
  getAttendanceDetail: (token: string, employeeId: string, targetDate: string) =>
    apiReq<AttendanceDetailViewResponse>(
      `/attendance/${employeeId}/detail?target_date=${encodeURIComponent(targetDate)}`,
      token
    ),
  directCorrection: (
    token: string,
    attendanceId: string,
    payload: Record<string, unknown>
  ) =>
    apiReq(`/attendance/${attendanceId}/correction`, token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  // Corrections & Audit Logs
  listCorrections: (token: string, statusFilter = "") =>
    apiReq<AttendanceCorrectionRead[]>(
      `/attendance/corrections${statusFilter ? `?status=${statusFilter}` : ""}`,
      token
    ),
  submitCorrection: (
    token: string,
    payload: {
      attendance_date: string;
      request_type: CorrectionRequestType;
      requested_check_in_at?: string | null;
      requested_check_out_at?: string | null;
      requested_status?: string | null;
      requested_break_minutes?: number | null;
      reason: string;
    }
  ) =>
    apiReq<AttendanceCorrectionRead>("/attendance/corrections", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  uploadCorrectionAttachment: (token: string, requestId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return apiReq<AttendanceCorrectionRead>(
      `/attendance/corrections/${requestId}/attachment`,
      token,
      { method: "POST", body: fd }
    );
  },
  approveCorrection: (token: string, requestId: string, review_comments: string) =>
    apiReq<AttendanceCorrectionRead>(
      `/attendance/corrections/${requestId}/approve`,
      token,
      { method: "PUT", body: JSON.stringify({ review_comments }) }
    ),
  rejectCorrection: (token: string, requestId: string, review_comments: string) =>
    apiReq<AttendanceCorrectionRead>(
      `/attendance/corrections/${requestId}/reject`,
      token,
      { method: "PUT", body: JSON.stringify({ review_comments }) }
    ),
  listAttendanceAuditLogs: (token: string) =>
    apiReq<AttendanceAuditLogRead[]>("/attendance/audit-logs", token),

  // Shifts
  listShifts: (token: string) => apiReq<ShiftRead11[]>("/shifts", token),
  createShift: (token: string, payload: Record<string, unknown>) =>
    apiReq<ShiftRead11>("/shifts", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateShift: (token: string, shiftId: string, payload: Record<string, unknown>) =>
    apiReq<ShiftRead11>(`/shifts/${shiftId}`, token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteShift: (token: string, shiftId: string) =>
    apiReq<{ message: string }>(`/shifts/${shiftId}`, token, {
      method: "DELETE",
    }),
  listShiftAssignments: (token: string, includeHistory = false) =>
    apiReq<ShiftAssignmentRead11[]>(
      `/shifts/assignments?include_history=${includeHistory ? "true" : "false"}`,
      token
    ),
  assignShift: (
    token: string,
    payload: {
      shift_id: string;
      employee_ids?: string[];
      department_id?: string | null;
      effective_from: string;
      effective_to?: string | null;
      notes?: string | null;
    }
  ) =>
    apiReq<ShiftAssignmentRead11[]>("/shifts/assign", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getMyShifts: (token: string) =>
    apiReq<ShiftAssignmentRead11[]>("/shifts/my", token),

  // Leave Types, Balances, Applications & Analytics
  listLeaveTypes: (token: string, enabledOnly = false) =>
    apiReq<LeaveTypeConfigRead[]>(
      `/leave/types?enabled_only=${enabledOnly ? "true" : "false"}`,
      token
    ),
  createLeaveType: (token: string, payload: Record<string, unknown>) =>
    apiReq<LeaveTypeConfigRead>("/leave/types", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateLeaveType: (token: string, id: string, payload: Record<string, unknown>) =>
    apiReq<LeaveTypeConfigRead>(`/leave/types/${id}`, token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  getLeaveAnalytics: (token: string) =>
    apiReq<LeaveAnalyticsSummary>("/leave/analytics", token),
  listLeaveBalances: (token: string, year?: number) =>
    apiReq<LeaveBalanceRead[]>(
      `/leave/balances${year ? `?year=${year}` : ""}`,
      token
    ),
  getEmployeeLeaveBalances: (token: string, employeeId: string, year?: number) =>
    apiReq<LeaveBalanceRead[]>(
      `/leave/balances/${employeeId}${year ? `?year=${year}` : ""}`,
      token
    ),
  listLeaveApplications: (token: string, approval_status = "") =>
    apiReq<LeaveApplicationRead[]>(
      `/leave/applications${approval_status ? `?approval_status=${approval_status}` : ""}`,
      token
    ),
  listMyLeaveApplications: (token: string) =>
    apiReq<LeaveApplicationRead[]>("/leave/applications/my", token),
  submitLeaveApplication: (token: string, payload: Record<string, unknown>) =>
    apiReq<LeaveApplicationRead>("/leave/applications", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  uploadLeaveAttachment: (token: string, applicationId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return apiReq<LeaveApplicationRead>(
      `/leave/applications/${applicationId}/attachment`,
      token,
      { method: "POST", body: fd }
    );
  },
  approveLeaveApplication: (token: string, id: string, admin_comments: string) =>
    apiReq<LeaveApplicationRead>(`/leave/applications/${id}/approve`, token, {
      method: "PUT",
      body: JSON.stringify({ admin_comments }),
    }),
  rejectLeaveApplication: (token: string, id: string, admin_comments: string) =>
    apiReq<LeaveApplicationRead>(`/leave/applications/${id}/reject`, token, {
      method: "PUT",
      body: JSON.stringify({ admin_comments }),
    }),
  requestInfoLeaveApplication: (token: string, id: string, message: string) =>
    apiReq<LeaveApplicationRead>(`/leave/applications/${id}/request-info`, token, {
      method: "PUT",
      body: JSON.stringify({ message }),
    }),
  cancelLeaveApplication: (token: string, id: string) =>
    apiReq<LeaveApplicationRead>(`/leave/applications/${id}/cancel`, token, {
      method: "PUT",
    }),
};
