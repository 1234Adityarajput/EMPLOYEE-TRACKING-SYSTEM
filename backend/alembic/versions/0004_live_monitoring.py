"""Add live monitoring tables (activity_events, device_heartbeats, employee_live_statuses) and extend work_sessions.

Revision ID: 0004_live_monitoring
Revises: 0003_attendance_and_schedules
Create Date: 2026-12-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004_live_monitoring"
down_revision: str | None = "0003_attendance_and_schedules"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("work_sessions") as batch_op:
        batch_op.alter_column("user_id", existing_type=sa.Uuid(), nullable=True)
        batch_op.add_column(sa.Column("employee_device_id", sa.Uuid(), nullable=True))
        batch_op.add_column(
            sa.Column("last_activity_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch_op.add_column(
            sa.Column("break_started_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch_op.create_index(
            op.f("ix_work_sessions_employee_device_id"),
            ["employee_device_id"],
            unique=False,
        )
        batch_op.create_foreign_key(
            op.f("fk_work_sessions_employee_device_id_employee_devices"),
            "employee_devices",
            ["employee_device_id"],
            ["id"],
            ondelete="SET NULL",
        )

    op.create_table(
        "activity_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("work_session_id", sa.Uuid(), nullable=True),
        sa.Column("employee_device_id", sa.Uuid(), nullable=True),
        sa.Column(
            "event_type",
            sa.Enum(
                "USER_ACTIVE",
                "USER_IDLE",
                "BREAK_STARTED",
                "BREAK_ENDED",
                "HEARTBEAT",
                "SESSION_STARTED",
                "SESSION_ENDED",
                "DEVICE_CONNECTED",
                "DEVICE_DISCONNECTED",
                name="activity_event_type",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("duration_seconds", sa.Integer(), nullable=False),
        sa.Column("idle_seconds", sa.Integer(), nullable=False),
        sa.Column("application_name", sa.String(length=150), nullable=True),
        sa.Column("metadata_json", sa.JSON(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["employee_device_id"],
            ["employee_devices.id"],
            name=op.f("fk_activity_events_employee_device_id_employee_devices"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["employee_id"],
            ["employees.id"],
            name=op.f("fk_activity_events_employee_id_employees"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["work_session_id"],
            ["work_sessions.id"],
            name=op.f("fk_activity_events_work_session_id_work_sessions"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_activity_events")),
    )
    op.create_index(
        op.f("ix_activity_events_employee_device_id"),
        "activity_events",
        ["employee_device_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_activity_events_employee_id"),
        "activity_events",
        ["employee_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_activity_events_event_type"),
        "activity_events",
        ["event_type"],
        unique=False,
    )
    op.create_index(
        op.f("ix_activity_events_occurred_at"),
        "activity_events",
        ["occurred_at"],
        unique=False,
    )
    op.create_index(
        op.f("ix_activity_events_work_session_id"),
        "activity_events",
        ["work_session_id"],
        unique=False,
    )

    op.create_table(
        "device_heartbeats",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_device_id", sa.Uuid(), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("work_session_id", sa.Uuid(), nullable=True),
        sa.Column("agent_version", sa.String(length=40), nullable=False),
        sa.Column(
            "connection_status",
            sa.Enum(
                "connected",
                "idle",
                "offline",
                name="heartbeat_connection_status",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("heartbeat_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["employee_device_id"],
            ["employee_devices.id"],
            name=op.f("fk_device_heartbeats_employee_device_id_employee_devices"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["employee_id"],
            ["employees.id"],
            name=op.f("fk_device_heartbeats_employee_id_employees"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["work_session_id"],
            ["work_sessions.id"],
            name=op.f("fk_device_heartbeats_work_session_id_work_sessions"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_device_heartbeats")),
    )
    op.create_index(
        op.f("ix_device_heartbeats_employee_device_id"),
        "device_heartbeats",
        ["employee_device_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_device_heartbeats_employee_id"),
        "device_heartbeats",
        ["employee_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_device_heartbeats_heartbeat_at"),
        "device_heartbeats",
        ["heartbeat_at"],
        unique=False,
    )

    op.create_table(
        "employee_live_statuses",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("current_session_id", sa.Uuid(), nullable=True),
        sa.Column("current_device_id", sa.Uuid(), nullable=True),
        sa.Column(
            "status",
            sa.Enum(
                "active",
                "idle",
                "on_break",
                "offline",
                "not_started",
                name="live_work_status",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("session_started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_activity_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_heartbeat_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("active_seconds", sa.Integer(), nullable=False),
        sa.Column("idle_seconds", sa.Integer(), nullable=False),
        sa.Column("break_seconds", sa.Integer(), nullable=False),
        sa.Column("current_application", sa.String(length=150), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["current_device_id"],
            ["employee_devices.id"],
            name=op.f("fk_employee_live_statuses_current_device_id_employee_devices"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["current_session_id"],
            ["work_sessions.id"],
            name=op.f("fk_employee_live_statuses_current_session_id_work_sessions"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["employee_id"],
            ["employees.id"],
            name=op.f("fk_employee_live_statuses_employee_id_employees"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_employee_live_statuses")),
    )
    op.create_index(
        op.f("ix_employee_live_statuses_employee_id"),
        "employee_live_statuses",
        ["employee_id"],
        unique=True,
    )
    op.create_index(
        op.f("ix_employee_live_statuses_status"),
        "employee_live_statuses",
        ["status"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_employee_live_statuses_status"), table_name="employee_live_statuses"
    )
    op.drop_index(
        op.f("ix_employee_live_statuses_employee_id"),
        table_name="employee_live_statuses",
    )
    op.drop_table("employee_live_statuses")
    op.drop_index(
        op.f("ix_device_heartbeats_heartbeat_at"), table_name="device_heartbeats"
    )
    op.drop_index(
        op.f("ix_device_heartbeats_employee_id"), table_name="device_heartbeats"
    )
    op.drop_index(
        op.f("ix_device_heartbeats_employee_device_id"),
        table_name="device_heartbeats",
    )
    op.drop_table("device_heartbeats")
    op.drop_index(
        op.f("ix_activity_events_work_session_id"), table_name="activity_events"
    )
    op.drop_index(
        op.f("ix_activity_events_occurred_at"), table_name="activity_events"
    )
    op.drop_index(
        op.f("ix_activity_events_event_type"), table_name="activity_events"
    )
    op.drop_index(
        op.f("ix_activity_events_employee_id"), table_name="activity_events"
    )
    op.drop_index(
        op.f("ix_activity_events_employee_device_id"), table_name="activity_events"
    )
    op.drop_table("activity_events")

    with op.batch_alter_table("work_sessions") as batch_op:
        batch_op.drop_constraint(
            op.f("fk_work_sessions_employee_device_id_employee_devices"),
            type_="foreignkey",
        )
        batch_op.drop_index(op.f("ix_work_sessions_employee_device_id"))
        batch_op.drop_column("break_started_at")
        batch_op.drop_column("last_activity_at")
        batch_op.drop_column("employee_device_id")
        batch_op.alter_column("user_id", existing_type=sa.Uuid(), nullable=False)
