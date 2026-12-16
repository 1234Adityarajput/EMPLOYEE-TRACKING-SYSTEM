"""Add attendance, work schedules, shifts, holidays, leave requests, and extend work_sessions.

Revision ID: 0003_attendance_and_schedules
Revises: 0002_employee_management
Create Date: 2026-12-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_attendance_and_schedules"
down_revision: str | None = "0002_employee_management"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("work_sessions") as batch_op:
        batch_op.add_column(sa.Column("employee_id", sa.Uuid(), nullable=True))
        batch_op.add_column(
            sa.Column(
                "break_seconds",
                sa.Integer(),
                server_default=sa.text("0"),
                nullable=False,
            )
        )
        batch_op.create_index(
            op.f("ix_work_sessions_employee_id"), ["employee_id"], unique=False
        )
        batch_op.create_foreign_key(
            op.f("fk_work_sessions_employee_id_employees"),
            "employees",
            ["employee_id"],
            ["id"],
            ondelete="SET NULL",
        )

    op.create_table(
        "work_schedules",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("working_days", sa.JSON(), nullable=False),
        sa.Column("start_time", sa.Time(), nullable=False),
        sa.Column("end_time", sa.Time(), nullable=False),
        sa.Column("daily_working_hours", sa.Float(), nullable=False),
        sa.Column("break_duration_minutes", sa.Integer(), nullable=False),
        sa.Column("grace_period_minutes", sa.Integer(), nullable=False),
        sa.Column("timezone", sa.String(length=64), nullable=False),
        sa.Column("effective_from", sa.Date(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("department_id", sa.Uuid(), nullable=True),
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
            ["department_id"],
            ["departments.id"],
            name=op.f("fk_work_schedules_department_id_departments"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_work_schedules")),
    )
    op.create_index(
        op.f("ix_work_schedules_department_id"),
        "work_schedules",
        ["department_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_work_schedules_name"), "work_schedules", ["name"], unique=True
    )

    op.create_table(
        "employee_schedule_assignments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("work_schedule_id", sa.Uuid(), nullable=False),
        sa.Column("effective_from", sa.Date(), nullable=False),
        sa.Column("effective_to", sa.Date(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False),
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
            ["employee_id"],
            ["employees.id"],
            name=op.f("fk_employee_schedule_assignments_employee_id_employees"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["work_schedule_id"],
            ["work_schedules.id"],
            name=op.f(
                "fk_employee_schedule_assignments_work_schedule_id_work_schedules"
            ),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_employee_schedule_assignments")),
    )
    op.create_index(
        op.f("ix_employee_schedule_assignments_employee_id"),
        "employee_schedule_assignments",
        ["employee_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_employee_schedule_assignments_work_schedule_id"),
        "employee_schedule_assignments",
        ["work_schedule_id"],
        unique=False,
    )

    op.create_table(
        "shifts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column(
            "shift_type",
            sa.Enum(
                "general",
                "morning",
                "evening",
                "night",
                "custom",
                name="shift_type",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("start_time", sa.Time(), nullable=False),
        sa.Column("end_time", sa.Time(), nullable=False),
        sa.Column("is_overnight", sa.Boolean(), nullable=False),
        sa.Column("break_duration_minutes", sa.Integer(), nullable=False),
        sa.Column("grace_period_minutes", sa.Integer(), nullable=False),
        sa.Column("timezone", sa.String(length=64), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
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
        sa.PrimaryKeyConstraint("id", name=op.f("pk_shifts")),
    )
    op.create_index(op.f("ix_shifts_name"), "shifts", ["name"], unique=True)

    op.create_table(
        "employee_shift_assignments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("shift_id", sa.Uuid(), nullable=False),
        sa.Column("effective_from", sa.Date(), nullable=False),
        sa.Column("effective_to", sa.Date(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False),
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
            ["employee_id"],
            ["employees.id"],
            name=op.f("fk_employee_shift_assignments_employee_id_employees"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["shift_id"],
            ["shifts.id"],
            name=op.f("fk_employee_shift_assignments_shift_id_shifts"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_employee_shift_assignments")),
    )
    op.create_index(
        op.f("ix_employee_shift_assignments_employee_id"),
        "employee_shift_assignments",
        ["employee_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_employee_shift_assignments_shift_id"),
        "employee_shift_assignments",
        ["shift_id"],
        unique=False,
    )

    op.create_table(
        "holidays",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("holiday_date", sa.Date(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column(
            "holiday_type",
            sa.Enum(
                "public",
                "company",
                "regional",
                "optional",
                name="holiday_type",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("department_id", sa.Uuid(), nullable=True),
        sa.Column("applicable_employee_ids", sa.JSON(), nullable=True),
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
            ["department_id"],
            ["departments.id"],
            name=op.f("fk_holidays_department_id_departments"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_holidays")),
    )
    op.create_index(
        op.f("ix_holidays_department_id"), "holidays", ["department_id"], unique=False
    )
    op.create_index(
        op.f("ix_holidays_holiday_date"), "holidays", ["holiday_date"], unique=False
    )

    op.create_table(
        "leave_requests",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column(
            "leave_type",
            sa.Enum(
                "casual",
                "sick",
                "paid",
                "unpaid",
                "other",
                name="leave_type",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("number_of_days", sa.Float(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("request_date", sa.Date(), nullable=False),
        sa.Column(
            "approval_status",
            sa.Enum(
                "pending",
                "approved",
                "rejected",
                name="leave_approval_status",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("admin_comments", sa.Text(), nullable=True),
        sa.Column("reviewed_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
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
            ["employee_id"],
            ["employees.id"],
            name=op.f("fk_leave_requests_employee_id_employees"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["reviewed_by_user_id"],
            ["users.id"],
            name=op.f("fk_leave_requests_reviewed_by_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_leave_requests")),
    )
    op.create_index(
        op.f("ix_leave_requests_approval_status"),
        "leave_requests",
        ["approval_status"],
        unique=False,
    )
    op.create_index(
        op.f("ix_leave_requests_employee_id"),
        "leave_requests",
        ["employee_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_leave_requests_end_date"), "leave_requests", ["end_date"], unique=False
    )
    op.create_index(
        op.f("ix_leave_requests_start_date"),
        "leave_requests",
        ["start_date"],
        unique=False,
    )

    op.create_table(
        "attendances",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("attendance_date", sa.Date(), nullable=False),
        sa.Column("check_in_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("check_out_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("total_working_minutes", sa.Integer(), nullable=False),
        sa.Column("break_duration_minutes", sa.Integer(), nullable=False),
        sa.Column("late_duration_minutes", sa.Integer(), nullable=False),
        sa.Column(
            "status",
            sa.Enum(
                "present",
                "absent",
                "late",
                "half_day",
                "on_leave",
                "holiday",
                name="attendance_status",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("schedule_name", sa.String(length=120), nullable=True),
        sa.Column("shift_name", sa.String(length=120), nullable=True),
        sa.Column("is_overnight", sa.Boolean(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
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
            ["employee_id"],
            ["employees.id"],
            name=op.f("fk_attendances_employee_id_employees"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_attendances")),
        sa.UniqueConstraint(
            "employee_id", "attendance_date", name="uq_attendances_employee_date"
        ),
    )
    op.create_index(
        op.f("ix_attendances_attendance_date"),
        "attendances",
        ["attendance_date"],
        unique=False,
    )
    op.create_index(
        op.f("ix_attendances_employee_id"),
        "attendances",
        ["employee_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_attendances_employee_id"), table_name="attendances")
    op.drop_index(op.f("ix_attendances_attendance_date"), table_name="attendances")
    op.drop_table("attendances")
    op.drop_index(op.f("ix_leave_requests_start_date"), table_name="leave_requests")
    op.drop_index(op.f("ix_leave_requests_end_date"), table_name="leave_requests")
    op.drop_index(op.f("ix_leave_requests_employee_id"), table_name="leave_requests")
    op.drop_index(
        op.f("ix_leave_requests_approval_status"), table_name="leave_requests"
    )
    op.drop_table("leave_requests")
    op.drop_index(op.f("ix_holidays_holiday_date"), table_name="holidays")
    op.drop_index(op.f("ix_holidays_department_id"), table_name="holidays")
    op.drop_table("holidays")
    op.drop_index(
        op.f("ix_employee_shift_assignments_shift_id"),
        table_name="employee_shift_assignments",
    )
    op.drop_index(
        op.f("ix_employee_shift_assignments_employee_id"),
        table_name="employee_shift_assignments",
    )
    op.drop_table("employee_shift_assignments")
    op.drop_index(op.f("ix_shifts_name"), table_name="shifts")
    op.drop_table("shifts")
    op.drop_index(
        op.f("ix_employee_schedule_assignments_work_schedule_id"),
        table_name="employee_schedule_assignments",
    )
    op.drop_index(
        op.f("ix_employee_schedule_assignments_employee_id"),
        table_name="employee_schedule_assignments",
    )
    op.drop_table("employee_schedule_assignments")
    op.drop_index(op.f("ix_work_schedules_name"), table_name="work_schedules")
    op.drop_index(op.f("ix_work_schedules_department_id"), table_name="work_schedules")
    op.drop_table("work_schedules")

    with op.batch_alter_table("work_sessions") as batch_op:
        batch_op.drop_constraint(
            op.f("fk_work_sessions_employee_id_employees"), type_="foreignkey"
        )
        batch_op.drop_index(op.f("ix_work_sessions_employee_id"))
        batch_op.drop_column("break_seconds")
        batch_op.drop_column("employee_id")
