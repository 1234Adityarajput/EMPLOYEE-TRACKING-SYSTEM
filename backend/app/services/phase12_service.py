import html
import logging
import smtplib
import uuid
from datetime import UTC, date, datetime, timedelta
from email.message import EmailMessage
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.core.exceptions import AppException, AuthorizationError, NotFoundError
from app.models.agent_tracking import ScreenshotRecord, WorkBreak
from app.models.attendance import Attendance, AttendanceStatus
from app.models.department import Department
from app.models.employee import Employee
from app.models.employee_device import (
    EmployeeDevice,
    EmployeeDeviceConnectionStatus,
)
from app.models.monitoring import ActivityEvent, ActivityEventType, EmployeeLiveStatus, LiveWorkStatus
from app.models.phase12_notifications_alerts import (
    AlertAssignment,
    AlertComment,
    AlertEventCategory,
    AlertInstance,
    AlertRule,
    AlertSeverity,
    AlertStatus,
    ChannelDeliveryStatus,
    DeliveryChannel,
    NotificationDelivery,
    NotificationFrequency,
    NotificationPreference,
    NotificationRecipient,
    NotificationTemplate,
)
from app.models.screenshot_management import ScreenshotUploadStatus
from app.models.task_management import (
    AppNotification,
    NotificationCategory,
    NotificationPriority,
)
from app.models.user import User, UserRole
from app.models.work_session import SessionStatus, WorkSession
from app.schemas.phase12_notifications_alerts import (
    AlertInstanceRead,
    AlertRuleCreate,
    AlertRuleRead,
    AlertRuleUpdate,
    NotificationDashboardAnalytics,
    NotificationDeliveryRead,
    NotificationPreferenceRead,
    NotificationPreferenceUpdate,
    NotificationRead12,
    NotificationTemplateRead,
    NotificationTemplateUpdate,
)
from app.services.phase12_ws import ws_notification_manager
from app.services.productivity_engine import AccessScope

logger = logging.getLogger(__name__)

MANDATORY_NOTIFICATION_CATEGORIES = {
    NotificationCategory.SECURITY_ALERT.value,
    NotificationCategory.SYSTEM_HEALTH.value,
}

DEFAULT_TASK_EVENT_CONFIG: dict[str, bool] = {
    "task_assigned": True,
    "task_reassigned": True,
    "deadline_upcoming": True,
    "task_overdue": True,
    "task_completed": True,
    "task_submitted": True,
    "task_approved": True,
    "task_rejected": True,
    "task_priority_changed": True,
    "project_assigned": True,
    "project_status_changed": True,
}

DEFAULT_ALERT_RULES: list[dict[str, Any]] = [
    {
        "code": "RULE_LATE_LOGIN",
        "name": "Late Login Beyond Grace Period",
        "event_category": AlertEventCategory.LATE_LOGIN,
        "trigger_condition": "First qualifying login exceeds shift start + grace period",
        "threshold_value": 15.0,
        "threshold_unit": "minutes",
        "severity": AlertSeverity.WARNING,
        "recipient_roles_json": ["admin", "manager", "employee"],
        "cooldown_minutes": 180,
    },
    {
        "code": "RULE_MISSED_LOGOUT",
        "name": "Missed Work Session Logout",
        "event_category": AlertEventCategory.MISSED_LOGOUT,
        "trigger_condition": "Work session remains open beyond configured maximum shift window",
        "threshold_value": 720.0,
        "threshold_unit": "minutes",
        "severity": AlertSeverity.CRITICAL,
        "recipient_roles_json": ["admin", "manager", "employee"],
        "cooldown_minutes": 240,
    },
    {
        "code": "RULE_LONG_IDLE",
        "name": "Unusually Long Idle Period",
        "event_category": AlertEventCategory.LONG_IDLE,
        "trigger_condition": "Continuous eligible idle duration exceeds threshold (separate from breaks)",
        "threshold_value": 20.0,
        "threshold_unit": "minutes",
        "severity": AlertSeverity.WARNING,
        "recipient_roles_json": ["admin", "manager"],
        "cooldown_minutes": 60,
    },
    {
        "code": "RULE_MULTIPLE_IDLE",
        "name": "Multiple Long Idle Spikes",
        "event_category": AlertEventCategory.MULTIPLE_IDLE_PERIODS,
        "trigger_condition": "Repeated idle threshold breaches recorded in a single shift",
        "threshold_value": 3.0,
        "threshold_unit": "count",
        "severity": AlertSeverity.WARNING,
        "recipient_roles_json": ["admin", "manager"],
        "cooldown_minutes": 120,
    },
    {
        "code": "RULE_EXCESSIVE_BREAK",
        "name": "Excessive Declared Break Duration",
        "event_category": AlertEventCategory.EXCESSIVE_BREAK,
        "trigger_condition": "Declared break duration exceeds configured daily allowance",
        "threshold_value": 60.0,
        "threshold_unit": "minutes",
        "severity": AlertSeverity.WARNING,
        "recipient_roles_json": ["admin", "manager"],
        "cooldown_minutes": 120,
    },
    {
        "code": "RULE_INACTIVE_SESSION",
        "name": "Extended Inactive Work Session",
        "event_category": AlertEventCategory.INACTIVE_SESSION,
        "trigger_condition": "Active work session emits no foreground activity within window",
        "threshold_value": 45.0,
        "threshold_unit": "minutes",
        "severity": AlertSeverity.WARNING,
        "recipient_roles_json": ["admin", "manager"],
        "cooldown_minutes": 90,
    },
    {
        "code": "RULE_AGENT_OFFLINE",
        "name": "Tracking Agent Disconnected",
        "event_category": AlertEventCategory.AGENT_OFFLINE,
        "trigger_condition": "No valid device heartbeat received within timeout window during active session",
        "threshold_value": 90.0,
        "threshold_unit": "seconds",
        "severity": AlertSeverity.CRITICAL,
        "recipient_roles_json": ["admin", "manager", "employee"],
        "cooldown_minutes": 60,
    },
    {
        "code": "RULE_AGENT_SYNC_STALLED",
        "name": "Agent Synchronization Stalled",
        "event_category": AlertEventCategory.AGENT_SYNC_STALLED,
        "trigger_condition": "Connected device has not synchronized telemetry beyond threshold",
        "threshold_value": 15.0,
        "threshold_unit": "minutes",
        "severity": AlertSeverity.WARNING,
        "recipient_roles_json": ["admin", "manager"],
        "cooldown_minutes": 60,
    },
    {
        "code": "RULE_SESSION_INTERRUPTED",
        "name": "Work Session Unexpectedly Interrupted",
        "event_category": AlertEventCategory.SESSION_INTERRUPTED,
        "trigger_condition": "Active session terminated abnormally or forced closed",
        "threshold_value": 1.0,
        "threshold_unit": "count",
        "severity": AlertSeverity.WARNING,
        "recipient_roles_json": ["admin", "manager", "employee"],
        "cooldown_minutes": 30,
    },
    {
        "code": "RULE_DEVICE_REG_FAILED",
        "name": "Device Registration Failure",
        "event_category": AlertEventCategory.DEVICE_REG_FAILED,
        "trigger_condition": "Desktop agent failed device registration or revoked device attempted sync",
        "threshold_value": 1.0,
        "threshold_unit": "count",
        "severity": AlertSeverity.CRITICAL,
        "recipient_roles_json": ["admin"],
        "cooldown_minutes": 30,
    },
    {
        "code": "RULE_SCREENSHOT_CAPTURE_FAILED",
        "name": "Screenshot Capture Failure",
        "event_category": AlertEventCategory.SCREENSHOT_CAPTURE_FAILED,
        "trigger_condition": "Desktop agent reported screenshot capture failure",
        "threshold_value": 1.0,
        "threshold_unit": "count",
        "severity": AlertSeverity.WARNING,
        "recipient_roles_json": ["admin", "manager"],
        "cooldown_minutes": 60,
    },
    {
        "code": "RULE_SCREENSHOT_UPLOAD_FAILED",
        "name": "Screenshot Upload Failure",
        "event_category": AlertEventCategory.SCREENSHOT_UPLOAD_FAILED,
        "trigger_condition": "Screenshot upload rejected or marked failed on backend storage",
        "threshold_value": 1.0,
        "threshold_unit": "count",
        "severity": AlertSeverity.CRITICAL,
        "recipient_roles_json": ["admin", "manager"],
        "cooldown_minutes": 60,
    },
]

