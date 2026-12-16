import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.models.phase12_notifications_alerts import (
    AlertEventCategory,
    AlertSeverity,
    AlertStatus,
    ChannelDeliveryStatus,
    DeliveryChannel,
    NotificationFrequency,
)
from app.models.task_management import NotificationCategory, NotificationPriority


class NotificationRead12(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    recipient_user_id: uuid.UUID
    recipient_email: str | None = None
    recipient_name: str | None = None
    employee_id: uuid.UUID | None = None
    employee_name: str | None = None
    employee_code: str | None = None
    department_id: uuid.UUID | None = None
    department_name: str | None = None
    task_id: uuid.UUID | None = None
    category: NotificationCategory
    priority: NotificationPriority = NotificationPriority.INFO
    title: str
    message: str
    related_entity_type: str | None = None
    related_entity_id: str | None = None
    action_url: str | None = None
    is_mandatory: bool = False
    is_read: bool
    read_at: datetime | None = None
    created_at: datetime
    delivery_channel: str = "in_app"
    delivery_status: str = "delivered"


class NotificationPaginatedResponse(BaseModel):
    items: list[NotificationRead12]
    unread_count: int
    total: int
    page: int
    page_size: int
    total_pages: int


class UnreadCountResponse(BaseModel):
    unread_count: int
    critical_unread_count: int


class NotificationPreferenceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    in_app_enabled: bool
    email_enabled: bool
    frequency: NotificationFrequency
    quiet_hours_enabled: bool
    quiet_hours_start: str | None = None
    quiet_hours_end: str | None = None
    muted_categories: list[str] = Field(default_factory=list)
    mandatory_categories: list[str] = Field(default_factory=list)
    critical_alerts_override: bool
    task_event_config: dict[str, bool] = Field(default_factory=dict)


class NotificationPreferenceUpdate(BaseModel):
    in_app_enabled: bool | None = None
    email_enabled: bool | None = None
    frequency: NotificationFrequency | None = None
    quiet_hours_enabled: bool | None = None
    quiet_hours_start: str | None = Field(default=None, max_length=8)
    quiet_hours_end: str | None = Field(default=None, max_length=8)
    muted_categories: list[str] | None = None
    critical_alerts_override: bool | None = None
    task_event_config: dict[str, bool] | None = None


class AlertRuleCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    code: str | None = Field(default=None, max_length=64)
    event_category: AlertEventCategory
    trigger_condition: str = Field(min_length=3, max_length=240)
    threshold_value: float = Field(ge=0)
    threshold_unit: str = Field(default="minutes", max_length=24)
    severity: AlertSeverity = AlertSeverity.WARNING
    department_id: uuid.UUID | None = None
    employee_ids: list[uuid.UUID] | None = None
    recipient_roles: list[str] = Field(default_factory=lambda: ["admin", "manager"])
    recipient_user_ids: list[uuid.UUID] | None = None
    cooldown_minutes: int = Field(default=60, ge=1, le=10080)
    is_enabled: bool = True


class AlertRuleUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    trigger_condition: str | None = Field(default=None, min_length=3, max_length=240)
    threshold_value: float | None = Field(default=None, ge=0)
    threshold_unit: str | None = Field(default=None, max_length=24)
    severity: AlertSeverity | None = None
    department_id: uuid.UUID | None = None
    employee_ids: list[uuid.UUID] | None = None
    recipient_roles: list[str] | None = None
    recipient_user_ids: list[uuid.UUID] | None = None
    cooldown_minutes: int | None = Field(default=None, ge=1, le=10080)
    is_enabled: bool | None = None


class AlertRuleRead(BaseModel):
    id: uuid.UUID
    name: str
    code: str
    event_category: AlertEventCategory
    trigger_condition: str
    threshold_value: float
    threshold_unit: str
    severity: AlertSeverity
    department_id: uuid.UUID | None = None
    department_name: str | None = None
    employee_ids: list[str] = Field(default_factory=list)
    recipient_roles: list[str] = Field(default_factory=list)
    recipient_user_ids: list[str] = Field(default_factory=list)
    cooldown_minutes: int
    is_enabled: bool
    is_system_default: bool
    created_at: datetime
    updated_at: datetime


class AlertCommentRead(BaseModel):
    id: uuid.UUID
    alert_id: uuid.UUID
    author_user_id: uuid.UUID | None = None
    author_name: str
    action_type: str
    comment: str
    occurred_at: datetime


class AlertAssignmentRead(BaseModel):
    id: uuid.UUID
    alert_id: uuid.UUID
    assigned_to_user_id: uuid.UUID
    assigned_to_name: str
    assigned_by_user_id: uuid.UUID | None = None
    assigned_by_name: str | None = None
    notes: str | None = None
    assigned_at: datetime


class AlertInstanceRead(BaseModel):
    id: uuid.UUID
    alert_code: str
    rule_id: uuid.UUID | None = None
    rule_name: str | None = None
    employee_id: uuid.UUID | None = None
    employee_name: str | None = None
    employee_code: str | None = None
    department_id: uuid.UUID | None = None
    department_name: str | None = None
    device_id: uuid.UUID | None = None
    device_name: str | None = None
    work_session_id: uuid.UUID | None = None
    category: AlertEventCategory
    title: str
    description: str
    severity: AlertSeverity
    status: AlertStatus
    triggered_at: datetime
    assigned_to_user_id: uuid.UUID | None = None
    assigned_to_name: str | None = None
    acknowledged_at: datetime | None = None
    resolved_at: datetime | None = None
    dismissed_at: datetime | None = None
    dismiss_reason: str | None = None
    resolution_notes: str | None = None
    related_entity_type: str | None = None
    related_entity_id: str | None = None
    metadata_json: dict[str, Any] | None = None
    comments: list[AlertCommentRead] = Field(default_factory=list)
    assignments: list[AlertAssignmentRead] = Field(default_factory=list)


class AlertPaginatedResponse(BaseModel):
    items: list[AlertInstanceRead]
    total: int
    page: int
    page_size: int
    total_pages: int


class AlertActionRequest(BaseModel):
    notes: str | None = Field(default=None, max_length=1000)


class AlertDismissRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)


