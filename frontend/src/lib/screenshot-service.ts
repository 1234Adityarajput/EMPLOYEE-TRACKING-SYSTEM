import { buildApiUrl } from "@/lib/env";
import { EmployeeApiError } from "@/lib/employee-service";
import type { BackendErrorPayload } from "@/types/api";
import type {
  EmployeeScreenshotTimelineResponse,
  ScreenshotAuditLogRead,
  ScreenshotFilterParams,
  ScreenshotListResponse,
  ScreenshotPolicyRead,
  ScreenshotStorageAnalyticsResponse,
  ScreenshotSummaryResponse,
} from "@/types/screenshot-management";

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
      "Unable to reach FastAPI screenshot service.",
      0,
      "NETWORK_UNREACHABLE"
    );
  }

  if (res.status === 204) {
    return undefined as T;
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

function buildQs(params: ScreenshotFilterParams): string {
  const qs = new URLSearchParams();
  if (params.date_range) qs.set("date_range", params.date_range);
  if (params.start_date) qs.set("start_date", params.start_date);
  if (params.end_date) qs.set("end_date", params.end_date);
  if (params.department_id) qs.set("department_id", params.department_id);
  if (params.employee_id) qs.set("employee_id", params.employee_id);
  if (params.upload_status) qs.set("upload_status", params.upload_status);
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));
  const raw = qs.toString();
  return raw ? `?${raw}` : "";
}

export const screenshotApi = {
  getSummary: (token: string, params: ScreenshotFilterParams) =>
    apiReq<ScreenshotSummaryResponse>(`/screenshots/summary${buildQs(params)}`, token),

  listGallery: (token: string, params: ScreenshotFilterParams) =>
    apiReq<ScreenshotListResponse>(`/screenshots${buildQs(params)}`, token),

  getEmployeeTimeline: (
    token: string,
    employeeId: string,
    params: ScreenshotFilterParams
  ) =>
    apiReq<EmployeeScreenshotTimelineResponse>(
      `/screenshots/employee/${employeeId}${buildQs(params)}`,
      token
    ),

  getStorageAnalytics: (token: string, params: ScreenshotFilterParams) =>
    apiReq<ScreenshotStorageAnalyticsResponse>(
      `/screenshots/storage${buildQs(params)}`,
      token
    ),

  purgeExpired: (token: string) =>
    apiReq<{ purged_count: number; freed_bytes: number }>(
      "/screenshots/retention/purge",
      token,
      { method: "POST" }
    ),

  deleteScreenshot: (token: string, id: string) =>
    apiReq<void>(`/screenshots/${id}`, token, { method: "DELETE" }),

  getAuditLogs: (token: string) =>
    apiReq<ScreenshotAuditLogRead[]>("/screenshots/audit-logs", token),

  fetchViewObjectUrl: async (token: string, id: string): Promise<string> => {
    const res = await fetch(buildApiUrl(`/screenshots/${id}/view`), {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) {
      throw new EmployeeApiError(
        `Unable to load screenshot image (HTTP ${res.status})`,
        res.status,
        "VIEW_FORBIDDEN"
      );
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  downloadScreenshot: async (
    token: string,
    id: string,
    ext: string
  ): Promise<void> => {
    const res = await fetch(buildApiUrl(`/screenshots/${id}/download`), {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) {
      throw new EmployeeApiError(
        `Screenshot download rejected (HTTP ${res.status})`,
        res.status,
        "DOWNLOAD_FORBIDDEN"
      );
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `screenshot_${id}.${ext === "jpeg" ? "jpg" : ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  exportMetadataCsv: async (
    token: string,
    params: ScreenshotFilterParams
  ): Promise<void> => {
    const res = await fetch(buildApiUrl(`/screenshots/export${buildQs(params)}`), {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) {
      throw new EmployeeApiError(
        `Metadata CSV export failed (HTTP ${res.status})`,
        res.status,
        "EXPORT_FAILED"
      );
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "screenshots_metadata.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Policies
  listPolicies: (token: string) =>
    apiReq<ScreenshotPolicyRead[]>("/screenshot-policies", token),

  createPolicy: (
    token: string,
    payload: {
      name: string;
      is_enabled: boolean;
      is_default: boolean;
      capture_interval_seconds: number;
      image_format: "jpeg" | "png";
      image_quality: number;
      retention_days: number;
      allow_privacy_pause: boolean;
      department_id?: string | null;
      employee_id?: string | null;
      work_schedule_id?: string | null;
      viewer_roles: ("admin" | "manager")[];
      effective_start_date?: string | null;
      effective_end_date?: string | null;
    }
  ) =>
    apiReq<ScreenshotPolicyRead>("/screenshot-policies", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updatePolicy: (
    token: string,
    policyId: string,
    payload: Partial<{
      name: string;
      is_enabled: boolean;
      is_default: boolean;
      capture_interval_seconds: number;
      image_format: "jpeg" | "png";
      image_quality: number;
      retention_days: number;
      allow_privacy_pause: boolean;
      viewer_roles: ("admin" | "manager")[];
      effective_start_date: string | null;
      effective_end_date: string | null;
    }>
  ) =>
    apiReq<ScreenshotPolicyRead>(`/screenshot-policies/${policyId}`, token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  deletePolicy: (token: string, policyId: string) =>
    apiReq<void>(`/screenshot-policies/${policyId}`, token, {
      method: "DELETE",
    }),
};