DEFAULT_EMAIL_TEMPLATES: list[dict[str, Any]] = [
    {
        "code": "leave_application_update",
        "name": "Leave Application Status Update",
        "category": "leave",
        "subject_template": "[Workforce360] Leave Update: {{title}}",
        "text_body_template": "Hello {{recipient_name}},\n\n{{message}}\n\nView details: {{action_url}}\n\nWorkforce360 Operations",
        "html_body_template": (
            "<div style='font-family:Inter,Arial,sans-serif;background:#09090b;color:#f4f4f5;padding:24px;border-radius:8px'>"
            "<h2 style='color:#a78bfa;margin:0 0 12px'>Workforce360 Leave Notification</h2>"
            "<p style='font-weight:600;margin:0 0 8px'>{{title}}</p>"
            "<p style='color:#d4d4d8;line-height:1.5'>{{message}}</p>"
            "<p style='margin-top:16px;font-size:12px;color:#71717a'>Automated Workforce360 Notification</p></div>"
        ),
        "default_priority": NotificationPriority.INFO,
        "is_mandatory": False,
    },
    {
        "code": "attendance_alert_template",
        "name": "Attendance & Punctuality Alert",
        "category": "attendance",
        "subject_template": "[Workforce360] Attendance Alert: {{title}}",
        "text_body_template": "Hello {{recipient_name}},\n\n{{message}}\n\nAction URL: {{action_url}}\n\nWorkforce360 Attendance Engine",
        "html_body_template": (
            "<div style='font-family:Inter,Arial,sans-serif;background:#09090b;color:#f4f4f5;padding:24px;border-radius:8px'>"
            "<h2 style='color:#f59e0b;margin:0 0 12px'>Workforce360 Attendance Alert</h2>"
            "<p style='font-weight:600;margin:0 0 8px'>{{title}}</p>"
            "<p style='color:#d4d4d8;line-height:1.5'>{{message}}</p>"
            "<p style='margin-top:16px;font-size:12px;color:#71717a'>Workforce360 Attendance & Shift Engine</p></div>"
        ),
        "default_priority": NotificationPriority.WARNING,
        "is_mandatory": False,
    },
    {
        "code": "task_assignment_template",
        "name": "Task Assignment & Project Update",
        "category": "task",
        "subject_template": "[Workforce360] Task Update: {{title}}",
        "text_body_template": "Hello {{recipient_name}},\n\n{{message}}\n\nOpen task: {{action_url}}\n\nWorkforce360 Task Board",
        "html_body_template": (
            "<div style='font-family:Inter,Arial,sans-serif;background:#09090b;color:#f4f4f5;padding:24px;border-radius:8px'>"
            "<h2 style='color:#10b981;margin:0 0 12px'>Workforce360 Task Assignment</h2>"
            "<p style='font-weight:600;margin:0 0 8px'>{{title}}</p>"
            "<p style='color:#d4d4d8;line-height:1.5'>{{message}}</p>"
            "<p style='margin-top:16px;font-size:12px;color:#71717a'>Workforce360 Tasks & Projects</p></div>"
        ),
        "default_priority": NotificationPriority.INFO,
        "is_mandatory": False,
    },
    {
        "code": "task_deadline_reminder",
        "name": "Task Deadline & Overdue Reminder",
        "category": "task_deadline",
        "subject_template": "[Workforce360] Deadline Reminder: {{title}}",
        "text_body_template": "Hello {{recipient_name}},\n\n{{message}}\n\nOpen task: {{action_url}}\n\nWorkforce360 Scheduler",
        "html_body_template": (
            "<div style='font-family:Inter,Arial,sans-serif;background:#09090b;color:#f4f4f5;padding:24px;border-radius:8px'>"
            "<h2 style='color:#fb7185;margin:0 0 12px'>Workforce360 Task Deadline Reminder</h2>"
            "<p style='font-weight:600;margin:0 0 8px'>{{title}}</p>"
            "<p style='color:#d4d4d8;line-height:1.5'>{{message}}</p>"
            "<p style='margin-top:16px;font-size:12px;color:#71717a'>Workforce360 Operations</p></div>"
        ),
        "default_priority": NotificationPriority.WARNING,
        "is_mandatory": False,
    },
    {
        "code": "critical_tracking_alert",
        "name": "Critical Employee Tracking Alert",
        "category": "tracking_critical",
        "subject_template": "[Workforce360 CRITICAL] {{title}}",
        "text_body_template": "CRITICAL ALERT\n\nRecipient: {{recipient_name}}\nAlert: {{title}}\nDetails: {{message}}\n\nReview in Workforce360 Alert Center.",
        "html_body_template": (
            "<div style='font-family:Inter,Arial,sans-serif;background:#09090b;color:#f4f4f5;padding:24px;border:1px solid #ef4444;border-radius:8px'>"
            "<h2 style='color:#ef4444;margin:0 0 12px'>Workforce360 Critical Tracking Alert</h2>"
            "<p style='font-weight:600;margin:0 0 8px'>{{title}}</p>"
            "<p style='color:#d4d4d8;line-height:1.5'>{{message}}</p>"
            "<p style='margin-top:16px;font-size:12px;color:#71717a'>Immediate administrator review recommended.</p></div>"
        ),
        "default_priority": NotificationPriority.CRITICAL,
        "is_mandatory": False,
    },
    {
        "code": "account_security_notification",
        "name": "Account & Mandatory Security Notice",
        "category": "security",
        "subject_template": "[Workforce360 SECURITY] {{title}}",
        "text_body_template": "MANDATORY SECURITY NOTICE\n\n{{title}}\n{{message}}\n\nWorkforce360 Security Team",
        "html_body_template": (
            "<div style='font-family:Inter,Arial,sans-serif;background:#09090b;color:#f4f4f5;padding:24px;border:1px solid #8b5cf6;border-radius:8px'>"
            "<h2 style='color:#a78bfa;margin:0 0 12px'>Workforce360 Security Notification</h2>"
            "<p style='font-weight:600;margin:0 0 8px'>{{title}}</p>"
            "<p style='color:#d4d4d8;line-height:1.5'>{{message}}</p>"
            "<p style='margin-top:16px;font-size:12px;color:#71717a'>Mandatory policy notification — cannot be muted.</p></div>"
        ),
        "default_priority": NotificationPriority.CRITICAL,
        "is_mandatory": True,
    },
]


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def _smtp_is_configured() -> bool:
    settings = get_settings()
    return bool(settings.SMTP_HOST and settings.SMTP_FROM_EMAIL)


def ensure_default_alert_rules(db: Session) -> list[AlertRule]:
    from app.db.session import is_init_done, mark_init_done

    if not is_init_done("alert_rules_ensured"):
        existing_codes = set(db.scalars(select(AlertRule.code)).all())
        added = False
        for spec in DEFAULT_ALERT_RULES:
            if spec["code"] not in existing_codes:
                db.add(
                    AlertRule(
                        code=spec["code"],
                        name=spec["name"],
                        event_category=spec["event_category"],
                        trigger_condition=spec["trigger_condition"],
                        threshold_value=spec["threshold_value"],
                        threshold_unit=spec["threshold_unit"],
                        severity=spec["severity"],
                        recipient_roles_json=spec["recipient_roles_json"],
                        cooldown_minutes=spec["cooldown_minutes"],
                        is_enabled=True,
                        is_system_default=True,
                    )
                )
                added = True
        if added:
            db.commit()
        mark_init_done("alert_rules_ensured")
    return list(
        db.scalars(
            select(AlertRule)
            .options(selectinload(AlertRule.department))
            .order_by(AlertRule.event_category.asc(), AlertRule.name.asc())
        ).all()
    )


def ensure_default_notification_templates(db: Session) -> list[NotificationTemplate]:
    existing_codes = set(db.scalars(select(NotificationTemplate.code)).all())
    added = False
    for tpl in DEFAULT_EMAIL_TEMPLATES:
        if tpl["code"] not in existing_codes:
            db.add(
                NotificationTemplate(
                    code=tpl["code"],
                    name=tpl["name"],
                    category=tpl["category"],
                    subject_template=tpl["subject_template"],
                    html_body_template=tpl["html_body_template"],
                    text_body_template=tpl["text_body_template"],
                    default_priority=tpl["default_priority"],
                    is_active=True,
                    is_mandatory=tpl["is_mandatory"],
                )
            )
            added = True
    if added:
        db.commit()
    return list(
        db.scalars(select(NotificationTemplate).order_by(NotificationTemplate.name.asc())).all()
    )


def default_priority_for_category(category: NotificationCategory) -> NotificationPriority:
    critical_cats = {
        NotificationCategory.TASK_OVERDUE,
        NotificationCategory.TASK_REJECTED,
        NotificationCategory.MISSED_LOGOUT_ALERT,
        NotificationCategory.AGENT_OFFLINE_ALERT,
        NotificationCategory.DEVICE_REGISTRATION_FAILED,
        NotificationCategory.SCREENSHOT_UPLOAD_FAILED,
        NotificationCategory.ATTENDANCE_ABSENT,
        NotificationCategory.SECURITY_ALERT,
        NotificationCategory.SYSTEM_HEALTH,
    }
    warning_cats = {
        NotificationCategory.DEADLINE_UPCOMING,
        NotificationCategory.TASK_SUBMITTED,
        NotificationCategory.LEAVE_SUBMITTED,
        NotificationCategory.LEAVE_REJECTED,
        NotificationCategory.LEAVE_INFO_REQUESTED,
        NotificationCategory.CORRECTION_SUBMITTED,
        NotificationCategory.CORRECTION_REJECTED,
        NotificationCategory.LATE_LOGIN_ALERT,
        NotificationCategory.ATTENDANCE_EARLY_LOGOUT,
        NotificationCategory.ATTENDANCE_MISSING,
        NotificationCategory.ATTENDANCE_HALF_DAY,
        NotificationCategory.LONG_IDLE_ALERT,
        NotificationCategory.EXCESSIVE_BREAK_ALERT,
        NotificationCategory.INACTIVE_SESSION_ALERT,
        NotificationCategory.AGENT_SYNC_STALLED,
        NotificationCategory.SESSION_INTERRUPTED,
        NotificationCategory.SCREENSHOT_CAPTURE_FAILED,
    }
    if category in critical_cats:
        return NotificationPriority.CRITICAL
    if category in warning_cats:
        return NotificationPriority.WARNING
    return NotificationPriority.INFO


