import { EmployeeApiError } from "@/lib/employee-service";
import { buildApiUrl } from "@/lib/env";
import type { BackendErrorPayload } from "@/types/api";
import type {
  AdminDeviceRead,
  AdminUserCreate,
  AdminUserRead,
  AdminUserUpdate,
  AgentReleaseCreate,
  AgentReleaseRead,
  AgentReleaseUpdate,
  AgentUpdateStatusRead,
  AgentVersionsOverviewResponse,
  BackupRecordRead,
  DataRetentionPolicyRead,
  DataRetentionUpdateItem,
  DeviceRegisterRequest13,
  DeviceRegisterResponse13,
  DeviceRegistrationRequestRead,
  DeviceSecurityHistoryResponse,
  LoginHistoryRead,
  MonitoringPolicyResponse,
  MonitoringPolicyUpdate,
  MonitoringPolicyVersionRead,
  OrganizationSettingRead,
  OrganizationSettingUpdate,
  PermissionMatrixResponse,
  RoleCreate,
  RoleRead,
  RoleUpdate,
  SecurityEventRead,
  StorageSummaryResponse,
  SystemAdminOverviewResponse,
  SystemAuditLogPaginatedResponse,
  SystemAuditLogRead,
  SystemHealthResponse,
  UserSessionRead,
} from "@/types/phase13";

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
        ...(options.body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
      cache: "no-store",
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    throw new EmployeeApiError(
      isAbort
        ? "Request timed out while waiting for server response."
        : "Unable to reach System Administration service.",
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
    const err = parsed as BackendErrorPayload | null;
    throw new EmployeeApiError(
      err?.error?.message ?? `Request failed with HTTP ${res.status}`,
      res.status,
      err?.error?.code ?? `HTTP_${res.status}`
    );
  }
  return parsed as T;
}

function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") {
      qs.set(k, String(v));
    }
  });
  const s = qs.toString();
  return s ? `?${s}` : "";
}

