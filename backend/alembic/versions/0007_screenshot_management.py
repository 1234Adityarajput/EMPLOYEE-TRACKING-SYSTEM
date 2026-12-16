"""Add Phase 8 screenshot policies, audit logs, and metadata extensions on screenshot_records.

Revision ID: 0007_screenshot_management
Revises: 0006_app_and_website_usage
Create Date: 2026-12-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007_screenshot_management"
down_revision: str | None = "0006_app_and_website_usage"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "screenshot_policies",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("capture_interval_seconds", sa.Integer(), nullable=False, server_default="300"),
        sa.Column("image_format", sa.String(length=16), nullable=False, server_default="jpeg"),
        sa.Column("image_quality", sa.Integer(), nullable=False, server_default="75"),
        sa.Column("retention_days", sa.Integer(), nullable=False, server_default="30"),
        sa.Column("allow_privacy_pause", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("department_id", sa.Uuid(), nullable=True),
        sa.Column("employee_id", sa.Uuid(), nullable=True),
        sa.Column("work_schedule_id", sa.Uuid(), nullable=True),
        sa.Column("viewer_roles", sa.JSON(), nullable=False),
        sa.Column("effective_start_date", sa.Date(), nullable=True),
        sa.Column("effective_end_date", sa.Date(), nullable=True),
        sa.Column("updated_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["department_id"], ["departments.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["updated_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["work_schedule_id"], ["work_schedules.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_screenshot_policies_department_id"), "screenshot_policies", ["department_id"], unique=False)
    op.create_index(op.f("ix_screenshot_policies_employee_id"), "screenshot_policies", ["employee_id"], unique=False)
    op.create_index(op.f("ix_screenshot_policies_work_schedule_id"), "screenshot_policies", ["work_schedule_id"], unique=False)

    with op.batch_alter_table("screenshot_records") as batch_op:
        batch_op.add_column(sa.Column("policy_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("image_format", sa.String(length=16), nullable=False, server_default="png"))
        batch_op.add_column(sa.Column("image_width", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("image_height", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(
            sa.Column(
                "upload_status",
                sa.Enum("uploaded", "pending", "failed", name="screenshot_upload_status", native_enum=False),
                nullable=False,
                server_default="uploaded",
            )
        )
        batch_op.add_column(sa.Column("failure_reason", sa.String(length=250), nullable=True))
        batch_op.add_column(sa.Column("retention_expires_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.create_index(op.f("ix_screenshot_records_employee_device_id"), ["employee_device_id"], unique=False)
        batch_op.create_index(op.f("ix_screenshot_records_policy_id"), ["policy_id"], unique=False)
        batch_op.create_index(op.f("ix_screenshot_records_upload_status"), ["upload_status"], unique=False)
        batch_op.create_index(op.f("ix_screenshot_records_retention_expires_at"), ["retention_expires_at"], unique=False)
        batch_op.create_foreign_key(
            op.f("fk_screenshot_records_policy_id_screenshot_policies"),
            "screenshot_policies",
            ["policy_id"],
            ["id"],
            ondelete="SET NULL",
        )

    op.create_table(
        "screenshot_audit_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("screenshot_id", sa.Uuid(), nullable=True),
        sa.Column("policy_id", sa.Uuid(), nullable=True),
        sa.Column("employee_id", sa.Uuid(), nullable=True),
        sa.Column("actor_user_id", sa.Uuid(), nullable=True),
        sa.Column("actor_email", sa.String(length=255), nullable=True),
        sa.Column(
            "action",
            sa.Enum(
                "uploaded",
                "viewed",
                "downloaded",
                "deleted",
                "retention_purged",
                "policy_created",
                "policy_updated",
                "policy_deleted",
                name="screenshot_audit_action",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("details", sa.String(length=400), nullable=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["policy_id"], ["screenshot_policies.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["screenshot_id"], ["screenshot_records.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_screenshot_audit_logs_screenshot_id"), "screenshot_audit_logs", ["screenshot_id"], unique=False)
    op.create_index(op.f("ix_screenshot_audit_logs_policy_id"), "screenshot_audit_logs", ["policy_id"], unique=False)
    op.create_index(op.f("ix_screenshot_audit_logs_employee_id"), "screenshot_audit_logs", ["employee_id"], unique=False)
    op.create_index(op.f("ix_screenshot_audit_logs_actor_user_id"), "screenshot_audit_logs", ["actor_user_id"], unique=False)
    op.create_index(op.f("ix_screenshot_audit_logs_action"), "screenshot_audit_logs", ["action"], unique=False)
    op.create_index(op.f("ix_screenshot_audit_logs_occurred_at"), "screenshot_audit_logs", ["occurred_at"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_screenshot_audit_logs_occurred_at"), table_name="screenshot_audit_logs")
    op.drop_index(op.f("ix_screenshot_audit_logs_action"), table_name="screenshot_audit_logs")
    op.drop_index(op.f("ix_screenshot_audit_logs_actor_user_id"), table_name="screenshot_audit_logs")
    op.drop_index(op.f("ix_screenshot_audit_logs_employee_id"), table_name="screenshot_audit_logs")
    op.drop_index(op.f("ix_screenshot_audit_logs_policy_id"), table_name="screenshot_audit_logs")
    op.drop_index(op.f("ix_screenshot_audit_logs_screenshot_id"), table_name="screenshot_audit_logs")
    op.drop_table("screenshot_audit_logs")

    with op.batch_alter_table("screenshot_records") as batch_op:
        batch_op.drop_constraint(op.f("fk_screenshot_records_policy_id_screenshot_policies"), type_="foreignkey")
        batch_op.drop_index(op.f("ix_screenshot_records_retention_expires_at"))
        batch_op.drop_index(op.f("ix_screenshot_records_upload_status"))
        batch_op.drop_index(op.f("ix_screenshot_records_policy_id"))
        batch_op.drop_index(op.f("ix_screenshot_records_employee_device_id"))
        batch_op.drop_column("retention_expires_at")
        batch_op.drop_column("failure_reason")
        batch_op.drop_column("upload_status")
        batch_op.drop_column("image_height")
        batch_op.drop_column("image_width")
        batch_op.drop_column("image_format")
        batch_op.drop_column("policy_id")

    op.drop_index(op.f("ix_screenshot_policies_work_schedule_id"), table_name="screenshot_policies")
    op.drop_index(op.f("ix_screenshot_policies_employee_id"), table_name="screenshot_policies")
    op.drop_index(op.f("ix_screenshot_policies_department_id"), table_name="screenshot_policies")
    op.drop_table("screenshot_policies")