def default_action_url(
    category: NotificationCategory,
    *,
    employee_id: uuid.UUID | None = None,
    task_id: uuid.UUID | None = None,
    related_entity_type: str | None = None,
    related_entity_id: str | None = None,
) -> str:
    if task_id is not None:
        return f"/tasks?taskId={task_id}"
    if category in {
        NotificationCategory.LEAVE_SUBMITTED,
        NotificationCategory.LEAVE_APPROVED,
        NotificationCategory.LEAVE_REJECTED,
        NotificationCategory.LEAVE_CANCELLED,
        NotificationCategory.LEAVE_INFO_REQUESTED,
        NotificationCategory.LEAVE_UPCOMING,
    }:
        return "/leaves"
    if category in {
        NotificationCategory.CORRECTION_SUBMITTED,
        NotificationCategory.CORRECTION_APPROVED,
        NotificationCategory.CORRECTION_REJECTED,
    }:
        return "/attendance/corrections"
    if category in {
        NotificationCategory.LATE_LOGIN_ALERT,
        NotificationCategory.ATTENDANCE_EARLY_LOGOUT,
        NotificationCategory.ATTENDANCE_MISSING,
        NotificationCategory.ATTENDANCE_HALF_DAY,
        NotificationCategory.ATTENDANCE_ABSENT,
        NotificationCategory.MARKED_ON_LEAVE,
    }:
        return f"/attendance/detail?employeeId={employee_id}" if employee_id else "/attendance"
    if category in {NotificationCategory.SHIFT_CHANGED, NotificationCategory.UPCOMING_SHIFT}:
        return "/schedules"
    if category in {
        NotificationCategory.AGENT_OFFLINE_ALERT,
        NotificationCategory.AGENT_SYNC_STALLED,
        NotificationCategory.DEVICE_REGISTRATION_FAILED,
    }:
        return f"/employees/{employee_id}" if employee_id else "/live-monitoring"
    if category in {
        NotificationCategory.SCREENSHOT_CAPTURE_FAILED,
        NotificationCategory.SCREENSHOT_UPLOAD_FAILED,
    }:
        return "/screenshots"
    if related_entity_type == "alert" and related_entity_id:
        return f"/alerts?alertId={related_entity_id}"
    if category in {
        NotificationCategory.LONG_IDLE_ALERT,
        NotificationCategory.EXCESSIVE_BREAK_ALERT,
        NotificationCategory.INACTIVE_SESSION_ALERT,
        NotificationCategory.MISSED_LOGOUT_ALERT,
        NotificationCategory.SESSION_INTERRUPTED,
    }:
        return "/alerts"
    return "/notifications"


def _select_template_code(category: NotificationCategory) -> str:
    val = category.value
    if val.startswith("leave_") or val == "marked_on_leave":
        return "leave_application_update"
    if val in {NotificationCategory.DEADLINE_UPCOMING.value, NotificationCategory.TASK_OVERDUE.value}:
        return "task_deadline_reminder"
    if val.startswith("task_") or val.startswith("project_"):
        return "task_assignment_template"
    if val in {
        NotificationCategory.SECURITY_ALERT.value,
        NotificationCategory.SYSTEM_HEALTH.value,
    }:
        return "account_security_notification"
    if val in {
        NotificationCategory.AGENT_OFFLINE_ALERT.value,
        NotificationCategory.MISSED_LOGOUT_ALERT.value,
        NotificationCategory.DEVICE_REGISTRATION_FAILED.value,
        NotificationCategory.SCREENSHOT_UPLOAD_FAILED.value,
    }:
        return "critical_tracking_alert"
    return "attendance_alert_template"


def _render_template_str(template_text: str, context: dict[str, str]) -> str:
    out = template_text
    for key, value in context.items():
        out = out.replace(f"{{{{{key}}}}}", value)
    return out


def _is_within_quiet_hours(pref: NotificationPreference, now_utc: datetime) -> bool:
    if not pref.quiet_hours_enabled or not pref.quiet_hours_start or not pref.quiet_hours_end:
        return False
    hhmm = now_utc.strftime("%H:%M")
    start = pref.quiet_hours_start
    end = pref.quiet_hours_end
    if start <= end:
        return start <= hhmm <= end
    return hhmm >= start or hhmm <= end


def get_or_create_preference(db: Session, user_id: uuid.UUID) -> NotificationPreference:
    pref = db.scalar(
        select(NotificationPreference).where(NotificationPreference.user_id == user_id)
    )
    if pref is None:
        pref = NotificationPreference(
            user_id=user_id,
            in_app_enabled=True,
            email_enabled=True,
            frequency=NotificationFrequency.INSTANT,
            quiet_hours_enabled=False,
            muted_categories_json=[],
            critical_alerts_override=True,
            task_event_config_json=dict(DEFAULT_TASK_EVENT_CONFIG),
        )
        db.add(pref)
        db.commit()
        db.refresh(pref)
    return pref


def to_preference_read(pref: NotificationPreference) -> NotificationPreferenceRead:
    return NotificationPreferenceRead(
        id=pref.id,
        user_id=pref.user_id,
        in_app_enabled=pref.in_app_enabled,
        email_enabled=pref.email_enabled,
        frequency=pref.frequency,
        quiet_hours_enabled=pref.quiet_hours_enabled,
        quiet_hours_start=pref.quiet_hours_start,
        quiet_hours_end=pref.quiet_hours_end,
        muted_categories=list(pref.muted_categories_json or []),
        mandatory_categories=sorted(MANDATORY_NOTIFICATION_CATEGORIES),
        critical_alerts_override=pref.critical_alerts_override,
        task_event_config={**DEFAULT_TASK_EVENT_CONFIG, **(pref.task_event_config_json or {})},
    )


def update_preference(
    db: Session, user: User, payload: NotificationPreferenceUpdate
) -> NotificationPreferenceRead:
    pref = get_or_create_preference(db, user.id)
    if payload.in_app_enabled is not None:
        pref.in_app_enabled = payload.in_app_enabled
    if payload.email_enabled is not None:
        pref.email_enabled = payload.email_enabled
    if payload.frequency is not None:
        pref.frequency = payload.frequency
    if payload.quiet_hours_enabled is not None:
        pref.quiet_hours_enabled = payload.quiet_hours_enabled
    if payload.quiet_hours_start is not None:
        pref.quiet_hours_start = payload.quiet_hours_start
    if payload.quiet_hours_end is not None:
        pref.quiet_hours_end = payload.quiet_hours_end
    if payload.critical_alerts_override is not None:
        pref.critical_alerts_override = payload.critical_alerts_override
    if payload.muted_categories is not None:
        # Enforce security & policy lock: users cannot mute mandatory categories
        sanitized = [
            c
            for c in payload.muted_categories
            if c not in MANDATORY_NOTIFICATION_CATEGORIES
        ]
        pref.muted_categories_json = sanitized
    if payload.task_event_config is not None:
        if user.role in (UserRole.ADMIN, UserRole.MANAGER):
            merged = {**DEFAULT_TASK_EVENT_CONFIG, **(pref.task_event_config_json or {})}
            merged.update(payload.task_event_config)
            pref.task_event_config_json = merged
    db.commit()
    db.refresh(pref)
    return to_preference_read(pref)


def is_task_event_enabled_for_org(db: Session, event_key: str) -> bool:
    admin_prefs = db.scalars(
        select(NotificationPreference)
        .join(User, NotificationPreference.user_id == User.id)
        .where(User.role == UserRole.ADMIN)
    ).all()
    for p in admin_prefs:
        cfg = p.task_event_config_json or {}
        if event_key in cfg:
            return bool(cfg[event_key])
    return DEFAULT_TASK_EVENT_CONFIG.get(event_key, True)


def _send_smtp_email_message(
    *,
    recipient_email: str,
    subject: str,
    text_body: str,
    html_body: str,
) -> tuple[ChannelDeliveryStatus, str | None, str | None]:
    settings = get_settings()
    if not _smtp_is_configured():
        return (
            ChannelDeliveryStatus.SKIPPED_UNCONFIGURED,
            "SMTP credentials not configured (SMTP_HOST/SMTP_FROM_EMAIL missing).",
            None,
        )
    msg = EmailMessage()
    msg["From"] = settings.SMTP_FROM_EMAIL
    msg["To"] = recipient_email
    msg["Subject"] = subject
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")
    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:  # type: ignore[arg-type]
            if settings.SMTP_USE_TLS:
                server.starttls()
            if settings.SMTP_USERNAME and settings.SMTP_PASSWORD:
                server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
            server.send_message(msg)
        return (
            ChannelDeliveryStatus.DELIVERED,
            None,
            f"SMTP accepted for {recipient_email}",
        )
    except Exception as exc:
        return (
            ChannelDeliveryStatus.FAILED,
            f"SMTP delivery failed: {exc}",
            None,
        )