class AlertAssignRequest(BaseModel):
    assigned_to_user_id: uuid.UUID
    notes: str | None = Field(default=None, max_length=1000)


class AlertCommentCreate(BaseModel):
    comment: str = Field(min_length=2, max_length=1500)


class NotificationTemplateRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    name: str
    category: str
    subject_template: str
    html_body_template: str
    text_body_template: str
    default_priority: NotificationPriority
    is_active: bool
    is_mandatory: bool
    updated_at: datetime


class NotificationTemplateUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    subject_template: str | None = Field(default=None, min_length=2, max_length=240)
    html_body_template: str | None = Field(default=None, min_length=5)
    text_body_template: str | None = Field(default=None, min_length=5)
    default_priority: NotificationPriority | None = None
    is_active: bool | None = None


class NotificationDeliveryRead(BaseModel):
    id: uuid.UUID
    notification_id: uuid.UUID | None = None
    alert_id: uuid.UUID | None = None
    recipient_user_id: uuid.UUID | None = None
    recipient_email: str | None = None
    channel: DeliveryChannel
    status: ChannelDeliveryStatus
    attempt_count: int
    max_attempts: int
    subject: str | None = None
    last_error: str | None = None
    provider_response: str | None = None
    sent_at: datetime | None = None
    next_retry_at: datetime | None = None
    created_at: datetime


class TestEmailRequest(BaseModel):
    recipient_email: str = Field(min_length=5, max_length=200)
    template_code: str | None = None


class TestEmailResponse(BaseModel):
    smtp_configured: bool
    delivery: NotificationDeliveryRead


class NotificationDashboardAnalytics(BaseModel):
    total_notifications: int
    unread_notifications: int
    critical_alerts: int
    pending_alerts: int
    resolved_alerts: int
    notifications_delivered_today: int
    daily_trends: list[dict[str, Any]]
    category_distribution: list[dict[str, Any]]
    priority_distribution: list[dict[str, Any]]
    department_distribution: list[dict[str, Any]]
    frequent_alert_types: list[dict[str, Any]]
