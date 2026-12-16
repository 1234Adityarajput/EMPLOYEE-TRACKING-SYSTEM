import { EmployeeApiError } from "@/lib/employee-service";
import { buildApiUrl } from "@/lib/env";
import type { BackendErrorPayload } from "@/types/api";
import type {
  AnalyticsDatePreset,
  AnalyticsOverviewResponse,
  AppUsageReportResponse,
  AttendanceReportResponse,
  DepartmentAnalyticsListResponse,
  DepartmentDetailAnalyticsResponse,
  EmployeeAnalyticsListResponse,
  EmployeeDetailAnalyticsResponse,
  GeneratedReportListResponse,
  GeneratedReportRead,
  ProductivityRuleConfigRead,
  ProjectPerformanceReportResponse,
  ReportAuditLogRead,
  ReportBuilderPayload,
  ReportCategory,
  ReportFormat,
  ReportPreviewResponse,
  ScheduleFrequency,
  ScheduledReportListResponse,
  ScheduledReportRead,
  TaskPerformanceReportResponse,
  WebsiteUsageReportResponse,
  WorkingHoursReportResponse,
} from "@/types/analytics-reporting";

export interface AnalyticsQueryFilter {
  date_range?: AnalyticsDatePreset;
  start_date?: string;
  end_date?: string;
  department_id?: string;
  employee_id?: string;
  project_id?: string;
  timezone?: string;
  search?: string;
  grouping?: string;
  category?: string;
  sort_by?: string;
  sort_order?: "asc" | "desc";
  page?: number;
  page_size?: number;
}

function buildQs(params: AnalyticsQueryFilter): string {
  const qs = new URLSearchParams();
  if (params.date_range) qs.set("date_range", params.date_range);
  if (params.start_date) qs.set("start_date", params.start_date);
  if (params.end_date) qs.set("end_date", params.end_date);
  if (params.department_id) qs.set("department_id", params.department_id);
  if (params.employee_id) qs.set("employee_id", params.employee_id);
  if (params.project_id) qs.set("project_id", params.project_id);
  if (params.timezone) qs.set("timezone", params.timezone);
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.grouping) qs.set("grouping", params.grouping);
  if (params.category) qs.set("category", params.category);
  if (params.sort_by) qs.set("sort_by", params.sort_by);
  if (params.sort_order) qs.set("sort_order", params.sort_order);
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));
  const str = qs.toString();
  return str ? `?${str}` : "";
}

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
      "Unable to reach FastAPI Analytics & Reporting service.",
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