def dispatch_notification(
    db: Session,
    *,
    recipient_user_id: uuid.UUID | None,
    category: NotificationCategory,
    title: str,
    message: str,
    priority: NotificationPriority | None = None,
    employee_id: uuid.UUID | None = None,
    department_id: uuid.UUID | None = None,
    task_id: uuid.UUID | None = None,
    alert_id: uuid.UUID | None = None,
    related_entity_type: str | None = None,
    related_entity_id: str | None = None,
    action_url: str | None = None,
    dedup_key: str | None = None,
    is_mandatory: bool | None = None,
    metadata_json: dict[str, Any] | None = None,
    send_email: bool = False,
) -> AppNotification | None:
    if recipient_user_id is None:
        return None
    if dedup_key:
        existing = db.scalar(
            select(AppNotification).where(AppNotification.dedup_key == dedup_key[:160])
        )
        if existing is not None:
            return None

    mandatory = (
        is_mandatory
        if is_mandatory is not None
        else category.value in MANDATORY_NOTIFICATION_CATEGORIES
    )
    resolved_priority = priority or default_priority_for_category(category)
    user = db.scalar(select(User).where(User.id == recipient_user_id))
    if user is None or not user.is_active:
        return None

    pref = db.scalar(
        select(NotificationPreference).where(NotificationPreference.user_id == recipient_user_id)
    )
    now_utc = datetime.now(UTC)
    if pref is not None and not mandatory:
        muted = set(pref.muted_categories_json or [])
        is_crit_override = (
            resolved_priority == NotificationPriority.CRITICAL and pref.critical_alerts_override
        )
        if category.value in muted and not is_crit_override:
            return None
        if not pref.in_app_enabled and not is_crit_override:
            return None
        if _is_within_quiet_hours(pref, now_utc) and not is_crit_override:
            return None

    if department_id is None and employee_id is not None:
        department_id = db.scalar(
            select(Employee.department_id).where(Employee.id == employee_id)
        )

    resolved_url = action_url or default_action_url(
        category,
        employee_id=employee_id,
        task_id=task_id,
        related_entity_type=related_entity_type,
        related_entity_id=related_entity_id,
    )

    notif = AppNotification(
        recipient_user_id=recipient_user_id,
        employee_id=employee_id,
        department_id=department_id,
        task_id=task_id,
        category=category,
        priority=resolved_priority,
        related_entity_type=related_entity_type,
        related_entity_id=related_entity_id,
        action_url=resolved_url[:300] if resolved_url else None,
        is_mandatory=mandatory,
        metadata_json=metadata_json,
        title=title[:160],
        message=message[:400],
        dedup_key=dedup_key[:160] if dedup_key else None,
    )
    db.add(notif)
    db.flush()

    db.add(
        NotificationRecipient(
            notification_id=notif.id,
            user_id=recipient_user_id,
            is_read=False,
        )
    )
    db.add(
        NotificationDelivery(
            notification_id=notif.id,
            alert_id=alert_id,
            recipient_user_id=recipient_user_id,
            recipient_email=user.email,
            channel=DeliveryChannel.IN_APP,
            status=ChannelDeliveryStatus.DELIVERED,
            attempt_count=1,
            max_attempts=1,
            subject=notif.title,
            sent_at=now_utc,
        )
    )

    should_send_email = send_email or mandatory or (
        resolved_priority == NotificationPriority.CRITICAL
        and (pref is None or pref.email_enabled)
    )
    if should_send_email and (pref is None or pref.email_enabled or mandatory):
        ensure_default_notification_templates(db)
        tpl_code = _select_template_code(category)
        tpl = db.scalar(
            select(NotificationTemplate).where(
                NotificationTemplate.code == tpl_code,
                NotificationTemplate.is_active.is_(True),
            )
        )
        ctx = {
            "recipient_name": user.full_name,
            "title": html.escape(notif.title),
            "message": html.escape(notif.message),
            "action_url": html.escape(resolved_url or "/notifications"),
        }
        subj = (
            _render_template_str(tpl.subject_template, ctx)
            if tpl
            else f"[Workforce360] {notif.title}"
        )
        txt = (
            _render_template_str(tpl.text_body_template, ctx)
            if tpl
            else f"{notif.title}\n\n{notif.message}"
        )
        htm = (
            _render_template_str(tpl.html_body_template, ctx)
            if tpl
            else f"<p><strong>{html.escape(notif.title)}</strong></p><p>{html.escape(notif.message)}</p>"
        )
        email_status, err_msg, resp_msg = _send_smtp_email_message(
            recipient_email=user.email,
            subject=subj,
            text_body=txt,
            html_body=htm,
        )
        db.add(
            NotificationDelivery(
                notification_id=notif.id,
                alert_id=alert_id,
                template_id=tpl.id if tpl else None,
                recipient_user_id=recipient_user_id,
                recipient_email=user.email,
                channel=DeliveryChannel.EMAIL,
                status=email_status,
                attempt_count=1,
                max_attempts=3,
                subject=subj[:240],
                last_error=err_msg,
                provider_response=resp_msg,
                sent_at=now_utc if email_status == ChannelDeliveryStatus.DELIVERED else None,
                next_retry_at=(
                    now_utc + timedelta(minutes=10)
                    if email_status == ChannelDeliveryStatus.FAILED
                    else None
                ),
            )
        )

    # Real-time WebSocket push (never fails DB transaction)
    ws_notification_manager.push_user_event_sync(
        recipient_user_id,
        "notification_created",
        {
            "id": str(notif.id),
            "title": notif.title,
            "message": notif.message,
            "category": notif.category.value,
            "priority": notif.priority.value,
            "action_url": notif.action_url,
            "is_read": notif.is_read,
            "created_at": now_utc.isoformat(),
        },
    )
    return notif


def _alert_event_to_notif_category(event_cat: AlertEventCategory) -> NotificationCategory:
    mapping = {
        AlertEventCategory.LATE_LOGIN: NotificationCategory.LATE_LOGIN_ALERT,
        AlertEventCategory.MISSED_LOGOUT: NotificationCategory.MISSED_LOGOUT_ALERT,
        AlertEventCategory.LONG_IDLE: NotificationCategory.LONG_IDLE_ALERT,
        AlertEventCategory.MULTIPLE_IDLE_PERIODS: NotificationCategory.LONG_IDLE_ALERT,
        AlertEventCategory.EXCESSIVE_BREAK: NotificationCategory.EXCESSIVE_BREAK_ALERT,
        AlertEventCategory.INACTIVE_SESSION: NotificationCategory.INACTIVE_SESSION_ALERT,
        AlertEventCategory.AGENT_OFFLINE: NotificationCategory.AGENT_OFFLINE_ALERT,
        AlertEventCategory.AGENT_SYNC_STALLED: NotificationCategory.AGENT_SYNC_STALLED,
        AlertEventCategory.SESSION_INTERRUPTED: NotificationCategory.SESSION_INTERRUPTED,
        AlertEventCategory.AGENT_UNAVAILABLE: NotificationCategory.AGENT_OFFLINE_ALERT,
        AlertEventCategory.DEVICE_REG_FAILED: NotificationCategory.DEVICE_REGISTRATION_FAILED,
        AlertEventCategory.SCREENSHOT_CAPTURE_FAILED: NotificationCategory.SCREENSHOT_CAPTURE_FAILED,
        AlertEventCategory.SCREENSHOT_UPLOAD_FAILED: NotificationCategory.SCREENSHOT_UPLOAD_FAILED,
        AlertEventCategory.EARLY_LOGOUT: NotificationCategory.ATTENDANCE_EARLY_LOGOUT,
        AlertEventCategory.ATTENDANCE_MISSING: NotificationCategory.ATTENDANCE_MISSING,
        AlertEventCategory.ATTENDANCE_HALF_DAY: NotificationCategory.ATTENDANCE_HALF_DAY,
        AlertEventCategory.ATTENDANCE_ABSENT: NotificationCategory.ATTENDANCE_ABSENT,
    }
    return mapping.get(event_cat, NotificationCategory.SYSTEM_HEALTH)


def _resolve_alert_recipients(
    db: Session, rule: AlertRule | None, employee: Employee | None
) -> list[uuid.UUID]:
    recipient_ids: set[uuid.UUID] = set()
    roles = set(rule.recipient_roles_json or ["admin", "manager"]) if rule else {"admin", "manager"}

    if "admin" in roles:
        admins = db.scalars(
            select(User.id).where(User.role == UserRole.ADMIN, User.is_active.is_(True))
        ).all()
        recipient_ids.update(admins)

    if "manager" in roles:
        if employee and employee.reporting_manager_id:
            mgr_emp = db.scalar(
                select(Employee).where(Employee.id == employee.reporting_manager_id)
            )
            if mgr_emp and mgr_emp.user_id:
                recipient_ids.add(mgr_emp.user_id)
        if employee:
            dept_mgrs = db.scalars(
                select(Employee.user_id).where(
                    Employee.department_id == employee.department_id,
                    Employee.user_id.is_not(None),
                )
            ).all()
            if dept_mgrs:
                mgr_users = db.scalars(
                    select(User.id).where(
                        User.id.in_([u for u in dept_mgrs if u is not None]),
                        User.role == UserRole.MANAGER,
                        User.is_active.is_(True),
                    )
                ).all()
                recipient_ids.update(mgr_users)
        if not employee:
            all_mgrs = db.scalars(
                select(User.id).where(User.role == UserRole.MANAGER, User.is_active.is_(True))
            ).all()
            recipient_ids.update(all_mgrs)

    if "employee" in roles and employee and employee.user_id:
        recipient_ids.add(employee.user_id)

    if rule and rule.recipient_user_ids_json:
        for raw in rule.recipient_user_ids_json:
            try:
                recipient_ids.add(uuid.UUID(str(raw)))
            except ValueError:
                continue

    return list(recipient_ids)


def _rule_applies_to_employee(rule: AlertRule, employee: Employee | None) -> bool:
    if not rule.is_enabled:
        return False
    if employee is None:
        return rule.department_id is None and not rule.employee_ids_json
    if rule.department_id is not None and employee.department_id != rule.department_id:
        return False
    if rule.employee_ids_json and str(employee.id) not in {str(x) for x in rule.employee_ids_json}:
        return False
    return True


