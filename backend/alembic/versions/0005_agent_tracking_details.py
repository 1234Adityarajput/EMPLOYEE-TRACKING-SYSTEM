"""Add Phase 6 desktop agent tracking tables (work_breaks, application_usage_logs, screenshot_records) and idempotent client_event_id.

Revision ID: 0005_agent_tracking_details
Revises: 0004_live_monitoring
Create Date: 2026-12-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005_agent_tracking_details"
down_revision: str | None = "0004_live_monitoring"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("activity_events") as batch_op:
        batch_op.add_column(sa.Column("client_event_id", sa.String(length=80), nullable=True))
        batch_op.create_index(
            op.f("ix_activity_events_client_event_id"),
            ["client_event_id"],
            unique=True,
        )

    op.create_table(
        "work_breaks",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("work_session_id", sa.Uuid(), nullable=False),
        sa.Column("employee_device_id", sa.Uuid(), nullable=True),
        sa.Column(
            "break_type",
            sa.Enum("lunch", "tea", "personal", "other", name="work_break_type", native_enum=False),
            nullable=False,
        ),
        sa.Column("reason", sa.String(length=250), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("duration_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("client_event_id", sa.String(length=80), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["employee_device_id"], ["employee_devices.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["work_session_id"], ["work_sessions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_work_breaks_employee_id"), "work_breaks", ["employee_id"], unique=False)
    op.create_index(op.f("ix_work_breaks_work_session_id"), "work_breaks", ["work_session_id"], unique=False)
    op.create_index(op.f("ix_work_breaks_started_at"), "work_breaks", ["started_at"], unique=False)
    op.create_index(op.f("ix_work_breaks_client_event_id"), "work_breaks", ["client_event_id"], unique=True)

    op.create_table(
        "application_usage_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("work_session_id", sa.Uuid(), nullable=True),
        sa.Column("employee_device_id", sa.Uuid(), nullable=True),
        sa.Column("application_name", sa.String(length=150), nullable=False),
        sa.Column("executable_name", sa.String(length=150), nullable=False),
        sa.Column(
            "category",
            sa.Enum(
                "productive",
                "neutral",
                "unproductive",
                "unclassified",
                name="application_category",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("duration_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("client_event_id", sa.String(length=80), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["employee_device_id"], ["employee_devices.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["work_session_id"], ["work_sessions.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_application_usage_logs_employee_id"),
        "application_usage_logs",
        ["employee_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_application_usage_logs_work_session_id"),
        "application_usage_logs",
        ["work_session_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_application_usage_logs_application_name"),
        "application_usage_logs",
        ["application_name"],
        unique=False,
    )
    op.create_index(
        op.f("ix_application_usage_logs_started_at"),
        "application_usage_logs",
        ["started_at"],
        unique=False,
    )
    op.create_index(
        op.f("ix_application_usage_logs_client_event_id"),
        "application_usage_logs",
        ["client_event_id"],
        unique=True,
    )

    op.create_table(
        "screenshot_records",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("work_session_id", sa.Uuid(), nullable=False),
        sa.Column("employee_device_id", sa.Uuid(), nullable=True),
        sa.Column("captured_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("file_path", sa.String(length=500), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("content_type", sa.String(length=80), nullable=False),
        sa.Column("active_application", sa.String(length=150), nullable=True),
        sa.Column("is_privacy_paused", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("client_event_id", sa.String(length=80), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["employee_device_id"], ["employee_devices.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["work_session_id"], ["work_sessions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_screenshot_records_employee_id"),
        "screenshot_records",
        ["employee_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_screenshot_records_work_session_id"),
        "screenshot_records",
        ["work_session_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_screenshot_records_captured_at"),
        "screenshot_records",
        ["captured_at"],
        unique=False,
    )
    op.create_index(
        op.f("ix_screenshot_records_client_event_id"),
        "screenshot_records",
        ["client_event_id"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_screenshot_records_client_event_id"), table_name="screenshot_records")
    op.drop_index(op.f("ix_screenshot_records_captured_at"), table_name="screenshot_records")
    op.drop_index(op.f("ix_screenshot_records_work_session_id"), table_name="screenshot_records")
    op.drop_index(op.f("ix_screenshot_records_employee_id"), table_name="screenshot_records")
    op.drop_table("screenshot_records")

    op.drop_index(op.f("ix_application_usage_logs_client_event_id"), table_name="application_usage_logs")
    op.drop_index(op.f("ix_application_usage_logs_started_at"), table_name="application_usage_logs")
    op.drop_index(op.f("ix_application_usage_logs_application_name"), table_name="application_usage_logs")
    op.drop_index(op.f("ix_application_usage_logs_work_session_id"), table_name="application_usage_logs")
    op.drop_index(op.f("ix_application_usage_logs_employee_id"), table_name="application_usage_logs")
    op.drop_table("application_usage_logs")

    op.drop_index(op.f("ix_work_breaks_client_event_id"), table_name="work_breaks")
    op.drop_index(op.f("ix_work_breaks_started_at"), table_name="work_breaks")
    op.drop_index(op.f("ix_work_breaks_work_session_id"), table_name="work_breaks")
    op.drop_index(op.f("ix_work_breaks_employee_id"), table_name="work_breaks")
    op.drop_table("work_breaks")

    with op.batch_alter_table("activity_events") as batch_op:
        batch_op.drop_index(op.f("ix_activity_events_client_event_id"))
        batch_op.drop_column("client_event_id")