export const phase13Service = {
  // Overview
  getAdminOverview: (token: string) =>
    apiReq<SystemAdminOverviewResponse>("/admin/overview", token),

  // Devices & Credentials
  listDevices: (
    token: string,
    params?: { status?: string; department_id?: string; search?: string }
  ) =>
    apiReq<AdminDeviceRead[]>(
      `/devices${buildQuery(params || {})}`,
      token
    ),

  listDeviceRequests: (token: string, status?: string) =>
    apiReq<DeviceRegistrationRequestRead[]>(
      `/devices/requests${buildQuery({ status })}`,
      token
    ),

  registerDevice: (token: string, payload: DeviceRegisterRequest13) =>
    apiReq<DeviceRegisterResponse13>("/devices/register", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getDeviceDetail: (token: string, deviceId: string) =>
    apiReq<AdminDeviceRead>(`/devices/${deviceId}`, token),

  getDeviceHistory: (token: string, deviceId: string) =>
    apiReq<DeviceSecurityHistoryResponse>(`/devices/${deviceId}/history`, token),

  approveDevice: (token: string, deviceId: string, notes?: string) =>
    apiReq<DeviceRegisterResponse13>(`/devices/${deviceId}/approve`, token, {
      method: "PUT",
      body: JSON.stringify({ notes }),
    }),

  rejectDevice: (token: string, deviceId: string, notes?: string) =>
    apiReq<AdminDeviceRead>(`/devices/${deviceId}/reject`, token, {
      method: "PUT",
      body: JSON.stringify({ notes }),
    }),

  disableDevice: (token: string, deviceId: string, notes?: string) =>
    apiReq<AdminDeviceRead>(`/devices/${deviceId}/disable`, token, {
      method: "PUT",
      body: JSON.stringify({ notes }),
    }),

  activateDevice: (token: string, deviceId: string, notes?: string) =>
    apiReq<AdminDeviceRead>(`/devices/${deviceId}/activate`, token, {
      method: "PUT",
      body: JSON.stringify({ notes }),
    }),

  revokeDevice: (token: string, deviceId: string, notes?: string) =>
    apiReq<AdminDeviceRead>(`/devices/${deviceId}/revoke`, token, {
      method: "PUT",
      body: JSON.stringify({ notes }),
    }),

  // Windows Agent Version Management
  getAgentVersionsOverview: (token: string) =>
    apiReq<AgentVersionsOverviewResponse>("/agent/versions", token),

  listAgentReleases: (token: string) =>
    apiReq<AgentReleaseRead[]>("/agent/releases", token),

  createAgentRelease: (token: string, payload: AgentReleaseCreate) =>
    apiReq<AgentReleaseRead>("/agent/releases", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateAgentRelease: (token: string, releaseId: string, payload: AgentReleaseUpdate) =>
    apiReq<AgentReleaseRead>(`/agent/releases/${releaseId}`, token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  uploadAgentInstaller: (token: string, releaseId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return apiReq<AgentReleaseRead>(`/agent/releases/${releaseId}/installer`, token, {
      method: "POST",
      body: fd,
    });
  },

  downloadAgentInstaller: async (token: string, releaseId: string, fallbackName: string) => {
    const url = buildApiUrl(`/agent/releases/${releaseId}/download`);
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) {
      throw new EmployeeApiError(`Download failed (HTTP ${res.status})`, res.status, `HTTP_${res.status}`);
    }
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fallbackName;
    a.click();
    URL.revokeObjectURL(a.href);
  },

  listAgentUpdateStatus: (token: string) =>
    apiReq<AgentUpdateStatusRead[]>("/agent/update-status", token),

  // Organization & Monitoring Policies
  getOrganizationSettings: (token: string) =>
    apiReq<OrganizationSettingRead>("/settings/organization", token),

  updateOrganizationSettings: (token: string, payload: OrganizationSettingUpdate) =>
    apiReq<OrganizationSettingRead>("/settings/organization", token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  getMonitoringPolicies: (token: string) =>
    apiReq<MonitoringPolicyResponse>("/settings/monitoring", token),

  saveMonitoringPolicyDraft: (token: string, payload: MonitoringPolicyUpdate) =>
    apiReq<MonitoringPolicyResponse>("/settings/monitoring", token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  publishMonitoringPolicy: (token: string, payload: MonitoringPolicyUpdate) =>
    apiReq<MonitoringPolicyResponse>("/settings/monitoring/publish", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getMonitoringPolicyHistory: (token: string) =>
    apiReq<MonitoringPolicyVersionRead[]>("/settings/monitoring/history", token),

  // Users, Roles, Permissions
  listAdminUsers: (token: string) =>
    apiReq<AdminUserRead[]>("/admin/users", token),

  createAdminUser: (token: string, payload: AdminUserCreate) =>
    apiReq<AdminUserRead>("/admin/users", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateAdminUser: (token: string, userId: string, payload: AdminUserUpdate) =>
    apiReq<AdminUserRead>(`/admin/users/${userId}`, token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  resetUserPassword: (token: string, userId: string, newPassword: string) =>
    apiReq<{ message: string }>(`/admin/users/${userId}/reset-password`, token, {
      method: "POST",
      body: JSON.stringify({ new_password: newPassword }),
    }),

  getPermissionMatrix: (token: string) =>
    apiReq<PermissionMatrixResponse>("/admin/permissions", token),

  listRoles: (token: string) =>
    apiReq<RoleRead[]>("/admin/roles", token),

  createRole: (token: string, payload: RoleCreate) =>
    apiReq<RoleRead>("/admin/roles", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateRole: (token: string, roleId: string, payload: RoleUpdate) =>
    apiReq<RoleRead>(`/admin/roles/${roleId}`, token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  // Security, Sessions, Login History & Own Password
  listSessions: (token: string, activeOnly = true) =>
    apiReq<UserSessionRead[]>(`/admin/sessions${buildQuery({ active_only: activeOnly })}`, token),

  revokeSession: (token: string, sessionId: string) =>
    apiReq<{ message: string }>(`/admin/sessions/${sessionId}`, token, {
      method: "DELETE",
    }),

  logoutAllSessions: (token: string, userId?: string) =>
    apiReq<{ message: string }>(
      `/admin/sessions/logout-all${buildQuery({ user_id: userId })}`,
      token,
      { method: "POST" }
    ),

  listLoginHistory: (token: string, params?: { success?: boolean; limit?: number }) =>
    apiReq<LoginHistoryRead[]>(
      `/admin/login-history${buildQuery(params || {})}`,
      token
    ),

  changeOwnPassword: (token: string, current_password: string, new_password: string) =>
    apiReq<{ message: string }>("/auth/change-password", token, {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    }),

  // Audit Logs
  listAuditLogs: (
    token: string,
    params?: {
      module?: string;
      action?: string;
      actor_user_id?: string;
      result?: string;
      start_date?: string;
      end_date?: string;
      search?: string;
      page?: number;
      page_size?: number;
    }
  ) =>
    apiReq<SystemAuditLogPaginatedResponse>(
      `/audit-logs${buildQuery(params || {})}`,
      token
    ),

  getAuditLogDetail: (token: string, logId: string) =>
    apiReq<SystemAuditLogRead>(`/audit-logs/${logId}`, token),

  exportAuditLogsCsv: async (
    token: string,
    params?: {
      module?: string;
      action?: string;
      result?: string;
      start_date?: string;
      end_date?: string;
      search?: string;
    }
  ) => {
    const url = buildApiUrl(
      `/audit-logs${buildQuery({ ...(params || {}), export_csv: true })}`
    );
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) {
      throw new EmployeeApiError(`CSV export failed (HTTP ${res.status})`, res.status, `HTTP_${res.status}`);
    }
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "workforce360-audit-logs.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  },

  // Data Retention, Storage, Health & Backups
  getDataRetentionPolicies: (token: string) =>
    apiReq<DataRetentionPolicyRead[]>("/admin/data-retention", token),

  updateDataRetentionPolicies: (token: string, policies: DataRetentionUpdateItem[]) =>
    apiReq<DataRetentionPolicyRead[]>("/admin/data-retention", token, {
      method: "PUT",
      body: JSON.stringify({ policies }),
    }),

  runDataRetentionCleanup: (token: string) =>
    apiReq<Record<string, number>>("/admin/data-retention/run-cleanup", token, {
      method: "POST",
    }),

  getStorageSummary: (token: string) =>
    apiReq<StorageSummaryResponse>("/admin/storage", token),

  getSystemHealth: (token: string) =>
    apiReq<SystemHealthResponse>("/admin/system-health", token),

  listSystemLogs: (token: string, limit = 100) =>
    apiReq<SecurityEventRead[]>(`/admin/system-logs${buildQuery({ limit })}`, token),

  listBackups: (token: string) =>
    apiReq<BackupRecordRead[]>("/admin/backups", token),

  createBackup: (token: string, notes?: string) =>
    apiReq<BackupRecordRead>("/admin/backups", token, {
      method: "POST",
      body: JSON.stringify({ notes }),
    }),

  restoreBackup: (token: string, backupId: string) =>
    apiReq<BackupRecordRead>(`/admin/backups/${backupId}/restore`, token, {
      method: "POST",
      body: JSON.stringify({ confirm_restore: true }),
    }),
};
