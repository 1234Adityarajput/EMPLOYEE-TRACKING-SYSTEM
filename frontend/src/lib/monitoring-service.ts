import { buildApiUrl, clientEnv } from "@/lib/env";
import { EmployeeApiError } from "@/lib/employee-service";
import type { BackendErrorPayload } from "@/types/api";
import type { DeviceConnectionStatus } from "@/types/employee-management";
import type {
  ActivityEventRead,
  LiveEmployeeBoardResponse,
  LiveEmployeeDetailResponse,
  LiveWorkStatus,
  MonitoringKpiOverview,
  MonitoringSortField,
  WorkSessionRead,
} from "@/types/live-monitoring";

async function apiReq<T>(
  path: string,
  token: string,
  options: RequestInit = {},
  timeoutMs = 20000
): Promise<T> {
  const url = buildApiUrl(path);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
      cache: "no-store",
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    throw new EmployeeApiError(
      isAbort
        ? "Request timed out while waiting for live monitoring response."
        : "Unable to reach live monitoring service.",
      0,
      isAbort ? "REQUEST_TIMEOUT" : "NETWORK_UNREACHABLE"
    );
  } finally {
    clearTimeout(timer);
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

export function buildMonitoringWsUrl(token: string): string {
  const wsBase = clientEnv.apiUrl.replace(/^http/i, "ws");
  return `${wsBase}/ws/monitoring?token=${encodeURIComponent(token)}`;
}

export interface MonitoringBoardQuery {
  search?: string;
  department_id?: string;
  status?: LiveWorkStatus | "";
  device_status?: DeviceConnectionStatus | "";
  sort_by?: MonitoringSortField;
  sort_order?: "asc" | "desc";
  page?: number;
  page_size?: number;
}

export const monitoringApi = {
  getOverview: (token: string) =>
    apiReq<MonitoringKpiOverview>("/monitoring/overview", token),

  sweepOffline: (token: string) =>
    apiReq<{ offlined_count: number }>("/monitoring/sweep-offline", token, {
      method: "POST",
    }),

  listEmployees: (token: string, params: MonitoringBoardQuery) => {
    const qs = new URLSearchParams();
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.department_id) qs.set("department_id", params.department_id);
    if (params.status) qs.set("status", params.status);
    if (params.device_status) qs.set("device_status", params.device_status);
    if (params.sort_by) qs.set("sort_by", params.sort_by);
    if (params.sort_order) qs.set("sort_order", params.sort_order);
    if (params.page) qs.set("page", String(params.page));
    if (params.page_size) qs.set("page_size", String(params.page_size));
    const q = qs.toString();
    return apiReq<LiveEmployeeBoardResponse>(
      `/monitoring/employees${q ? `?${q}` : ""}`,
      token
    );
  },

  getEmployeeDetail: (token: string, employeeId: string) =>
    apiReq<LiveEmployeeDetailResponse>(
      `/monitoring/employees/${employeeId}`,
      token
    ),

  getEmployeeTimeline: (token: string, employeeId: string) =>
    apiReq<ActivityEventRead[]>(
      `/monitoring/employees/${employeeId}/timeline`,
      token
    ),

  listActiveSessions: (token: string) =>
    apiReq<WorkSessionRead[]>("/monitoring/active-sessions", token),
};
