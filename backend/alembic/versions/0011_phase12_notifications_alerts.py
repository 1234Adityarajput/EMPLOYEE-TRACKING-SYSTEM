"""Add Phase 12 notifications, alert rules, alert instances, templates, preferences, and delivery history.

Revision ID: 0011_phase12_notifications_alerts
Revises: 0010_phase11_attendance_leave
Create Date: 2026-12-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0011_phase12_notifications_alerts"
down_revision: str | None = "0010_phase11_attendance_leave"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. Extend app_notifications with Phase 12 routing/priority/action metadata
    with op.batch_alter_table("app_notifications") as batch_op:
        batch_op.add_column(
            sa.Column("priority", sa.String(length=20), nullable=False, server_default="info")
        )
        batch_op.add_column(sa.Column("department_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("related_entity_type", sa.String(length=60), nullable=True))
        batch_op.add_column(sa.Column("related_entity_id", sa.String(length=64), nullable=True))
        batch_op.add_column(sa.Column("action_url", sa.String(length=300), nullable=True))
        batch_op.add_column(
            sa.Column("is_mandatory", sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch_op.add_column(
            sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch_op.add_column(sa.Column("metadata_json", sa.JSON(), nullable=True))
        batch_op.create_index("ix_app_notifications_priority", ["priority"])
        batch_op.create_index("ix_app_notifications_department_id", ["department_id"])
        batch_op.create_index("ix_app_notifications_is_deleted", ["is_deleted"])
        batch_op.create_foreign_key(
            "fk_app_notifications_department_id",
            "departments",
            ["department_id"],
            ["id"],
            ondelete="SET NULL",
        )

    # 2. notification_recipients
    op.create_table(
        "notification_recipients",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("notification_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["notification_id"], ["app_notifications.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("notification_id", "user_id", name="uq_notif_recipient_user"),
    )
    op.create_index("ix_notification_recipients_notification_id", "notification_recipients", ["notification_id"])
    op.create_index("ix_notification_recipients_user_id", "notification_recipients", ["user_id"])
    op.create_index("ix_notification_recipients_is_read", "notification_recipients", ["is_read"])

    # 3. notification_preferences
    op.create_table(
        "notification_preferences",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("in_app_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("email_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("frequency", sa.String(length=32), nullable=False, server_default="instant"),
        sa.Column("quiet_hours_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("quiet_hours_start", sa.String(length=8), nullable=True),
        sa.Column("quiet_hours_end", sa.String(length=8), nullable=True),
        sa.Column("muted_categories_json", sa.JSON(), nullable=True),
        sa.Column("critical_alerts_override", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("task_event_config_json", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", name="uq_notif_pref_user"),
    )
    op.create_index("ix_notification_preferences_user_id", "notification_preferences", ["user_id"])

    # 4. alert_rules
    op.create_table(
        "alert_rules",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("code", sa.String(length=64), nullable=False),
        sa.Column("event_category", sa.String(length=64), nullable=False),
        sa.Column("trigger_condition", sa.String(length=240), nullable=False),
        sa.Column("threshold_value", sa.Float(), nullable=False, server_default="15"),
        sa.Column("threshold_unit", sa.String(length=24), nullable=False, server_default="minutes"),
        sa.Column("severity", sa.String(length=20), nullable=False, server_default="warning"),
        sa.Column("department_id", sa.Uuid(), nullable=True),
        sa.Column("employee_ids_json", sa.JSON(), nullable=True),
        sa.Column("recipient_roles_json", sa.JSON(), nullable=True),
        sa.Column("recipient_user_ids_json", sa.JSON(), nullable=True),
        sa.Column("cooldown_minutes", sa.Integer(), nullable=False, server_default="60"),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_system_default", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["department_id"], ["departments.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.create_index("ix_alert_rules_code", "alert_rules", ["code"])
    op.create_index("ix_alert_rules_event_category", "alert_rules", ["event_category"])
    op.create_index("ix_alert_rules_department_id", "alert_rules", ["department_id"])
    op.create_index("ix_alert_rules_is_enabled", "alert_rules", ["is_enabled"])

    # 5. alert_instances
    op.create_table(
        "alert_instances",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("alert_code", sa.String(length=32), nullable=False),
        sa.Column("rule_id", sa.Uuid(), nullable=True),
        sa.Column("employee_id", sa.Uuid(), nullable=True),
        sa.Column("department_id", sa.Uuid(), nullable=True),
        sa.Column("device_id", sa.Uuid(), nullable=True),
        sa.Column("work_session_id", sa.Uuid(), nullable=True),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("severity", sa.String(length=20), nullable=False, server_default="warning"),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="new"),
        sa.Column("triggered_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("assigned_to_user_id", sa.Uuid(), nullable=True),
        sa.Column("acknowledged_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resolved_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("dismissed_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("dismissed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("dismiss_reason", sa.Text(), nullable=True),
        sa.Column("resolution_notes", sa.Text(), nullable=True),
        sa.Column("related_entity_type", sa.String(length=60), nullable=True),
        sa.Column("related_entity_id", sa.String(length=64), nullable=True),
        sa.Column("dedup_key", sa.String(length=180), nullable=True),
        sa.Column("metadata_json", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["acknowledged_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["assigned_to_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["department_id"], ["departments.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["device_id"], ["employee_devices.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["dismissed_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["resolved_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["rule_id"], ["alert_rules.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["work_session_id"], ["work_sessions.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("alert_code"),
        sa.UniqueConstraint("dedup_key"),
    )
    op.create_index("ix_alert_instances_alert_code", "alert_instances", ["alert_code"])
    op.create_index("ix_alert_instances_rule_id", "alert_instances", ["rule_id"])
    op.create_index("ix_alert_instances_employee_id", "alert_instances", ["employee_id"])
    op.create_index("ix_alert_instances_department_id", "alert_instances", ["department_id"])
    op.create_index("ix_alert_instances_category", "alert_instances", ["category"])
    op.create_index("ix_alert_instances_severity", "alert_instances", ["severity"])
    op.create_index("ix_alert_instances_status", "alert_instances", ["status"])
    op.create_index("ix_alert_instances_triggered_at", "alert_instances", ["triggered_at"])
    op.create_index("ix_alert_instances_assigned_to_user_id", "alert_instances", ["assigned_to_user_id"])

    # 6. alert_assignments
    op.create_table(
        "alert_assignments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("alert_id", sa.Uuid(), nullable=False),
        sa.Column("assigned_to_user_id", sa.Uuid(), nullable=False),
        sa.Column("assigned_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("assigned_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["alert_id"], ["alert_instances.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["assigned_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["assigned_to_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_alert_assignments_alert_id", "alert_assignments", ["alert_id"])

    # 7. alert_comments
    op.create_table(
        "alert_comments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("alert_id", sa.Uuid(), nullable=False),
        sa.Column("author_user_id", sa.Uuid(), nullable=True),
        sa.Column("action_type", sa.String(length=32), nullable=False, server_default="comment"),
        sa.Column("comment", sa.Text(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["alert_id"], ["alert_instances.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["author_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_alert_comments_alert_id", "alert_comments", ["alert_id"])

    # 8. notification_templates
    op.create_table(
        "notification_templates",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("subject_template", sa.String(length=240), nullable=False),
        sa.Column("html_body_template", sa.Text(), nullable=False),
        sa.Column("text_body_template", sa.Text(), nullable=False),
        sa.Column("default_priority", sa.String(length=20), nullable=False, server_default="info"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_mandatory", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.create_index("ix_notification_templates_code", "notification_templates", ["code"])
    op.create_index("ix_notification_templates_category", "notification_templates", ["category"])

    # 9. notification_deliveries
    op.create_table(
        "notification_deliveries",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("notification_id", sa.Uuid(), nullable=True),
        sa.Column("alert_id", sa.Uuid(), nullable=True),
        sa.Column("template_id", sa.Uuid(), nullable=True),
        sa.Column("recipient_user_id", sa.Uuid(), nullable=True),
        sa.Column("recipient_email", sa.String(length=200), nullable=True),
        sa.Column("channel", sa.String(length=24), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="pending"),
        sa.Column("attempt_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="3"),
        sa.Column("subject", sa.String(length=240), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("provider_response", sa.String(length=240), nullable=True),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("next_retry_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["alert_id"], ["alert_instances.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["notification_id"], ["app_notifications.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["recipient_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["template_id"], ["notification_templates.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_notification_deliveries_notification_id", "notification_deliveries", ["notification_id"])
    op.create_index("ix_notification_deliveries_alert_id", "notification_deliveries", ["alert_id"])
    op.create_index("ix_notification_deliveries_recipient_user_id", "notification_deliveries", ["recipient_user_id"])
    op.create_index("ix_notification_deliveries_channel", "notification_deliveries", ["channel"])
    op.create_index("ix_notification_deliveries_status", "notification_deliveries", ["status"])


def downgrade() -> None:
    op.drop_table("notification_deliveries")
    op.drop_table("notification_templates")
    op.drop_table("alert_comments")
    op.drop_table("alert_assignments")
    op.drop_table("alert_instances")
    op.drop_table("alert_rules")
    op.drop_table("notification_preferences")
    op.drop_table("notification_recipients")
    with op.batch_alter_table("app_notifications") as batch_op:
        batch_op.drop_constraint("fk_app_notifications_department_id", type_="foreignkey")
        batch_op.drop_index("ix_app_notifications_is_deleted")
        batch_op.drop_index("ix_app_notifications_department_id")
        batch_op.drop_index("ix_app_notifications_priority")
        batch_op.drop_column("metadata_json")
        batch_op.drop_column("is_deleted")
        batch_op.drop_column("is_mandatory")
        batch_op.drop_column("action_url")
        batch_op.drop_column("related_entity_id")
        batch_op.drop_column("related_entity_type")
        batch_op.drop_column("department_id")
        batch_op.drop_column("priority")