def trigger_operational_alert(
    db: Session,
    *,
    event_category: AlertEventCategory,
    title: str,
    description: str,
    employee: Employee | None = None,
    device_id: uuid.UUID | None = None,
    work_session_id: uuid.UUID | None = None,
    severity_override: AlertSeverity | None = None,
    related_entity_type: str | None = None,
    related_entity_id: str | None = None,
    dedup_key: str | None = None,
    metadata_json: dict[str, Any] | None = None,
    commit: bool = True,
) -> AlertInstance | None:
    """Evaluate active alert rules, enforce cooldown/dedup, persist AlertInstance, and notify recipients."""
    ensure_default_alert_rules(db)
    rules = list(
        db.scalars(
            select(AlertRule).where(
                AlertRule.event_category == event_category,
                AlertRule.is_enabled.is_(True),
            )
        ).all()
    )
    matched_rule = next((r for r in rules if _rule_applies_to_employee(r, employee)), None)
    if rules and matched_rule is None:
        return None

    if dedup_key:
        existing_dedup = db.scalar(
            select(AlertInstance).where(AlertInstance.dedup_key == dedup_key[:180])
        )
        if existing_dedup is not None:
            return None

    cooldown = matched_rule.cooldown_minutes if matched_rule else 60
    cutoff = datetime.now(UTC) - timedelta(minutes=cooldown)
    cooldown_stmt = select(AlertInstance).where(
        AlertInstance.category == event_category,
        AlertInstance.triggered_at >= cutoff,
        AlertInstance.status.in_(
            [AlertStatus.NEW, AlertStatus.ACKNOWLEDGED, AlertStatus.IN_PROGRESS]
        ),
    )
    if employee is not None:
        cooldown_stmt = cooldown_stmt.where(AlertInstance.employee_id == employee.id)
    elif device_id is not None:
        cooldown_stmt = cooldown_stmt.where(AlertInstance.device_id == device_id)
    if db.scalar(cooldown_stmt) is not None:
        return None

    now_utc = datetime.now(UTC)
    severity = severity_override or (matched_rule.severity if matched_rule else AlertSeverity.WARNING)
    code = f"ALT-{now_utc.strftime('%y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    alert = AlertInstance(
        alert_code=code,
        rule_id=matched_rule.id if matched_rule else None,
        employee_id=employee.id if employee else None,
        department_id=employee.department_id if employee else None,
        device_id=device_id,
        work_session_id=work_session_id,
        category=event_category,
        title=title[:200],
        description=description,
        severity=severity,
        status=AlertStatus.NEW,
        triggered_at=now_utc,
        related_entity_type=related_entity_type or "alert",
        related_entity_id=related_entity_id,
        dedup_key=dedup_key[:180] if dedup_key else None,
        metadata_json=metadata_json,
    )
    db.add(alert)
    db.flush()

    db.add(
        AlertComment(
            alert_id=alert.id,
            author_user_id=None,
            action_type="triggered",
            comment=f"Alert triggered automatically: {title}",
            occurred_at=now_utc,
        )
    )

    notif_cat = _alert_event_to_notif_category(event_category)
    notif_prio = (
        NotificationPriority.CRITICAL
        if severity == AlertSeverity.CRITICAL
        else NotificationPriority.WARNING
        if severity == AlertSeverity.WARNING
        else NotificationPriority.INFO
    )
    recipients = _resolve_alert_recipients(db, matched_rule, employee)
    action_url = f"/alerts?alertId={alert.id}"
    for uid in recipients:
        dispatch_notification(
            db,
            recipient_user_id=uid,
            category=notif_cat,
            priority=notif_prio,
            title=title,
            message=description,
            employee_id=employee.id if employee else None,
            department_id=employee.department_id if employee else None,
            alert_id=alert.id,
            related_entity_type="alert",
            related_entity_id=str(alert.id),
            action_url=action_url,
            dedup_key=f"alert:{alert.id}:u:{uid}",
            send_email=(severity == AlertSeverity.CRITICAL),
        )

    ws_notification_manager.push_roles_event_sync(
        {UserRole.ADMIN, UserRole.MANAGER},
        "alert_triggered",
        {
            "alert_id": str(alert.id),
            "alert_code": alert.alert_code,
            "title": alert.title,
            "category": alert.category.value,
            "severity": alert.severity.value,
            "employee_id": str(alert.employee_id) if alert.employee_id else None,
            "triggered_at": alert.triggered_at.isoformat(),
        },
    )
    if commit:
        db.commit()
        db.refresh(alert)
    return alert


