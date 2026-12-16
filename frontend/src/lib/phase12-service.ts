import { EmployeeApiError } from "@/lib/employee-service";
import { buildApiUrl, clientEnv } from "@/lib/env";
import type { BackendErrorPayload } from "@/types/api";
import type {
  AlertInstanceRead,
  AlertPaginatedResponse,
  AlertRuleRead,
  NotificationDashboardAnalytics,
  NotificationDeliveryRead,
  NotificationPaginatedResponse,
  NotificationPreferenceRead,
  NotificationRead12,
  NotificationTemplateRead,
  UnreadCountResponse,
} from "@/types/phase12";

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
      "Unable to reach FastAPI Notification & Alert service.",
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

export function buildNotificationsWsUrl(token: string): string {
  const wsOrigin = clientEnv.apiUrl.replace(/^http/i, "ws");
  return `${wsOrigin}/ws/notifications?token=${encodeURIComponent(token)}`;
}

export const phase12Service = {
  // Notifications
  listNotifications: (
    token: string,
    params: {
      scope_mode?: "personal" | "scoped";
      date_range?: string;
      start_date?: string;
      end_date?: string;
      category?: string;
      priority?: string;
      department_id?: string;
      employee_id?: string;
      is_read?: boolean | "";
      search?: string;
      page?: number;
      page_size?: number;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.scope_mode) qs.set("scope_mode", params.scope_mode);
    if (params.date_range) qs.set("date_range", params.date_range);
    if (params.start_date) qs.set("start_date", params.start_date);
    if (params.end_date) qs.set("end_date", params.end_date);
    if (params.category) qs.set("category", params.category);
    if (params.priority) qs.set("priority", params.priority);
    if (params.department_id) qs.set("department_id", params.department_id);
    if (params.employee_id) qs.set("employee_id", params.employee_id);
    if (params.is_read !== "" && params.is_read !== undefined)
      qs.set("is_read", String(params.is_read));
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.page) qs.set("page", String(params.page));
    if (params.page_size) qs.set("page_size", String(params.page_size));
    const str = qs.toString();
    return apiReq<NotificationPaginatedResponse>(
      `/notifications${str ? `?${str}` : ""}`,
      token
    );
  },

  getUnreadCount: (token: string) =>
    apiReq<UnreadCountResponse>("/notifications/unread-count", token),

  getAnalytics: (
    token: string,
    params: {
      date_range?: string;
      start_date?: string;
      end_date?: string;
      department_id?: string;
      employee_id?: string;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.date_range) qs.set("date_range", params.date_range);
    if (params.start_date) qs.set("start_date", params.start_date);
    if (params.end_date) qs.set("end_date", params.end_date);
    if (params.department_id) qs.set("department_id", params.department_id);
    if (params.employee_id) qs.set("employee_id", params.employee_id);
    const str = qs.toString();
    return apiReq<NotificationDashboardAnalytics>(
      `/notifications/analytics${str ? `?${str}` : ""}`,
      token
    );
  },

  listHistory: (
    token: string,
    params: {
      scope_mode?: "personal" | "scoped";
      date_range?: string;
      start_date?: string;
      end_date?: string;
      category?: string;
      priority?: string;
      is_read?: boolean | "";
      search?: string;
      page?: number;
      page_size?: number;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.scope_mode) qs.set("scope_mode", params.scope_mode);
    if (params.date_range) qs.set("date_range", params.date_range);
    if (params.start_date) qs.set("start_date", params.start_date);
    if (params.end_date) qs.set("end_date", params.end_date);
    if (params.category) qs.set("category", params.category);
    if (params.priority) qs.set("priority", params.priority);
    if (params.is_read !== "" && params.is_read !== undefined)
      qs.set("is_read", String(params.is_read));
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.page) qs.set("page", String(params.page));
    if (params.page_size) qs.set("page_size", String(params.page_size));
    const str = qs.toString();
    return apiReq<NotificationPaginatedResponse>(
      `/notifications/history${str ? `?${str}` : ""}`,
      token
    );
  },

  exportHistoryCsv: async (token: string, search = ""): Promise<string> => {
    const qs = new URLSearchParams({ export_csv: "true" });
    if (search.trim()) qs.set("search", search.trim());
    const res = await fetch(buildApiUrl(`/notifications/history?${qs.toString()}`), {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) throw new EmployeeApiError(`CSV export failed (${res.status})`, res.status);
    return res.text();
  },

  markRead: (token: string, notificationId: string) =>
    apiReq<NotificationRead12>(`/notifications/${notificationId}/read`, token, {
      method: "PUT",
    }),

  markAllRead: (token: string) =>
    apiReq<{ marked_read: number }>("/notifications/read-all", token, {
      method: "PUT",
    }),

  deleteNotification: (token: string, notificationId: string) =>
    apiReq<{ message: string }>(`/notifications/${notificationId}`, token, {
      method: "DELETE",
    }),

  // Preferences
  getPreferences: (token: string) =>
    apiReq<NotificationPreferenceRead>("/notifications/preferences", token),

  updatePreferences: (token: string, payload: Record<string, unknown>) =>
    apiReq<NotificationPreferenceRead>("/notifications/preferences", token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  // Templates & Email Delivery
  listTemplates: (token: string) =>
    apiReq<NotificationTemplateRead[]>("/notifications/templates", token),

  updateTemplate: (token: string, templateId: string, payload: Record<string, unknown>) =>
    apiReq<NotificationTemplateRead>(`/notifications/templates/${templateId}`, token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  listDeliveryHistory: (token: string, channel = "") =>
    apiReq<NotificationDeliveryRead[]>(
      `/notifications/delivery-history${channel ? `?channel=${encodeURIComponent(channel)}` : ""}`,
      token
    ),

  retryDelivery: (token: string, deliveryId: string) =>
    apiReq<NotificationDeliveryRead>(`/notifications/delivery/${deliveryId}/retry`, token, {
      method: "POST",
    }),

  sendTestEmail: (token: string, recipient_email: string, template_code?: string) =>
    apiReq<{ smtp_configured: boolean; delivery: NotificationDeliveryRead }>(
      "/notifications/test-email",
      token,
      {
        method: "POST",
        body: JSON.stringify({ recipient_email, template_code: template_code || null }),
      }
    ),

  // Alerts
  listAlerts: (
    token: string,
    params: {
      date_range?: string;
      start_date?: string;
      end_date?: string;
      category?: string;
      severity?: string;
      status?: string;
      resolved?: boolean | "";
      department_id?: string;
      employee_id?: string;
      search?: string;
      page?: number;
      page_size?: number;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.date_range) qs.set("date_range", params.date_range);
    if (params.start_date) qs.set("start_date", params.start_date);
    if (params.end_date) qs.set("end_date", params.end_date);
    if (params.category) qs.set("category", params.category);
    if (params.severity) qs.set("severity", params.severity);
    if (params.status) qs.set("status", params.status);
    if (params.resolved !== "" && params.resolved !== undefined)
      qs.set("resolved", String(params.resolved));
    if (params.department_id) qs.set("department_id", params.department_id);
    if (params.employee_id) qs.set("employee_id", params.employee_id);
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.page) qs.set("page", String(params.page));
    if (params.page_size) qs.set("page_size", String(params.page_size));
    const str = qs.toString();
    return apiReq<AlertPaginatedResponse>(`/alerts${str ? `?${str}` : ""}`, token);
  },

  listMyAlerts: (token: string, page = 1, page_size = 20) =>
    apiReq<AlertPaginatedResponse>(`/alerts/my?page=${page}&page_size=${page_size}`, token),

  listAlertHistory: (token: string, page = 1, page_size = 25) =>
    apiReq<AlertPaginatedResponse>(`/alerts/history?page=${page}&page_size=${page_size}`, token),

  scanOperationalAlerts: (token: string) =>
    apiReq<{ created_alerts: number }>("/alerts/scan", token, { method: "POST" }),

  listAssignableUsers: (token: string) =>
    apiReq<Array<{ id: string; full_name: string; email: string; role: string }>>(
      "/alerts/assignable-users",
      token
    ),

  getAlert: (token: string, alertId: string) =>
    apiReq<AlertInstanceRead>(`/alerts/${alertId}`, token),

  acknowledgeAlert: (token: string, alertId: string, notes?: string) =>
    apiReq<AlertInstanceRead>(`/alerts/${alertId}/acknowledge`, token, {
      method: "PUT",
      body: JSON.stringify({ notes: notes || null }),
    }),

  resolveAlert: (token: string, alertId: string, notes?: string) =>
    apiReq<AlertInstanceRead>(`/alerts/${alertId}/resolve`, token, {
      method: "PUT",
      body: JSON.stringify({ notes: notes || null }),
    }),

  dismissAlert: (token: string, alertId: string, reason: string) =>
    apiReq<AlertInstanceRead>(`/alerts/${alertId}/dismiss`, token, {
      method: "PUT",
      body: JSON.stringify({ reason }),
    }),

  assignAlert: (token: string, alertId: string, assigned_to_user_id: string, notes?: string) =>
    apiReq<AlertInstanceRead>(`/alerts/${alertId}/assign`, token, {
      method: "PUT",
      body: JSON.stringify({ assigned_to_user_id, notes: notes || null }),
    }),

  addAlertComment: (token: string, alertId: string, comment: string) =>
    apiReq<AlertInstanceRead>(`/alerts/${alertId}/comments`, token, {
      method: "POST",
      body: JSON.stringify({ comment }),
    }),

  // Alert Rules
  listAlertRules: (token: string) => apiReq<AlertRuleRead[]>("/alert-rules", token),

  createAlertRule: (token: string, payload: Record<string, unknown>) =>
    apiReq<AlertRuleRead>("/alert-rules", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateAlertRule: (token: string, ruleId: string, payload: Record<string, unknown>) =>
    apiReq<AlertRuleRead>(`/alert-rules/${ruleId}`, token, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  deleteAlertRule: (token: string, ruleId: string) =>
    apiReq<{ message: string }>(`/alert-rules/${ruleId}`, token, {
      method: "DELETE",
    }),
};
