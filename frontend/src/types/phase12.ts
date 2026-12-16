export type NotificationPriority12 = "info" | "warning" | "critical";
export type AlertSeverity12 = "info" | "warning" | "critical";
export type AlertStatus12 = "new" | "acknowledged" | "in_progress" | "resolved" | "dismissed";

export interface NotificationRead12 {
  id: string;
  recipient_user_id: string;
  recipient_email: string | null;
  recipient_name: string | null;
  employee_id: string | null;
  employee_name: string | null;
  employee_code: string | null;
  department_id: string | null;
  department_name: string | null;
  task_id: string | null;
  category: string;
  priority: NotificationPriority12;
  title: string;
  message: string;
  related_entity_type: string | null;
  related_entity_id: string | null;
  action_url: string | null;
  is_mandatory: boolean;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
  delivery_channel: string;
  delivery_status: string;
}

export interface NotificationPaginatedResponse {
  items: NotificationRead12[];
  unread_count: number;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface UnreadCountResponse {
  unread_count: number;
  critical_unread_count: number;
}

export interface NotificationPreferenceRead {
  id: string;
  user_id: string;
  in_app_enabled: boolean;
  email_enabled: boolean;
  frequency: "instant" | "hourly_digest" | "daily_digest";
  quiet_hours_enabled: boolean;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  muted_categories: string[];
  mandatory_categories: string[];
  critical_alerts_override: boolean;
  task_event_config: Record<string, boolean>;
}

export interface AlertRuleRead {
  id: string;
  name: string;
  code: string;
  event_category: string;
  trigger_condition: string;
  threshold_value: number;
  threshold_unit: string;
  severity: AlertSeverity12;
  department_id: string | null;
  department_name: string | null;
  employee_ids: string[];
  recipient_roles: string[];
  recipient_user_ids: string[];
  cooldown_minutes: number;
  is_enabled: boolean;
  is_system_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface AlertCommentRead {
  id: string;
  alert_id: string;
  author_user_id: string | null;
  author_name: string;
  action_type: string;
  comment: string;
  occurred_at: string;
}

export interface AlertAssignmentRead {
  id: string;
  alert_id: string;
  assigned_to_user_id: string;
  assigned_to_name: string;
  assigned_by_user_id: string | null;
  assigned_by_name: string | null;
  notes: string | null;
  assigned_at: string;
}

export interface AlertInstanceRead {
  id: string;
  alert_code: string;
  rule_id: string | null;
  rule_name: string | null;
  employee_id: string | null;
  employee_name: string | null;
  employee_code: string | null;
  department_id: string | null;
  department_name: string | null;
  device_id: string | null;
  device_name: string | null;
  work_session_id: string | null;
  category: string;
  title: string;
  description: string;
  severity: AlertSeverity12;
  status: AlertStatus12;
  triggered_at: string;
  assigned_to_user_id: string | null;
  assigned_to_name: string | null;
  acknowledged_at: string | null;
  resolved_at: string | null;
  dismissed_at: string | null;
  dismiss_reason: string | null;
  resolution_notes: string | null;
  related_entity_type: string | null;
  related_entity_id: string | null;
  metadata_json: Record<string, unknown> | null;
  comments: AlertCommentRead[];
  assignments: AlertAssignmentRead[];
}

export interface AlertPaginatedResponse {
  items: AlertInstanceRead[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface NotificationTemplateRead {
  id: string;
  code: string;
  name: string;
  category: string;
  subject_template: string;
  html_body_template: string;
  text_body_template: string;
  default_priority: NotificationPriority12;
  is_active: boolean;
  is_mandatory: boolean;
  updated_at: string;
}

export interface NotificationDeliveryRead {
  id: string;
  notification_id: string | null;
  alert_id: string | null;
  recipient_user_id: string | null;
  recipient_email: string | null;
  channel: "in_app" | "websocket" | "email";
  status: "pending" | "sent" | "delivered" | "failed" | "retrying" | "skipped_unconfigured";
  attempt_count: number;
  max_attempts: number;
  subject: string | null;
  last_error: string | null;
  provider_response: string | null;
  sent_at: string | null;
  next_retry_at: string | null;
  created_at: string;
}

export interface NotificationDashboardAnalytics {
  total_notifications: number;
  unread_notifications: number;
  critical_alerts: number;
  pending_alerts: number;
  resolved_alerts: number;
  notifications_delivered_today: number;
  daily_trends: Array<{ date: string; label: string; notifications: number; alerts: number }>;
  category_distribution: Array<{ category: string; count: number }>;
  priority_distribution: Array<{ priority: string; count: number }>;
  department_distribution: Array<{ department: string; count: number }>;
  frequent_alert_types: Array<{ category: string; count: number }>;
}