export const analyticsService = {
  getOverview: (token: string, filter: AnalyticsQueryFilter = {}) =>
    apiReq<AnalyticsOverviewResponse>(
      `/analytics/overview${buildQs(filter)}`,
      token
    ),

  getProductivity: (token: string, filter: AnalyticsQueryFilter = {}) =>
    apiReq<AnalyticsOverviewResponse>(
      `/analytics/productivity${buildQs(filter)}`,
      token
    ),

  getRules: (token: string) =>
    apiReq<ProductivityRuleConfigRead>("/analytics/rules", token),

  updateRules: (
    token: string,
    payload: Partial<Omit<ProductivityRuleConfigRead, "id" | "is_active" | "formulas">>
  ) =>
    apiReq<ProductivityRuleConfigRead>("/analytics/rules", token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  listEmployees: (token: string, filter: AnalyticsQueryFilter = {}) =>
    apiReq<EmployeeAnalyticsListResponse>(
      `/analytics/employees${buildQs(filter)}`,
      token
    ),

  getEmployeeDetail: (
    token: string,
    employeeId: string,
    filter: AnalyticsQueryFilter = {}
  ) =>
    apiReq<EmployeeDetailAnalyticsResponse>(
      `/analytics/employees/${employeeId}${buildQs(filter)}`,
      token
    ),

  listDepartments: (token: string, filter: AnalyticsQueryFilter = {}) =>
    apiReq<DepartmentAnalyticsListResponse>(
      `/analytics/departments${buildQs(filter)}`,
      token
    ),

  getDepartmentDetail: (
    token: string,
    departmentId: string,
    filter: AnalyticsQueryFilter = {}
  ) =>
    apiReq<DepartmentDetailAnalyticsResponse>(
      `/analytics/departments/${departmentId}${buildQs(filter)}`,
      token
    ),

  // Reports
  getWorkingHoursReport: (token: string, filter: AnalyticsQueryFilter = {}) =>
    apiReq<WorkingHoursReportResponse>(
      `/reports/working-hours${buildQs(filter)}`,
      token
    ),

  getAttendanceReport: (token: string, filter: AnalyticsQueryFilter = {}) =>
    apiReq<AttendanceReportResponse>(
      `/reports/attendance${buildQs(filter)}`,
      token
    ),

  getAppUsageReport: (token: string, filter: AnalyticsQueryFilter = {}) =>
    apiReq<AppUsageReportResponse>(
      `/reports/application-usage${buildQs(filter)}`,
      token
    ),

  getWebsiteUsageReport: (token: string, filter: AnalyticsQueryFilter = {}) =>
    apiReq<WebsiteUsageReportResponse>(
      `/reports/website-usage${buildQs(filter)}`,
      token
    ),

  getTasksReport: (token: string, filter: AnalyticsQueryFilter = {}) =>
    apiReq<TaskPerformanceReportResponse>(
      `/reports/tasks${buildQs(filter)}`,
      token
    ),

  getProjectsReport: (token: string, filter: AnalyticsQueryFilter = {}) =>
    apiReq<ProjectPerformanceReportResponse>(
      `/reports/projects${buildQs(filter)}`,
      token
    ),

  previewReport: (token: string, payload: ReportBuilderPayload) =>
    apiReq<ReportPreviewResponse>("/reports/preview", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  generateReport: (token: string, payload: ReportBuilderPayload) =>
    apiReq<GeneratedReportRead>("/reports/generate", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listReportHistory: (
    token: string,
    params: {
      category?: ReportCategory | "";
      file_format?: ReportFormat | "";
      page?: number;
      page_size?: number;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.category) qs.set("category", params.category);
    if (params.file_format) qs.set("file_format", params.file_format);
    if (params.page) qs.set("page", String(params.page));
    if (params.page_size) qs.set("page_size", String(params.page_size));
    const q = qs.toString();
    return apiReq<GeneratedReportListResponse>(
      `/reports/history${q ? `?${q}` : ""}`,
      token
    );
  },

  regenerateReport: (token: string, reportId: string) =>
    apiReq<GeneratedReportRead>(`/reports/${reportId}/regenerate`, token, {
      method: "POST",
    }),

  deleteReport: (token: string, reportId: string) =>
    apiReq<{ message: string }>(`/reports/${reportId}`, token, {
      method: "DELETE",
    }),

  downloadReportFile: async (
    token: string,
    reportId: string,
    fallbackName: string
  ) => {
    const url = buildApiUrl(`/reports/${reportId}/download`);
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) {
      let msg = `Download failed with HTTP ${res.status}`;
      try {
        const body = (await res.json()) as BackendErrorPayload;
        if (body?.error?.message) msg = body.error.message;
      } catch {
        // ignore
      }
      throw new EmployeeApiError(msg, res.status, `HTTP_${res.status}`);
    }
    const blob = await res.blob();
    const disp = res.headers.get("Content-Disposition") || "";
    const match = disp.match(/filename="?([^"]+)"?/i);
    const filename = match?.[1] ?? fallbackName;

    const objUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(objUrl);
  },

  listScheduledReports: (token: string) =>
    apiReq<ScheduledReportListResponse>("/reports/scheduled", token),

  createScheduledReport: (
    token: string,
    payload: {
      report_name: string;
      report_category: ReportCategory;
      date_range_rule: string;
      frequency: ScheduleFrequency;
      export_format: ReportFormat;
      recipients: string[];
      filters_json?: Record<string, unknown> | null;
      is_enabled: boolean;
    }
  ) =>
    apiReq<ScheduledReportRead>("/reports/scheduled", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateScheduledReport: (
    token: string,
    scheduleId: string,
    payload: Partial<{
      report_name: string;
      report_category: ReportCategory;
      date_range_rule: string;
      frequency: ScheduleFrequency;
      export_format: ReportFormat;
      recipients: string[];
      is_enabled: boolean;
    }>
  ) =>
    apiReq<ScheduledReportRead>(`/reports/scheduled/${scheduleId}`, token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  deleteScheduledReport: (token: string, scheduleId: string) =>
    apiReq<{ message: string }>(`/reports/scheduled/${scheduleId}`, token, {
      method: "DELETE",
    }),

  runScheduledReportNow: (token: string, scheduleId: string) =>
    apiReq<ScheduledReportRead>(`/reports/scheduled/${scheduleId}/run`, token, {
      method: "POST",
    }),

  listAuditLogs: (token: string, limit = 100) =>
    apiReq<ReportAuditLogRead[]>(`/reports/audit-logs?limit=${limit}`, token),
};
