"""Add Phase 11 attendance policies, weekly offs, leave types/balances/approvals, and attendance regularizations.

Revision ID: 0010_phase11_attendance_leave
Revises: 0009_analytics_and_reporting
Create Date: 2026-12-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0010_phase11_attendance_leave"
down_revision: str | None = "0009_analytics_and_reporting"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. Create leave_types table first (referenced by leave_requests & leave_balances)
    op.create_table(
        "leave_types",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.String(length=40), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("annual_allocation", sa.Float(), nullable=False, server_default="12"),
        sa.Column("carry_forward_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("max_carry_forward_days", sa.Float(), nullable=False, server_default="0"),
        sa.Column("is_paid", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("min_duration_days", sa.Float(), nullable=False, server_default="0.5"),
        sa.Column("max_duration_days", sa.Float(), nullable=False, server_default="30"),
        sa.Column("requires_document", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column(
            "legacy_enum",
            sa.Enum("casual", "sick", "earned", "paid", "unpaid", "emergency", "other", name="leave_type_config_enum", native_enum=False),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
        sa.UniqueConstraint("name"),
    )
    op.create_index(op.f("ix_leave_types_code"), "leave_types", ["code"], unique=True)
    op.create_index(op.f("ix_leave_types_is_enabled"), "leave_types", ["is_enabled"], unique=False)

    # 2. Extend shifts, employee_shift_assignments, attendances, leave_requests
    with op.batch_alter_table("shifts") as batch_op:
        batch_op.add_column(sa.Column("shift_code", sa.String(length=32), nullable=True))
        batch_op.add_column(sa.Column("is_flexible", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch_op.add_column(sa.Column("weekly_off_days", sa.JSON(), nullable=False, server_default='["sat", "sun"]'))
        batch_op.add_column(sa.Column("department_id", sa.Uuid(), nullable=True))
        batch_op.create_index(op.f("ix_shifts_shift_code"), ["shift_code"], unique=True)
        batch_op.create_index(op.f("ix_shifts_department_id"), ["department_id"], unique=False)
        batch_op.create_foreign_key(
            op.f("fk_shifts_department_id_departments"),
            "departments",
            ["department_id"],
            ["id"],
            ondelete="SET NULL",
        )

    with op.batch_alter_table("employee_shift_assignments") as batch_op:
        batch_op.add_column(sa.Column("assigned_by_user_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("notes", sa.String(length=250), nullable=True))
        batch_op.create_foreign_key(
            op.f("fk_employee_shift_assignments_assigned_by_user_id_users"),
            "users",
            ["assigned_by_user_id"],
            ["id"],
            ondelete="SET NULL",
        )

    with op.batch_alter_table("attendances") as batch_op:
        batch_op.add_column(sa.Column("active_minutes", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("idle_minutes", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("early_departure_minutes", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("is_verified", sa.Boolean(), nullable=False, server_default=sa.true()))
        batch_op.add_column(sa.Column("is_regularized", sa.Boolean(), nullable=False, server_default=sa.false()))

    with op.batch_alter_table("leave_requests") as batch_op:
        batch_op.add_column(sa.Column("leave_type_config_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("is_half_day", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch_op.add_column(sa.Column("half_day_session", sa.String(length=20), nullable=True))
        batch_op.add_column(sa.Column("attachment_key", sa.String(length=500), nullable=True))
        batch_op.add_column(sa.Column("attachment_name", sa.String(length=255), nullable=True))
        batch_op.add_column(sa.Column("info_requested_message", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.create_index(op.f("ix_leave_requests_leave_type_config_id"), ["leave_type_config_id"], unique=False)
        batch_op.create_foreign_key(
            op.f("fk_leave_requests_leave_type_config_id_leave_types"),
            "leave_types",
            ["leave_type_config_id"],
            ["id"],
            ondelete="SET NULL",
        )

    # 3. Create attendance_policies
    op.create_table(
        "attendance_policies",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("department_id", sa.Uuid(), nullable=True),
        sa.Column("shift_id", sa.Uuid(), nullable=True),
        sa.Column("standard_daily_hours", sa.Float(), nullable=False, server_default="8.0"),
        sa.Column("login_grace_minutes", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("late_threshold_minutes", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("half_day_threshold_hours", sa.Float(), nullable=False, server_default="4.5"),
        sa.Column("early_logout_threshold_minutes", sa.Integer(), nullable=False, server_default="15"),
        sa.Column("overtime_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("overtime_threshold_hours", sa.Float(), nullable=False, server_default="8.5"),
        sa.Column("min_working_hours_for_present", sa.Float(), nullable=False, server_default="6.0"),
        sa.Column("weekly_off_days", sa.JSON(), nullable=False),
        sa.Column("holiday_handling", sa.String(length=40), nullable=False, server_default="exclude_from_working"),
        sa.Column("calculation_method", sa.String(length=40), nullable=False, server_default="tracked_session_time"),
        sa.Column("missing_logout_handling", sa.String(length=40), nullable=False, server_default="pending_verification"),
        sa.Column("late_login_alert_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("updated_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["department_id"], ["departments.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["shift_id"], ["shifts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["updated_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_attendance_policies_department_id"), "attendance_policies", ["department_id"], unique=False)
    op.create_index(op.f("ix_attendance_policies_shift_id"), "attendance_policies", ["shift_id"], unique=False)
    op.create_index(op.f("ix_attendance_policies_is_active"), "attendance_policies", ["is_active"], unique=False)

    # 4. Create weekly_off_configurations
    op.create_table(
        "weekly_off_configurations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("department_id", sa.Uuid(), nullable=True),
        sa.Column("employee_id", sa.Uuid(), nullable=True),
        sa.Column("weekly_off_days", sa.JSON(), nullable=False),
        sa.Column("alternate_saturdays", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("effective_from", sa.Date(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["department_id"], ["departments.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_weekly_off_configurations_department_id"), "weekly_off_configurations", ["department_id"], unique=False)
    op.create_index(op.f("ix_weekly_off_configurations_employee_id"), "weekly_off_configurations", ["employee_id"], unique=False)
    op.create_index(op.f("ix_weekly_off_configurations_is_active"), "weekly_off_configurations", ["is_active"], unique=False)

    # 5. Create leave_balances & leave_approvals
    op.create_table(
        "leave_balances",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("leave_type_id", sa.Uuid(), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("allocated_days", sa.Float(), nullable=False, server_default="0"),
        sa.Column("carried_forward_days", sa.Float(), nullable=False, server_default="0"),
        sa.Column("used_days", sa.Float(), nullable=False, server_default="0"),
        sa.Column("pending_days", sa.Float(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["leave_type_id"], ["leave_types.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("employee_id", "leave_type_id", "year", name="uq_leave_balance_emp_type_year"),
    )
    op.create_index(op.f("ix_leave_balances_employee_id"), "leave_balances", ["employee_id"], unique=False)
    op.create_index(op.f("ix_leave_balances_leave_type_id"), "leave_balances", ["leave_type_id"], unique=False)
    op.create_index(op.f("ix_leave_balances_year"), "leave_balances", ["year"], unique=False)

    op.create_table(
        "leave_approvals",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("leave_request_id", sa.Uuid(), nullable=False),
        sa.Column("actor_user_id", sa.Uuid(), nullable=True),
        sa.Column("actor_name", sa.String(length=150), nullable=False),
        sa.Column("action", sa.String(length=40), nullable=False),
        sa.Column("comments", sa.Text(), nullable=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["leave_request_id"], ["leave_requests.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_leave_approvals_leave_request_id"), "leave_approvals", ["leave_request_id"], unique=False)
    op.create_index(op.f("ix_leave_approvals_actor_user_id"), "leave_approvals", ["actor_user_id"], unique=False)
    op.create_index(op.f("ix_leave_approvals_action"), "leave_approvals", ["action"], unique=False)
    op.create_index(op.f("ix_leave_approvals_occurred_at"), "leave_approvals", ["occurred_at"], unique=False)

    # 6. Create attendance_correction_requests & attendance_audit_logs
    op.create_table(
        "attendance_correction_requests",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("attendance_id", sa.Uuid(), nullable=True),
        sa.Column("attendance_date", sa.Date(), nullable=False),
        sa.Column(
            "request_type",
            sa.Enum(
                "missing_login",
                "missing_logout",
                "incorrect_duration",
                "incorrect_status",
                "missed_break",
                "other",
                name="correction_request_type",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("requested_check_in_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("requested_check_out_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "requested_status",
            sa.Enum(
                "present",
                "absent",
                "late",
                "half_day",
                "on_leave",
                "holiday",
                "weekly_off",
                "pending_verification",
                name="correction_requested_status",
                native_enum=False,
            ),
            nullable=True,
        ),
        sa.Column("requested_break_minutes", sa.Integer(), nullable=True),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("attachment_key", sa.String(length=500), nullable=True),
        sa.Column("attachment_name", sa.String(length=255), nullable=True),
        sa.Column(
            "status",
            sa.Enum("pending", "approved", "rejected", name="correction_status", native_enum=False),
            nullable=False,
            server_default="pending",
        ),
        sa.Column("original_snapshot_json", sa.JSON(), nullable=True),
        sa.Column("corrected_snapshot_json", sa.JSON(), nullable=True),
        sa.Column("reviewed_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("reviewer_name", sa.String(length=150), nullable=True),
        sa.Column("review_comments", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["attendance_id"], ["attendances.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["reviewed_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_attendance_correction_requests_employee_id"), "attendance_correction_requests", ["employee_id"], unique=False)
    op.create_index(op.f("ix_attendance_correction_requests_attendance_id"), "attendance_correction_requests", ["attendance_id"], unique=False)
    op.create_index(op.f("ix_attendance_correction_requests_attendance_date"), "attendance_correction_requests", ["attendance_date"], unique=False)
    op.create_index(op.f("ix_attendance_correction_requests_status"), "attendance_correction_requests", ["status"], unique=False)

    op.create_table(
        "attendance_audit_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("attendance_id", sa.Uuid(), nullable=True),
        sa.Column("correction_request_id", sa.Uuid(), nullable=True),
        sa.Column("employee_id", sa.Uuid(), nullable=True),
        sa.Column("actor_user_id", sa.Uuid(), nullable=True),
        sa.Column("actor_email", sa.String(length=255), nullable=True),
        sa.Column("action", sa.String(length=60), nullable=False),
        sa.Column("original_data_json", sa.JSON(), nullable=True),
        sa.Column("new_data_json", sa.JSON(), nullable=True),
        sa.Column("details", sa.String(length=400), nullable=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["attendance_id"], ["attendances.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["correction_request_id"], ["attendance_correction_requests.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_attendance_audit_logs_attendance_id"), "attendance_audit_logs", ["attendance_id"], unique=False)
    op.create_index(op.f("ix_attendance_audit_logs_correction_request_id"), "attendance_audit_logs", ["correction_request_id"], unique=False)
    op.create_index(op.f("ix_attendance_audit_logs_employee_id"), "attendance_audit_logs", ["employee_id"], unique=False)
    op.create_index(op.f("ix_attendance_audit_logs_actor_user_id"), "attendance_audit_logs", ["actor_user_id"], unique=False)
    op.create_index(op.f("ix_attendance_audit_logs_action"), "attendance_audit_logs", ["action"], unique=False)
    op.create_index(op.f("ix_attendance_audit_logs_occurred_at"), "attendance_audit_logs", ["occurred_at"], unique=False)


def downgrade() -> None:
    op.drop_table("attendance_audit_logs")
    op.drop_table("attendance_correction_requests")
    op.drop_table("leave_approvals")
    op.drop_table("leave_balances")
    op.drop_table("weekly_off_configurations")
    op.drop_table("attendance_policies")

    with op.batch_alter_table("leave_requests") as batch_op:
        batch_op.drop_constraint(op.f("fk_leave_requests_leave_type_config_id_leave_types"), type_="foreignkey")
        batch_op.drop_index(op.f("ix_leave_requests_leave_type_config_id"))
        batch_op.drop_column("cancelled_at")
        batch_op.drop_column("info_requested_message")
        batch_op.drop_column("attachment_name")
        batch_op.drop_column("attachment_key")
        batch_op.drop_column("half_day_session")
        batch_op.drop_column("is_half_day")
        batch_op.drop_column("leave_type_config_id")

    with op.batch_alter_table("attendances") as batch_op:
        batch_op.drop_column("is_regularized")
        batch_op.drop_column("is_verified")
        batch_op.drop_column("early_departure_minutes")
        batch_op.drop_column("idle_minutes")
        batch_op.drop_column("active_minutes")

    with op.batch_alter_table("employee_shift_assignments") as batch_op:
        batch_op.drop_constraint(op.f("fk_employee_shift_assignments_assigned_by_user_id_users"), type_="foreignkey")
        batch_op.drop_column("notes")
        batch_op.drop_column("assigned_by_user_id")

    with op.batch_alter_table("shifts") as batch_op:
        batch_op.drop_constraint(op.f("fk_shifts_department_id_departments"), type_="foreignkey")
        batch_op.drop_index(op.f("ix_shifts_department_id"))
        batch_op.drop_index(op.f("ix_shifts_shift_code"))
        batch_op.drop_column("department_id")
        batch_op.drop_column("weekly_off_days")
        batch_op.drop_column("is_flexible")
        batch_op.drop_column("shift_code")

    op.drop_table("leave_types")
