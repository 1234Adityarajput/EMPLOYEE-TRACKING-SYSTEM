import { buildApiUrl } from "@/lib/env";
import type { BackendErrorPayload } from "@/types/api";
import type {
  DepartmentListResponse,
  DepartmentPayload,
  DepartmentRead,
  EmployeeCreatePayload,
  EmployeeDetailRead,
  EmployeeDeviceAssignPayload,
  EmployeeDeviceRead,
  EmployeeListResponse,
  EmployeeQueryParams,
  EmployeeUpdatePayload,
} from "@/types/employee-management";

export class EmployeeApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 0, code = "API_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function apiRequest<T>(
  path: string,
  token: string,
  options: RequestInit = {},
  timeoutMs = 20000
): Promise<T> {
  const url = buildApiUrl(path);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(url, {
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
        ? "Request timed out while waiting for directory response."
        : "Unable to reach the employee directory service.",
      0,
      isAbort ? "REQUEST_TIMEOUT" : "NETWORK_UNREACHABLE"
    );
  } finally {
    clearTimeout(timer);
  }

  let parsed: unknown = null;
  try {
    parsed = await response.json();
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const errPayload = parsed as BackendErrorPayload | null;
    throw new EmployeeApiError(
      errPayload?.error?.message ?? `Request failed with HTTP ${response.status}`,
      response.status,
      errPayload?.error?.code ?? `HTTP_${response.status}`
    );
  }

  return parsed as T;
}

function buildQueryString(params: EmployeeQueryParams): string {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.department_id) qs.set("department_id", params.department_id);
  if (params.employment_type) qs.set("employment_type", params.employment_type);
  if (params.employment_status)
    qs.set("employment_status", params.employment_status);
  if (
    params.is_account_active !== undefined &&
    params.is_account_active !== null
  ) {
    qs.set("is_account_active", String(params.is_account_active));
  }
  if (params.sort_by) qs.set("sort_by", params.sort_by);
  if (params.sort_order) qs.set("sort_order", params.sort_order);
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : "";
}

export const employeeApi = {
  listEmployees: (token: string, params: EmployeeQueryParams) =>
    apiRequest<EmployeeListResponse>(
      `/employees${buildQueryString(params)}`,
      token
    ),

  getEmployee: (token: string, id: string) =>
    apiRequest<EmployeeDetailRead>(`/employees/${id}`, token),

  createEmployee: (token: string, payload: EmployeeCreatePayload) =>
    apiRequest<EmployeeDetailRead>("/employees", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateEmployee: (
    token: string,
    id: string,
    payload: EmployeeUpdatePayload
  ) =>
    apiRequest<EmployeeDetailRead>(`/employees/${id}`, token, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deactivateEmployee: (token: string, id: string) =>
    apiRequest<EmployeeDetailRead>(`/employees/${id}/deactivate`, token, {
      method: "POST",
    }),

  reactivateEmployee: (token: string, id: string) =>
    apiRequest<EmployeeDetailRead>(`/employees/${id}/reactivate`, token, {
      method: "POST",
    }),

  exportEmployeesCsv: async (
    token: string,
    params: EmployeeQueryParams
  ): Promise<string> => {
    const url = buildApiUrl(`/employees/export${buildQueryString(params)}`);
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!response.ok) {
      throw new EmployeeApiError(
        `Export failed with HTTP ${response.status}`,
        response.status
      );
    }
    return response.text();
  },

  assignDevice: (
    token: string,
    employeeId: string,
    payload: EmployeeDeviceAssignPayload
  ) =>
    apiRequest<EmployeeDeviceRead>(`/employees/${employeeId}/devices`, token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  revokeDevice: (token: string, employeeId: string, deviceId: string) =>
    apiRequest<EmployeeDeviceRead>(
      `/employees/${employeeId}/devices/${deviceId}/revoke`,
      token,
      { method: "POST" }
    ),

  listDepartments: (
    token: string,
    params: { search?: string; status?: string; page?: number; page_size?: number } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.status) qs.set("status", params.status);
    if (params.page) qs.set("page", String(params.page));
    if (params.page_size) qs.set("page_size", String(params.page_size));
    const q = qs.toString();
    return apiRequest<DepartmentListResponse>(
      `/departments${q ? `?${q}` : ""}`,
      token
    );
  },

  createDepartment: (token: string, payload: DepartmentPayload) =>
    apiRequest<DepartmentRead>("/departments", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateDepartment: (
    token: string,
    id: string,
    payload: Partial<DepartmentPayload>
  ) =>
    apiRequest<DepartmentRead>(`/departments/${id}`, token, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteDepartment: (
    token: string,
    id: string,
    reassignToDepartmentId?: string
  ) => {
    const qs = reassignToDepartmentId
      ? `?reassign_to_department_id=${encodeURIComponent(reassignToDepartmentId)}`
      : "";
    return apiRequest<{ message: string }>(
      `/departments/${id}${qs}`,
      token,
      { method: "DELETE" }
    );
  },
};
