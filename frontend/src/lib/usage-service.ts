import { buildApiUrl } from "@/lib/env";
import { EmployeeApiError } from "@/lib/employee-service";
import type { BackendErrorPayload } from "@/types/api";
import type {
  ApplicationClassificationRead,
  ApplicationDetailResponse,
  ApplicationListResponse,
  ApplicationSummaryResponse,
  ClassificationHistoryRead,
  DateRangeFilter,
  DepartmentUsageAnalyticsResponse,
  EmployeeApplicationUsageResponse,
  EmployeeWebsiteUsageResponse,
  UsageClassification,
  WebsiteClassificationRead,
  WebsiteListResponse,
  WebsiteSummaryResponse,
} from "@/types/usage-monitoring";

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
      "Unable to reach FastAPI usage analytics service.",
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

export interface UsageFilterParams {
  date_range?: DateRangeFilter;
  start_date?: string;
  end_date?: string;
  department_id?: string;
  employee_id?: string;
  classification?: UsageClassification | "";
  search?: string;
  sort_order?: "asc" | "desc";
  page?: number;
  page_size?: number;
}

function buildUsageQs(params: UsageFilterParams): string {
  const qs = new URLSearchParams();
  if (params.date_range) qs.set("date_range", params.date_range);
  if (params.start_date) qs.set("start_date", params.start_date);
  if (params.end_date) qs.set("end_date", params.end_date);
  if (params.department_id) qs.set("department_id", params.department_id);
  if (params.employee_id) qs.set("employee_id", params.employee_id);
  if (params.classification) qs.set("classification", params.classification);
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.sort_order) qs.set("sort_order", params.sort_order);
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));
  const raw = qs.toString();
  return raw ? `?${raw}` : "";
}

async function downloadCsv(path: string, filename: string, token: string): Promise<void> {
  const url = buildApiUrl(path);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new EmployeeApiError(`CSV export failed (HTTP ${res.status})`, res.status, "EXPORT_FAILED");
  }
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objUrl);
}

export const usageApi = {
  // Applications
  getAppSummary: (token: string, params: UsageFilterParams) =>
    apiReq<ApplicationSummaryResponse>(`/applications/summary${buildUsageQs(params)}`, token),

  listApps: (token: string, params: UsageFilterParams) =>
    apiReq<ApplicationListResponse>(`/applications${buildUsageQs(params)}`, token),

  getAppDetail: (token: string, applicationId: string, params: UsageFilterParams) =>
    apiReq<ApplicationDetailResponse>(
      `/applications/${applicationId}${buildUsageQs(params)}`,
      token
    ),

  exportAppsCsv: (token: string, params: UsageFilterParams) =>
    downloadCsv(`/applications/export${buildUsageQs(params)}`, "application_usage.csv", token),

  listAppClassifications: (token: string, search = "") =>
    apiReq<ApplicationClassificationRead[]>(
      `/applications/classifications${search.trim() ? `?search=${encodeURIComponent(search.trim())}` : ""}`,
      token
    ),

  createAppClassification: (
    token: string,
    payload: {
      application_name: string;
      executable_name: string;
      department_id?: string | null;
      category_label: string;
      productivity: UsageClassification;
      description?: string | null;
      reason?: string | null;
    }
  ) =>
    apiReq<ApplicationClassificationRead>("/applications/classifications", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateAppClassification: (
    token: string,
    id: string,
    payload: {
      application_name?: string;
      category_label?: string;
      productivity?: UsageClassification;
      description?: string | null;
      reason?: string | null;
      is_active?: boolean;
    }
  ) =>
    apiReq<ApplicationClassificationRead>(`/applications/classifications/${id}`, token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  getAppClassificationHistory: (token: string) =>
    apiReq<ClassificationHistoryRead[]>("/applications/classifications/history", token),

  getEmployeeAppUsage: (token: string, employeeId: string, params: UsageFilterParams) =>
    apiReq<EmployeeApplicationUsageResponse>(
      `/applications/employee/${employeeId}${buildUsageQs(params)}`,
      token
    ),

  getDepartmentAnalytics: (token: string, params: UsageFilterParams) =>
    apiReq<DepartmentUsageAnalyticsResponse>(
      `/applications/departments/analytics${buildUsageQs(params)}`,
      token
    ),

  // Websites
  getWebsiteSummary: (token: string, params: UsageFilterParams) =>
    apiReq<WebsiteSummaryResponse>(`/websites/summary${buildUsageQs(params)}`, token),

  listWebsites: (token: string, params: UsageFilterParams) =>
    apiReq<WebsiteListResponse>(`/websites${buildUsageQs(params)}`, token),

  exportWebsitesCsv: (token: string, params: UsageFilterParams) =>
    downloadCsv(`/websites/export${buildUsageQs(params)}`, "website_usage.csv", token),

  listWebsiteClassifications: (token: string, search = "") =>
    apiReq<WebsiteClassificationRead[]>(
      `/websites/classifications${search.trim() ? `?search=${encodeURIComponent(search.trim())}` : ""}`,
      token
    ),

  createWebsiteClassification: (
    token: string,
    payload: {
      domain: string;
      department_id?: string | null;
      category_label: string;
      productivity: UsageClassification;
      description?: string | null;
      reason?: string | null;
    }
  ) =>
    apiReq<WebsiteClassificationRead>("/websites/classifications", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateWebsiteClassification: (
    token: string,
    id: string,
    payload: {
      category_label?: string;
      productivity?: UsageClassification;
      description?: string | null;
      reason?: string | null;
      is_active?: boolean;
    }
  ) =>
    apiReq<WebsiteClassificationRead>(`/websites/classifications/${id}`, token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  getWebsiteClassificationHistory: (token: string) =>
    apiReq<ClassificationHistoryRead[]>("/websites/classifications/history", token),

  getEmployeeWebsiteUsage: (token: string, employeeId: string, params: UsageFilterParams) =>
    apiReq<EmployeeWebsiteUsageResponse>(
      `/websites/employee/${employeeId}${buildUsageQs(params)}`,
      token
    ),
};
