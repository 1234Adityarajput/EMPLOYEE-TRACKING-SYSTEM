"""Add Phase 10 analytics rules, generated reports, scheduled reports, deliveries, audit logs, and performance indexes.

Revision ID: 0009_analytics_and_reporting
Revises: 0008_tasks_projects_notifications
Create Date: 2026-12-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0009_analytics_and_reporting"
down_revision: str | None = "0008_tasks_projects_notifications"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "productivity_rule_configs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False, server_default="Organization Default"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("include_unclassified_in_denominator", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("exclude_idle_from_working_time", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("exclude_breaks_from_working_time", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("min_session_seconds_for_validity", sa.Integer(), nullable=False, server_default="60"),
        sa.Column("default_daily_target_hours", sa.Float(), nullable=False, server_default="8.0"),
        sa.Column("updated_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["updated_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_productivity_rule_configs_is_active"), "productivity_rule_configs", ["is_active"], unique=False)

    report_category_enum = sa.Enum(
        "working_hours",
        "attendance",
        "active_idle",
        "break_management",
        "application_usage",
        "website_usage",
        "productivity_analytics",
        "task_performance",
        "project_performance",
        "department_analytics",
        name="scheduled_report_category",
        native_enum=False,
    )
    report_format_enum = sa.Enum("pdf", "xlsx", "csv", name="scheduled_report_format", native_enum=False)
    schedule_freq_enum = sa.Enum("daily", "weekly", "monthly", name="schedule_frequency", native_enum=False)

    op.create_table(
        "scheduled_reports",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("report_name", sa.String(length=180), nullable=False),
        sa.Column("report_category", report_category_enum, nullable=False),
        sa.Column("date_range_rule", sa.String(length=40), nullable=False, server_default="last_7_days"),
        sa.Column("frequency", schedule_freq_enum, nullable=False),
        sa.Column("export_format", report_format_enum, nullable=False, server_default="pdf"),
        sa.Column("recipients", sa.JSON(), nullable=False),
        sa.Column("filters_json", sa.JSON(), nullable=True),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("next_run_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_run_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_delivery_status", sa.String(length=60), nullable=True),
        sa.Column("last_report_id", sa.Uuid(), nullable=True),
        sa.Column("created_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_scheduled_reports_report_category"), "scheduled_reports", ["report_category"], unique=False)
    op.create_index(op.f("ix_scheduled_reports_frequency"), "scheduled_reports", ["frequency"], unique=False)
    op.create_index(op.f("ix_scheduled_reports_is_enabled"), "scheduled_reports", ["is_enabled"], unique=False)
    op.create_index(op.f("ix_scheduled_reports_next_run_at"), "scheduled_reports", ["next_run_at"], unique=False)
    op.create_index(op.f("ix_scheduled_reports_created_by_user_id"), "scheduled_reports", ["created_by_user_id"], unique=False)

    op.create_table(
        "generated_reports",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("report_name", sa.String(length=180), nullable=False),
        sa.Column(
            "report_category",
            sa.Enum(
                "working_hours",
                "attendance",
                "active_idle",
                "break_management",
                "application_usage",
                "website_usage",
                "productivity_analytics",
                "task_performance",
                "project_performance",
                "department_analytics",
                name="generated_report_category",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column(
            "file_format",
            sa.Enum("pdf", "xlsx", "csv", name="generated_report_format", native_enum=False),
            nullable=False,
        ),
        sa.Column("date_range_preset", sa.String(length=40), nullable=False, server_default="30d"),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("filters_json", sa.JSON(), nullable=True),
        sa.Column("summary_json", sa.JSON(), nullable=True),
        sa.Column("storage_key", sa.String(length=500), nullable=True),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "status",
            sa.Enum("pending", "completed", "failed", name="generated_report_status", native_enum=False),
            nullable=False,
            server_default="completed",
        ),
        sa.Column("error_message", sa.String(length=500), nullable=True),
        sa.Column("generated_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("generated_by_name", sa.String(length=150), nullable=False),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("scheduled_report_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["generated_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["scheduled_report_id"], ["scheduled_reports.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_generated_reports_report_category"), "generated_reports", ["report_category"], unique=False)
    op.create_index(op.f("ix_generated_reports_start_date"), "generated_reports", ["start_date"], unique=False)
    op.create_index(op.f("ix_generated_reports_end_date"), "generated_reports", ["end_date"], unique=False)
    op.create_index(op.f("ix_generated_reports_status"), "generated_reports", ["status"], unique=False)
    op.create_index(op.f("ix_generated_reports_generated_by_user_id"), "generated_reports", ["generated_by_user_id"], unique=False)
    op.create_index(op.f("ix_generated_reports_generated_at"), "generated_reports", ["generated_at"], unique=False)
    op.create_index(op.f("ix_generated_reports_scheduled_report_id"), "generated_reports", ["scheduled_report_id"], unique=False)
    op.create_index("ix_generated_reports_user_date", "generated_reports", ["generated_by_user_id", "generated_at"], unique=False)
    op.create_index("ix_generated_reports_cat_date", "generated_reports", ["report_category", "generated_at"], unique=False)

    op.create_table(
        "report_deliveries",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("scheduled_report_id", sa.Uuid(), nullable=False),
        sa.Column("generated_report_id", sa.Uuid(), nullable=True),
        sa.Column("recipients", sa.JSON(), nullable=False),
        sa.Column(
            "status",
            sa.Enum("pending", "sent", "failed", "unconfigured", name="report_delivery_status", native_enum=False),
            nullable=False,
        ),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("attempted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["generated_report_id"], ["generated_reports.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["scheduled_report_id"], ["scheduled_reports.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_report_deliveries_scheduled_report_id"), "report_deliveries", ["scheduled_report_id"], unique=False)
    op.create_index(op.f("ix_report_deliveries_generated_report_id"), "report_deliveries", ["generated_report_id"], unique=False)
    op.create_index(op.f("ix_report_deliveries_status"), "report_deliveries", ["status"], unique=False)
    op.create_index(op.f("ix_report_deliveries_attempted_at"), "report_deliveries", ["attempted_at"], unique=False)

    op.create_table(
        "report_audit_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("report_id", sa.Uuid(), nullable=True),
        sa.Column("scheduled_report_id", sa.Uuid(), nullable=True),
        sa.Column("actor_user_id", sa.Uuid(), nullable=True),
        sa.Column("actor_email", sa.String(length=255), nullable=True),
        sa.Column("action", sa.String(length=60), nullable=False),
        sa.Column("details", sa.String(length=400), nullable=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["report_id"], ["generated_reports.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["scheduled_report_id"], ["scheduled_reports.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_report_audit_logs_report_id"), "report_audit_logs", ["report_id"], unique=False)
    op.create_index(op.f("ix_report_audit_logs_scheduled_report_id"), "report_audit_logs", ["scheduled_report_id"], unique=False)
    op.create_index(op.f("ix_report_audit_logs_actor_user_id"), "report_audit_logs", ["actor_user_id"], unique=False)
    op.create_index(op.f("ix_report_audit_logs_action"), "report_audit_logs", ["action"], unique=False)
    op.create_index(op.f("ix_report_audit_logs_occurred_at"), "report_audit_logs", ["occurred_at"], unique=False)

    # Composite analytics performance indexes on existing telemetry/task tables
    op.create_index("ix_work_sessions_emp_started", "work_sessions", ["employee_id", "started_at"], unique=False)
    op.create_index("ix_activity_events_emp_occurred", "activity_events", ["employee_id", "occurred_at"], unique=False)
    op.create_index("ix_work_breaks_emp_started", "work_breaks", ["employee_id", "started_at"], unique=False)
    op.create_index("ix_app_usage_emp_started", "application_usage_logs", ["employee_id", "started_at"], unique=False)
    op.create_index("ix_web_usage_emp_started", "website_usage_logs", ["employee_id", "started_at"], unique=False)
    op.create_index("ix_tasks_emp_due", "tasks", ["assigned_employee_id", "due_date"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_tasks_emp_due", table_name="tasks")
    op.drop_index("ix_web_usage_emp_started", table_name="website_usage_logs")
    op.drop_index("ix_app_usage_emp_started", table_name="application_usage_logs")
    op.drop_index("ix_work_breaks_emp_started", table_name="work_breaks")
    op.drop_index("ix_activity_events_emp_occurred", table_name="activity_events")
    op.drop_index("ix_work_sessions_emp_started", table_name="work_sessions")

    op.drop_table("report_audit_logs")
    op.drop_table("report_deliveries")
    op.drop_table("generated_reports")
    op.drop_table("scheduled_reports")
    op.drop_table("productivity_rule_configs")