def scan_operational_alerts(db: Session, scope: AccessScope | None = None) -> int:
    """Scan live sessions, open breaks, devices, and recent attendance to generate missing operational alerts."""
    ensure_default_alert_rules(db)
    rules_by_cat = {
        r.event_category: r
        for r in db.scalars(select(AlertRule).where(AlertRule.is_enabled.is_(True))).all()
    }
    now_utc = datetime.now(UTC)
    today = now_utc.date()
    created = 0

    emp_stmt = select(Employee).where(Employee.is_account_active.is_(True))
    if scope and not scope.is_org_wide:
        if scope.allowed_employee_ids:
            emp_stmt = emp_stmt.where(Employee.id.in_(scope.allowed_employee_ids))
        elif scope.allowed_department_ids:
            emp_stmt = emp_stmt.where(Employee.department_id.in_(scope.allowed_department_ids))
        elif scope.self_employee_id:
            emp_stmt = emp_stmt.where(Employee.id == scope.self_employee_id)
    employees = list(db.scalars(emp_stmt.options(selectinload(Employee.department))).all())
    emp_map = {e.id: e for e in employees}
    if not emp_map:
        return 0

    # 1. Long idle / inactive session (from EmployeeLiveStatus + active WorkSession; strictly separate from breaks)
    live_rows = list(
        db.scalars(
            select(EmployeeLiveStatus).where(EmployeeLiveStatus.employee_id.in_(emp_map.keys()))
        ).all()
    )
    long_idle_rule = rules_by_cat.get(AlertEventCategory.LONG_IDLE)
    long_idle_mins = long_idle_rule.threshold_value if long_idle_rule else 20.0
    for ls in live_rows:
        emp = emp_map.get(ls.employee_id)
        if emp is None or ls.status != LiveWorkStatus.IDLE:
            continue
        if ls.idle_seconds >= long_idle_mins * 60:
            mins = int(ls.idle_seconds // 60)
            res = trigger_operational_alert(
                db,
                event_category=AlertEventCategory.LONG_IDLE,
                title=f"Long Idle Period ({emp.first_name} {emp.last_name})",
                description=f"{emp.first_name} {emp.last_name} ({emp.employee_code}) accumulated {mins}m of idle time (threshold {int(long_idle_mins)}m). Idle is tracked separately from breaks.",
                employee=emp,
                device_id=ls.current_device_id,
                work_session_id=ls.current_session_id,
                related_entity_type="employee",
                related_entity_id=str(emp.id),
                commit=False,
            )
            if res is not None:
                created += 1

    # 2. Excessive declared breaks (strictly from WorkBreak table)
    brk_rule = rules_by_cat.get(AlertEventCategory.EXCESSIVE_BREAK)
    brk_limit = brk_rule.threshold_value if brk_rule else 60.0
    day_start = datetime.combine(today, datetime.min.time(), tzinfo=UTC)
    breaks_today = list(
        db.scalars(
            select(WorkBreak).where(
                WorkBreak.employee_id.in_(emp_map.keys()),
                WorkBreak.started_at >= day_start,
            )
        ).all()
    )
    brk_totals: dict[uuid.UUID, int] = {}
    for br in breaks_today:
        dur = br.duration_seconds
        if dur <= 0 and br.ended_at is None:
            dur = int(max(0.0, (now_utc - _ensure_utc(br.started_at)).total_seconds()))  # type: ignore[arg-type]
        brk_totals[br.employee_id] = brk_totals.get(br.employee_id, 0) + dur
    for eid, total_sec in brk_totals.items():
        if total_sec >= brk_limit * 60:
            emp = emp_map[eid]
            mins = total_sec // 60
            res = trigger_operational_alert(
                db,
                event_category=AlertEventCategory.EXCESSIVE_BREAK,
                title=f"Excessive Break Duration ({emp.first_name} {emp.last_name})",
                description=f"{emp.first_name} {emp.last_name} declared {mins}m of break time today, exceeding the {int(brk_limit)}m allowance.",
                employee=emp,
                related_entity_type="employee",
                related_entity_id=str(emp.id),
                dedup_key=f"excessive_break:{emp.id}:{today.isoformat()}",
                commit=False,
            )
            if res is not None:
                created += 1

    # 3. Missed logout / open long sessions
    missed_rule = rules_by_cat.get(AlertEventCategory.MISSED_LOGOUT)
    missed_mins = missed_rule.threshold_value if missed_rule else 720.0
    open_sessions = list(
        db.scalars(
            select(WorkSession).where(
                WorkSession.employee_id.in_(emp_map.keys()),
                WorkSession.status.in_([SessionStatus.ACTIVE, SessionStatus.ON_BREAK]),
            )
        ).all()
    )
    for ws in open_sessions:
        emp = emp_map.get(ws.employee_id)
        st = _ensure_utc(ws.started_at)
        if emp and st and (now_utc - st).total_seconds() >= missed_mins * 60:
            hrs = round((now_utc - st).total_seconds() / 3600.0, 1)
            res = trigger_operational_alert(
                db,
                event_category=AlertEventCategory.MISSED_LOGOUT,
                title=f"Missed Logout Detected ({emp.first_name} {emp.last_name})",
                description=f"Work session started {st.isoformat()} has remained open for {hrs}h without logout.",
                employee=emp,
                device_id=ws.employee_device_id,
                work_session_id=ws.id,
                related_entity_type="work_session",
                related_entity_id=str(ws.id),
                dedup_key=f"missed_logout:{ws.id}",
                commit=False,
            )
            if res is not None:
                created += 1

    # 4. Failed screenshot uploads & stalled sync devices
    failed_shots = list(
        db.scalars(
            select(ScreenshotRecord).where(
                ScreenshotRecord.employee_id.in_(emp_map.keys()),
                ScreenshotRecord.upload_status == ScreenshotUploadStatus.FAILED,
                ScreenshotRecord.captured_at >= now_utc - timedelta(hours=24),
            )
        ).all()
    )
    for shot in failed_shots:
        emp = emp_map.get(shot.employee_id)
        if emp:
            res = trigger_operational_alert(
                db,
                event_category=AlertEventCategory.SCREENSHOT_UPLOAD_FAILED,
                title=f"Screenshot Upload Failed ({emp.first_name} {emp.last_name})",
                description=f"Screenshot record {shot.id} failed upload on session {shot.work_session_id or 'N/A'}.",
                employee=emp,
                work_session_id=shot.work_session_id,
                related_entity_type="screenshot",
                related_entity_id=str(shot.id),
                dedup_key=f"shot_failed:{shot.id}",
                commit=False,
            )
            if res is not None:
                created += 1

    # 5. Late / Absent / Half-Day attendance checks for today
    today_atts = list(
        db.scalars(
            select(Attendance).where(
                Attendance.employee_id.in_(emp_map.keys()),
                Attendance.attendance_date == today,
            )
        ).all()
    )
    for att in today_atts:
        emp = emp_map.get(att.employee_id)
        if not emp:
            continue
        if att.status == AttendanceStatus.LATE:
            res = trigger_operational_alert(
                db,
                event_category=AlertEventCategory.LATE_LOGIN,
                title=f"Late Login ({emp.first_name} {emp.last_name})",
                description=f"{emp.first_name} {emp.last_name} logged in {att.late_duration_minutes}m late on {today.isoformat()}.",
                employee=emp,
                related_entity_type="attendance",
                related_entity_id=str(att.id),
                dedup_key=f"late_login:{emp.id}:{today.isoformat()}",
                commit=False,
            )
            if res is not None:
                created += 1
        elif att.status == AttendanceStatus.ABSENT:
            res = trigger_operational_alert(
                db,
                event_category=AlertEventCategory.ATTENDANCE_ABSENT,
                title=f"Employee Absent ({emp.first_name} {emp.last_name})",
                description=f"No qualifying attendance recorded for {emp.first_name} {emp.last_name} on {today.isoformat()}.",
                employee=emp,
                related_entity_type="attendance",
                related_entity_id=str(att.id),
                dedup_key=f"absent:{emp.id}:{today.isoformat()}",
                commit=False,
            )
            if res is not None:
                created += 1
        elif att.status == AttendanceStatus.HALF_DAY:
            res = trigger_operational_alert(
                db,
                event_category=AlertEventCategory.ATTENDANCE_HALF_DAY,
                title=f"Half-Day Attendance ({emp.first_name} {emp.last_name})",
                description=f"{emp.first_name} {emp.last_name} recorded half-day attendance ({att.total_working_minutes}m) on {today.isoformat()}.",
                employee=emp,
                related_entity_type="attendance",
                related_entity_id=str(att.id),
                dedup_key=f"half_day:{emp.id}:{today.isoformat()}",
                commit=False,
            )
            if res is not None:
                created += 1

    db.commit()
    return created


def to_notification_read12(
    db: Session, notif: AppNotification
) -> NotificationRead12:
    user = db.scalar(select(User).where(User.id == notif.recipient_user_id))
    emp = (
        db.scalar(
            select(Employee)
            .where(Employee.id == notif.employee_id)
            .options(selectinload(Employee.department))
        )
        if notif.employee_id
        else None
    )
    dept_name = emp.department.name if emp and emp.department else None
    if dept_name is None and notif.department_id:
        dept_name = db.scalar(select(Department.name).where(Department.id == notif.department_id))
    delivery = db.scalar(
        select(NotificationDelivery)
        .where(NotificationDelivery.notification_id == notif.id)
        .order_by(NotificationDelivery.created_at.desc())
    )
    return NotificationRead12(
        id=notif.id,
        recipient_user_id=notif.recipient_user_id,
        recipient_email=user.email if user else None,
        recipient_name=user.full_name if user else None,
        employee_id=notif.employee_id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip() if emp else None,
        employee_code=emp.employee_code if emp else None,
        department_id=notif.department_id or (emp.department_id if emp else None),
        department_name=dept_name,
        task_id=notif.task_id,
        category=notif.category,
        priority=notif.priority,
        title=notif.title,
        message=notif.message,
        related_entity_type=notif.related_entity_type,
        related_entity_id=notif.related_entity_id,
        action_url=notif.action_url
        or default_action_url(
            notif.category,
            employee_id=notif.employee_id,
            task_id=notif.task_id,
            related_entity_type=notif.related_entity_type,
            related_entity_id=notif.related_entity_id,
        ),
        is_mandatory=notif.is_mandatory,
        is_read=notif.is_read,
        read_at=notif.read_at,
        created_at=notif.created_at,
        delivery_channel=delivery.channel.value if delivery else "in_app",
        delivery_status=delivery.status.value if delivery else "delivered",
    )


def to_alert_instance_read(db: Session, alert: AlertInstance) -> AlertInstanceRead:
    emp = alert.employee or (
        db.scalar(
            select(Employee)
            .where(Employee.id == alert.employee_id)
            .options(selectinload(Employee.department))
        )
        if alert.employee_id
        else None
    )
    dept_name = (
        alert.department.name
        if alert.department
        else (emp.department.name if emp and emp.department else None)
    )
    dev_name = (
        alert.device.device_name
        if alert.device
        else (
            db.scalar(select(EmployeeDevice.device_name).where(EmployeeDevice.id == alert.device_id))
            if alert.device_id
            else None
        )
    )
    rule_name = (
        alert.rule.name
        if alert.rule
        else (
            db.scalar(select(AlertRule.name).where(AlertRule.id == alert.rule_id))
            if alert.rule_id
            else None
        )
    )
    assigned_name = (
        db.scalar(select(User.full_name).where(User.id == alert.assigned_to_user_id))
        if alert.assigned_to_user_id
        else None
    )
    comments = list(
        db.scalars(
            select(AlertComment)
            .where(AlertComment.alert_id == alert.id)
            .options(selectinload(AlertComment.author_user))
            .order_by(AlertComment.occurred_at.asc())
        ).all()
    )
    assignments = list(
        db.scalars(
            select(AlertAssignment)
            .where(AlertAssignment.alert_id == alert.id)
            .options(
                selectinload(AlertAssignment.assigned_to_user),
                selectinload(AlertAssignment.assigned_by_user),
            )
            .order_by(AlertAssignment.assigned_at.desc())
        ).all()
    )
    return AlertInstanceRead(
        id=alert.id,
        alert_code=alert.alert_code,
        rule_id=alert.rule_id,
        rule_name=rule_name,
        employee_id=alert.employee_id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip() if emp else None,
        employee_code=emp.employee_code if emp else None,
        department_id=alert.department_id,
        department_name=dept_name,
        device_id=alert.device_id,
        device_name=dev_name,
        work_session_id=alert.work_session_id,
        category=alert.category,
        title=alert.title,
        description=alert.description,
        severity=alert.severity,
        status=alert.status,
        triggered_at=alert.triggered_at,
        assigned_to_user_id=alert.assigned_to_user_id,
        assigned_to_name=assigned_name,
        acknowledged_at=alert.acknowledged_at,
        resolved_at=alert.resolved_at,
        dismissed_at=alert.dismissed_at,
        dismiss_reason=alert.dismiss_reason,
        resolution_notes=alert.resolution_notes,
        related_entity_type=alert.related_entity_type,
        related_entity_id=alert.related_entity_id,
        metadata_json=alert.metadata_json,
        comments=[
            {
                "id": c.id,
                "alert_id": c.alert_id,
                "author_user_id": c.author_user_id,
                "author_name": c.author_user.full_name if c.author_user else "System Engine",
                "action_type": c.action_type,
                "comment": c.comment,
                "occurred_at": c.occurred_at,
            }
            for c in comments
        ],
        assignments=[
            {
                "id": a.id,
                "alert_id": a.alert_id,
                "assigned_to_user_id": a.assigned_to_user_id,
                "assigned_to_name": a.assigned_to_user.full_name if a.assigned_to_user else "Unknown",
                "assigned_by_user_id": a.assigned_by_user_id,
                "assigned_by_name": a.assigned_by_user.full_name if a.assigned_by_user else "System",
                "notes": a.notes,
                "assigned_at": a.assigned_at,
            }
            for a in assignments
        ],
    )


def assert_alert_access(db: Session, scope: AccessScope, alert: AlertInstance) -> None:
    if scope.is_org_wide:
        return
    if scope.user.role == UserRole.MANAGER:
        if alert.assigned_to_user_id == scope.user.id:
            return
        if alert.employee_id and scope.allowed_employee_ids and alert.employee_id in scope.allowed_employee_ids:
            return
        if alert.department_id and scope.allowed_department_ids and alert.department_id in scope.allowed_department_ids:
            return
        raise AuthorizationError("You do not have permission to access this alert.")
    if scope.self_employee_id and alert.employee_id == scope.self_employee_id:
        return
    raise AuthorizationError("You can only view your own personal alerts.")


def _assert_alert_manage_access(db: Session, scope: AccessScope, alert: AlertInstance) -> None:
    if scope.user.role == UserRole.EMPLOYEE:
        raise AuthorizationError("Only administrators or authorized managers can modify alerts.")
    assert_alert_access(db, scope, alert)


def acknowledge_alert(
    db: Session, scope: AccessScope, alert_id: uuid.UUID, notes: str | None = None
) -> AlertInstanceRead:
    alert = db.scalar(select(AlertInstance).where(AlertInstance.id == alert_id))
    if alert is None:
        raise NotFoundError("Alert not found.")
    _assert_alert_manage_access(db, scope, alert)
    now_utc = datetime.now(UTC)
    alert.status = AlertStatus.ACKNOWLEDGED
    alert.acknowledged_by_user_id = scope.user.id
    alert.acknowledged_at = now_utc
    db.add(
        AlertComment(
            alert_id=alert.id,
            author_user_id=scope.user.id,
            action_type="acknowledged",
            comment=notes or "Alert acknowledged for investigation.",
            occurred_at=now_utc,
        )
    )
    db.commit()
    db.refresh(alert)
    ws_notification_manager.push_roles_event_sync(
        {UserRole.ADMIN, UserRole.MANAGER},
        "alert_updated",
        {"alert_id": str(alert.id), "status": alert.status.value},
    )
    return to_alert_instance_read(db, alert)


def resolve_alert(
    db: Session, scope: AccessScope, alert_id: uuid.UUID, notes: str | None = None
) -> AlertInstanceRead:
    alert = db.scalar(select(AlertInstance).where(AlertInstance.id == alert_id))
    if alert is None:
        raise NotFoundError("Alert not found.")
    _assert_alert_manage_access(db, scope, alert)
    now_utc = datetime.now(UTC)
    alert.status = AlertStatus.RESOLVED
    alert.resolved_by_user_id = scope.user.id
    alert.resolved_at = now_utc
    if notes:
        alert.resolution_notes = notes
    db.add(
        AlertComment(
            alert_id=alert.id,
            author_user_id=scope.user.id,
            action_type="resolved",
            comment=notes or "Alert marked as resolved.",
            occurred_at=now_utc,
        )
    )
    db.commit()
    db.refresh(alert)
    ws_notification_manager.push_roles_event_sync(
        {UserRole.ADMIN, UserRole.MANAGER},
        "alert_updated",
        {"alert_id": str(alert.id), "status": alert.status.value},
    )
    return to_alert_instance_read(db, alert)


def dismiss_alert(
    db: Session, scope: AccessScope, alert_id: uuid.UUID, reason: str
) -> AlertInstanceRead:
    alert = db.scalar(select(AlertInstance).where(AlertInstance.id == alert_id))
    if alert is None:
        raise NotFoundError("Alert not found.")
    _assert_alert_manage_access(db, scope, alert)
    now_utc = datetime.now(UTC)
    alert.status = AlertStatus.DISMISSED
    alert.dismissed_by_user_id = scope.user.id
    alert.dismissed_at = now_utc
    alert.dismiss_reason = reason.strip()
    db.add(
        AlertComment(
            alert_id=alert.id,
            author_user_id=scope.user.id,
            action_type="dismissed",
            comment=f"Dismissed: {reason.strip()}",
            occurred_at=now_utc,
        )
    )
    db.commit()
    db.refresh(alert)
    ws_notification_manager.push_roles_event_sync(
        {UserRole.ADMIN, UserRole.MANAGER},
        "alert_updated",
        {"alert_id": str(alert.id), "status": alert.status.value},
    )
    return to_alert_instance_read(db, alert)


def assign_alert(
    db: Session,
    scope: AccessScope,
    alert_id: uuid.UUID,
    assigned_to_user_id: uuid.UUID,
    notes: str | None = None,
) -> AlertInstanceRead:
    alert = db.scalar(select(AlertInstance).where(AlertInstance.id == alert_id))
    if alert is None:
        raise NotFoundError("Alert not found.")
    _assert_alert_manage_access(db, scope, alert)
    assignee = db.scalar(
        select(User).where(User.id == assigned_to_user_id, User.is_active.is_(True))
    )
    if assignee is None or assignee.role not in (UserRole.ADMIN, UserRole.MANAGER):
        raise AppException(
            "Alerts can only be assigned to active Administrators or Managers.",
            status_code=400,
            code="INVALID_ASSIGNEE",
        )
    now_utc = datetime.now(UTC)
    alert.assigned_to_user_id = assignee.id
    if alert.status == AlertStatus.NEW:
        alert.status = AlertStatus.IN_PROGRESS
    db.add(
        AlertAssignment(
            alert_id=alert.id,
            assigned_to_user_id=assignee.id,
            assigned_by_user_id=scope.user.id,
            notes=notes,
            assigned_at=now_utc,
        )
    )
    db.add(
        AlertComment(
            alert_id=alert.id,
            author_user_id=scope.user.id,
            action_type="assigned",
            comment=f"Assigned to {assignee.full_name}" + (f" — {notes}" if notes else ""),
            occurred_at=now_utc,
        )
    )
    dispatch_notification(
        db,
        recipient_user_id=assignee.id,
        category=NotificationCategory.SYSTEM_HEALTH,
        priority=NotificationPriority.WARNING,
        title=f"Alert Assigned: {alert.alert_code}",
        message=f"You were assigned alert '{alert.title}'.",
        employee_id=alert.employee_id,
        department_id=alert.department_id,
        alert_id=alert.id,
        related_entity_type="alert",
        related_entity_id=str(alert.id),
        action_url=f"/alerts?alertId={alert.id}",
        dedup_key=f"alert_assign:{alert.id}:{assignee.id}:{int(now_utc.timestamp())}",
    )
    db.commit()
    db.refresh(alert)
    return to_alert_instance_read(db, alert)


def add_alert_comment(
    db: Session, scope: AccessScope, alert_id: uuid.UUID, comment: str
) -> AlertInstanceRead:
    alert = db.scalar(select(AlertInstance).where(AlertInstance.id == alert_id))
    if alert is None:
        raise NotFoundError("Alert not found.")
    _assert_alert_manage_access(db, scope, alert)
    now_utc = datetime.now(UTC)
    db.add(
        AlertComment(
            alert_id=alert.id,
            author_user_id=scope.user.id,
            action_type="comment",
            comment=comment.strip(),
            occurred_at=now_utc,
        )
    )
    db.commit()
    db.refresh(alert)
    return to_alert_instance_read(db, alert)


def to_rule_read(rule: AlertRule) -> AlertRuleRead:
    return AlertRuleRead(
        id=rule.id,
        name=rule.name,
        code=rule.code,
        event_category=rule.event_category,
        trigger_condition=rule.trigger_condition,
        threshold_value=rule.threshold_value,
        threshold_unit=rule.threshold_unit,
        severity=rule.severity,
        department_id=rule.department_id,
        department_name=rule.department.name if rule.department else None,
        employee_ids=[str(x) for x in (rule.employee_ids_json or [])],
        recipient_roles=[str(x) for x in (rule.recipient_roles_json or [])],
        recipient_user_ids=[str(x) for x in (rule.recipient_user_ids_json or [])],
        cooldown_minutes=rule.cooldown_minutes,
        is_enabled=rule.is_enabled,
        is_system_default=rule.is_system_default,
        created_at=rule.created_at,
        updated_at=rule.updated_at,
    )


def create_alert_rule(db: Session, payload: AlertRuleCreate) -> AlertRuleRead:
    code = (
        payload.code.strip().upper()
        if payload.code
        else f"RULE_{payload.event_category.value.upper()}_{uuid.uuid4().hex[:5].upper()}"
    )
    if db.scalar(select(AlertRule.id).where(AlertRule.code == code)) is not None:
        raise AppException("Alert rule code already exists.", status_code=409, code="DUPLICATE_RULE")
    rule = AlertRule(
        name=payload.name.strip(),
        code=code,
        event_category=payload.event_category,
        trigger_condition=payload.trigger_condition.strip(),
        threshold_value=payload.threshold_value,
        threshold_unit=payload.threshold_unit,
        severity=payload.severity,
        department_id=payload.department_id,
        employee_ids_json=[str(x) for x in payload.employee_ids] if payload.employee_ids else None,
        recipient_roles_json=payload.recipient_roles,
        recipient_user_ids_json=[str(x) for x in payload.recipient_user_ids]
        if payload.recipient_user_ids
        else None,
        cooldown_minutes=payload.cooldown_minutes,
        is_enabled=payload.is_enabled,
        is_system_default=False,
    )
    db.add(rule)
    db.commit()
    rule = db.scalar(
        select(AlertRule).where(AlertRule.id == rule.id).options(selectinload(AlertRule.department))
    )
    return to_rule_read(rule)  # type: ignore[arg-type]


def update_alert_rule(
    db: Session, rule_id: uuid.UUID, payload: AlertRuleUpdate
) -> AlertRuleRead:
    rule = db.scalar(
        select(AlertRule).where(AlertRule.id == rule_id).options(selectinload(AlertRule.department))
    )
    if rule is None:
        raise NotFoundError("Alert rule not found.")
    for field in (
        "name",
        "trigger_condition",
        "threshold_value",
        "threshold_unit",
        "severity",
        "department_id",
        "cooldown_minutes",
        "is_enabled",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(rule, field, val)
    if payload.employee_ids is not None:
        rule.employee_ids_json = [str(x) for x in payload.employee_ids]
    if payload.recipient_roles is not None:
        rule.recipient_roles_json = payload.recipient_roles
    if payload.recipient_user_ids is not None:
        rule.recipient_user_ids_json = [str(x) for x in payload.recipient_user_ids]
    db.commit()
    rule = db.scalar(
        select(AlertRule).where(AlertRule.id == rule.id).options(selectinload(AlertRule.department))
    )
    return to_rule_read(rule)  # type: ignore[arg-type]


def delete_alert_rule(db: Session, rule_id: uuid.UUID) -> None:
    rule = db.scalar(select(AlertRule).where(AlertRule.id == rule_id))
    if rule is None:
        raise NotFoundError("Alert rule not found.")
    if rule.is_system_default:
        raise AppException(
            "System default alert rules cannot be deleted; disable them instead.",
            status_code=400,
            code="SYSTEM_RULE_PROTECTED",
        )
    linked_alerts = db.scalar(
        select(func.count()).select_from(AlertInstance).where(AlertInstance.rule_id == rule.id)
    )
    if linked_alerts and int(linked_alerts) > 0:
        raise AppException(
            "Alert rule has triggered historical alerts; deactivate it instead of deleting.",
            status_code=409,
            code="RULE_IN_USE",
        )
    db.delete(rule)
    db.commit()


def send_test_email(
    db: Session, recipient_email: str, template_code: str | None = None
) -> tuple[bool, NotificationDeliveryRead]:
    ensure_default_notification_templates(db)
    tpl = db.scalar(
        select(NotificationTemplate).where(
            NotificationTemplate.code == (template_code or "account_security_notification")
        )
    )
    now_utc = datetime.now(UTC)
    ctx = {
        "recipient_name": recipient_email,
        "title": "Workforce360 SMTP Delivery Verification",
        "message": "This is a live configuration check sent by Workforce360 Notification Center.",
        "action_url": "/notifications",
    }
    subj = _render_template_str(tpl.subject_template, ctx) if tpl else "[Workforce360] Test Email"
    txt = _render_template_str(tpl.text_body_template, ctx) if tpl else ctx["message"]
    htm = _render_template_str(tpl.html_body_template, ctx) if tpl else f"<p>{ctx['message']}</p>"
    email_status, err_msg, resp_msg = _send_smtp_email_message(
        recipient_email=recipient_email, subject=subj, text_body=txt, html_body=htm
    )
    rec = NotificationDelivery(
        template_id=tpl.id if tpl else None,
        recipient_email=recipient_email,
        channel=DeliveryChannel.EMAIL,
        status=email_status,
        attempt_count=1,
        max_attempts=3,
        subject=subj[:240],
        last_error=err_msg,
        provider_response=resp_msg,
        sent_at=now_utc if email_status == ChannelDeliveryStatus.DELIVERED else None,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return _smtp_is_configured(), NotificationDeliveryRead.model_validate(rec, from_attributes=True)


def retry_email_delivery(db: Session, delivery_id: uuid.UUID) -> NotificationDeliveryRead:
    rec = db.scalar(select(NotificationDelivery).where(NotificationDelivery.id == delivery_id))
    if rec is None:
        raise NotFoundError("Delivery record not found.")
    if rec.channel != DeliveryChannel.EMAIL or not rec.recipient_email:
        raise AppException("Only email deliveries with a recipient address can be retried.", status_code=400)
    if rec.attempt_count >= rec.max_attempts:
        raise AppException("Maximum retry attempts reached.", status_code=400)

    notif = (
        db.scalar(select(AppNotification).where(AppNotification.id == rec.notification_id))
        if rec.notification_id
        else None
    )
    subject = rec.subject or (notif.title if notif else "[Workforce360] Retry Notification")
    body = notif.message if notif else "Workforce360 Notification Retry"
    now_utc = datetime.now(UTC)
    email_status, err_msg, resp_msg = _send_smtp_email_message(
        recipient_email=rec.recipient_email,
        subject=subject,
        text_body=body,
        html_body=f"<p>{html.escape(body)}</p>",
    )
    rec.attempt_count += 1
    rec.status = email_status
    rec.last_error = err_msg
    rec.provider_response = resp_msg
    rec.sent_at = now_utc if email_status == ChannelDeliveryStatus.DELIVERED else rec.sent_at
    rec.next_retry_at = (
        now_utc + timedelta(minutes=15)
        if email_status == ChannelDeliveryStatus.FAILED and rec.attempt_count < rec.max_attempts
        else None
    )
    db.commit()
    db.refresh(rec)
    return NotificationDeliveryRead.model_validate(rec, from_attributes=True)


def resolve_analytics_dates(
    date_range: str, start_date: date | None, end_date: date | None
) -> tuple[datetime, datetime]:
    today = datetime.now(UTC).date()
    if date_range == "today":
        s, e = today, today
    elif date_range == "7d":
        s, e = today - timedelta(days=6), today
    elif date_range == "custom" and start_date and end_date:
        s, e = start_date, end_date
    else:
        s, e = today - timedelta(days=29), today
    return (
        datetime.combine(s, datetime.min.time(), tzinfo=UTC),
        datetime.combine(e, datetime.max.time(), tzinfo=UTC),
    )


def get_notification_dashboard_analytics(
    db: Session,
    scope: AccessScope,
    *,
    date_range: str = "30d",
    start_date: date | None = None,
    end_date: date | None = None,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
) -> NotificationDashboardAnalytics:
    win_start, win_end = resolve_analytics_dates(date_range, start_date, end_date)
    notif_stmt = select(AppNotification).where(
        AppNotification.is_deleted.is_(False),
        AppNotification.created_at >= win_start,
        AppNotification.created_at <= win_end,
    )
    alert_stmt = (
        select(AlertInstance)
        .options(selectinload(AlertInstance.department))
        .where(
            AlertInstance.triggered_at >= win_start,
            AlertInstance.triggered_at <= win_end,
        )
    )
    if scope.user.role == UserRole.EMPLOYEE:
        notif_stmt = notif_stmt.where(AppNotification.recipient_user_id == scope.user.id)
        if scope.self_employee_id:
            alert_stmt = alert_stmt.where(AlertInstance.employee_id == scope.self_employee_id)
        else:
            alert_stmt = alert_stmt.where(AlertInstance.id.is_(None))
    elif not scope.is_org_wide:
        if scope.allowed_department_ids:
            notif_stmt = notif_stmt.where(
                or_(
                    AppNotification.recipient_user_id == scope.user.id,
                    AppNotification.department_id.in_(scope.allowed_department_ids),
                )
            )
            alert_stmt = alert_stmt.where(AlertInstance.department_id.in_(scope.allowed_department_ids))
        else:
            notif_stmt = notif_stmt.where(AppNotification.recipient_user_id == scope.user.id)
            alert_stmt = alert_stmt.where(AlertInstance.assigned_to_user_id == scope.user.id)

    if department_id is not None:
        notif_stmt = notif_stmt.where(AppNotification.department_id == department_id)
        alert_stmt = alert_stmt.where(AlertInstance.department_id == department_id)
    if employee_id is not None:
        notif_stmt = notif_stmt.where(AppNotification.employee_id == employee_id)
        alert_stmt = alert_stmt.where(AlertInstance.employee_id == employee_id)

    notifs = list(db.scalars(notif_stmt).all())
    alerts = list(db.scalars(alert_stmt).all())

    today_start = datetime.combine(datetime.now(UTC).date(), datetime.min.time(), tzinfo=UTC)
    delivered_today = sum(
        1 for n in notifs if _ensure_utc(n.created_at) and _ensure_utc(n.created_at) >= today_start  # type: ignore[operator]
    )

    daily_map: dict[str, dict[str, Any]] = {}
    s_d, e_d = win_start.date(), win_end.date()
    span = min(45, (e_d - s_d).days + 1)
    for idx in range(span):
        d = s_d + timedelta(days=idx)
        iso = d.isoformat()
        daily_map[iso] = {"date": iso, "label": d.strftime("%b %d"), "notifications": 0, "alerts": 0}
    for n in notifs:
        iso = n.created_at.date().isoformat()
        if iso in daily_map:
            daily_map[iso]["notifications"] += 1
    for a in alerts:
        iso = a.triggered_at.date().isoformat()
        if iso in daily_map:
            daily_map[iso]["alerts"] += 1

    cat_counts: dict[str, int] = {}
    prio_counts: dict[str, int] = {"critical": 0, "warning": 0, "info": 0}
    for n in notifs:
        cat_counts[n.category.value] = cat_counts.get(n.category.value, 0) + 1
        prio_counts[n.priority.value] = prio_counts.get(n.priority.value, 0) + 1

    dept_counts: dict[str, int] = {}
    freq_alert_counts: dict[str, int] = {}
    for a in alerts:
        dname = a.department.name if a.department else "Organization"
        dept_counts[dname] = dept_counts.get(dname, 0) + 1
        freq_alert_counts[a.category.value] = freq_alert_counts.get(a.category.value, 0) + 1

    return NotificationDashboardAnalytics(
        total_notifications=len(notifs),
        unread_notifications=sum(1 for n in notifs if not n.is_read),
        critical_alerts=sum(1 for a in alerts if a.severity == AlertSeverity.CRITICAL),
        pending_alerts=sum(
            1
            for a in alerts
            if a.status in {AlertStatus.NEW, AlertStatus.ACKNOWLEDGED, AlertStatus.IN_PROGRESS}
        ),
        resolved_alerts=sum(
            1 for a in alerts if a.status in {AlertStatus.RESOLVED, AlertStatus.DISMISSED}
        ),
        notifications_delivered_today=delivered_today,
        daily_trends=list(daily_map.values()),
        category_distribution=[
            {"category": k, "count": v}
            for k, v in sorted(cat_counts.items(), key=lambda x: -x[1])[:10]
        ],
        priority_distribution=[
            {"priority": "critical", "count": prio_counts["critical"]},
            {"priority": "warning", "count": prio_counts["warning"]},
            {"priority": "info", "count": prio_counts["info"]},
        ],
        department_distribution=[
            {"department": k, "count": v}
            for k, v in sorted(dept_counts.items(), key=lambda x: -x[1])
        ],
        frequent_alert_types=[
            {"category": k, "count": v}
            for k, v in sorted(freq_alert_counts.items(), key=lambda x: -x[1])[:8]
        ],
    )
