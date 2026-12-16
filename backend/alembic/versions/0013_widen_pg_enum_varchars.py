"""Widen legacy non-native enum VARCHAR columns for extended Phase 11-14 enum values on PostgreSQL.

Revision ID: 0013_widen_pg_enum_varchars
Revises: 0012_phase13_security_admin_devices
Create Date: 2026-12-16 18:32:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "0013_widen_pg_enum_varchars"
down_revision = "0012_phase13_security_admin_devices"
branch_labels = None
depends_on = None

_COLUMNS_TO_WIDEN = [
    ("attendances", "status"),
    ("attendance_correction_requests", "status"),
    ("attendance_correction_requests", "request_type"),
    ("attendance_correction_requests", "requested_status"),
    ("employee_devices", "registration_status"),
    ("employee_devices", "connection_status"),
    ("device_heartbeats", "connection_status"),
    ("devices", "status"),
    ("leave_requests", "leave_type"),
    ("leave_requests", "approval_status"),
    ("leave_requests", "half_day_session"),
    ("leave_types", "legacy_enum"),
    ("shifts", "shift_type"),
    ("departments", "status"),
    ("holidays", "holiday_type"),
    ("projects", "priority"),
    ("projects", "status"),
    ("tasks", "priority"),
    ("tasks", "status"),
    ("task_status_history", "from_status"),
    ("task_status_history", "to_status"),
    ("screenshot_records", "upload_status"),
    ("screenshot_audit_logs", "action"),
    ("users", "role"),
    ("work_breaks", "break_type"),
    ("work_sessions", "status"),
    ("employees", "work_location"),
    ("employees", "employment_status"),
    ("employees", "employment_type"),
    ("employee_work_configurations", "tracking_policy"),
    ("employee_live_statuses", "status"),
    ("activity_events", "event_type"),
    ("app_notifications", "category"),
    ("app_notifications", "priority"),
    ("generated_reports", "file_format"),
    ("generated_reports", "status"),
    ("generated_reports", "report_category"),
    ("scheduled_reports", "export_format"),
    ("scheduled_reports", "frequency"),
    ("scheduled_reports", "report_category"),
    ("report_deliveries", "status"),
    ("classification_history", "target_type"),
    ("classification_history", "new_category"),
    ("classification_history", "previous_category"),
    ("application_classifications", "productivity"),
    ("application_usage_logs", "category"),
    ("applications", "default_productivity"),
    ("website_classifications", "productivity"),
    ("website_usage_logs", "category"),
    ("website_domains", "default_productivity"),
]


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return
    with op.get_context().autocommit_block():
        for table_name, col_name in _COLUMNS_TO_WIDEN:
            op.execute(
                sa.text(
                    f'ALTER TABLE "{table_name}" ALTER COLUMN "{col_name}" TYPE VARCHAR(48)'
                )
            )


def downgrade() -> None:
    # No-op downgrade to avoid truncating extended enum strings.
    pass
