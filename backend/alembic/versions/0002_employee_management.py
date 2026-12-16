"""Add departments, employees, employee_work_configurations, and employee_devices.

Revision ID: 0002_employee_management
Revises: 0001_initial_foundation
Create Date: 2026-12-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002_employee_management"
down_revision: str | None = "0001_initial_foundation"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "departments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("head_name", sa.String(length=150), nullable=True),
        sa.Column(
            "status",
            sa.Enum("active", "inactive", name="department_status", native_enum=False),
            nullable=False,
        ),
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
        sa.PrimaryKeyConstraint("id", name=op.f("pk_departments")),
    )
    op.create_index(op.f("ix_departments_name"), "departments", ["name"], unique=True)

    op.create_table(
        "employees",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("department_id", sa.Uuid(), nullable=False),
        sa.Column("employee_code", sa.String(length=40), nullable=False),
        sa.Column("first_name", sa.String(length=80), nullable=False),
        sa.Column("last_name", sa.String(length=80), nullable=False),
        sa.Column("profile_photo_url", sa.String(length=512), nullable=True),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("phone_number", sa.String(length=40), nullable=True),
        sa.Column("designation", sa.String(length=120), nullable=False),
        sa.Column(
            "employment_type",
            sa.Enum(
                "full_time",
                "part_time",
                "contract",
                "intern",
                name="employment_type",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("reporting_manager_id", sa.Uuid(), nullable=True),
        sa.Column("reporting_manager_name", sa.String(length=150), nullable=True),
        sa.Column("joining_date", sa.Date(), nullable=False),
        sa.Column(
            "work_location",
            sa.Enum("remote", "hybrid", "onsite", name="work_location", native_enum=False),
            nullable=False,
        ),
        sa.Column(
            "employment_status",
            sa.Enum(
                "active",
                "probation",
                "on_leave",
                "inactive",
                name="employment_status",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("login_email", sa.String(length=255), nullable=False),
        sa.Column("is_account_active", sa.Boolean(), nullable=False),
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
            name=op.f("fk_employees_department_id_departments"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["reporting_manager_id"],
            ["employees.id"],
            name=op.f("fk_employees_reporting_manager_id_employees"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_employees_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_employees")),
        sa.UniqueConstraint("user_id", name=op.f("uq_employees_user_id")),
    )
    op.create_index(
        op.f("ix_employees_department_id"), "employees", ["department_id"], unique=False
    )
    op.create_index(op.f("ix_employees_email"), "employees", ["email"], unique=True)
    op.create_index(
        op.f("ix_employees_employee_code"), "employees", ["employee_code"], unique=True
    )
    op.create_index(
        op.f("ix_employees_login_email"), "employees", ["login_email"], unique=True
    )

    op.create_table(
        "employee_work_configurations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("work_schedule", sa.String(length=100), nullable=False),
        sa.Column("daily_working_hours", sa.Float(), nullable=False),
        sa.Column("timezone", sa.String(length=64), nullable=False),
        sa.Column(
            "tracking_policy",
            sa.Enum(
                "standard",
                "strict_wfh",
                "flexible",
                "disabled",
                name="tracking_policy",
                native_enum=False,
            ),
            nullable=False,
        ),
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
            name=op.f("fk_employee_work_configurations_employee_id_employees"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_employee_work_configurations")),
    )
    op.create_index(
        op.f("ix_employee_work_configurations_employee_id"),
        "employee_work_configurations",
        ["employee_id"],
        unique=True,
    )

    op.create_table(
        "employee_devices",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("device_name", sa.String(length=150), nullable=False),
        sa.Column("device_identifier", sa.String(length=128), nullable=False),
        sa.Column("os_name", sa.String(length=80), nullable=False),
        sa.Column("os_version", sa.String(length=80), nullable=True),
        sa.Column("agent_version", sa.String(length=40), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "connection_status",
            sa.Enum(
                "connected",
                "idle",
                "offline",
                name="employee_device_connection_status",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column(
            "registration_status",
            sa.Enum(
                "active",
                "pending",
                "revoked",
                name="employee_device_registration_status",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("is_demo", sa.Boolean(), nullable=False),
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
            name=op.f("fk_employee_devices_employee_id_employees"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_employee_devices")),
    )
    op.create_index(
        op.f("ix_employee_devices_device_identifier"),
        "employee_devices",
        ["device_identifier"],
        unique=True,
    )
    op.create_index(
        op.f("ix_employee_devices_employee_id"),
        "employee_devices",
        ["employee_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_employee_devices_employee_id"), table_name="employee_devices")
    op.drop_index(op.f("ix_employee_devices_device_identifier"), table_name="employee_devices")
    op.drop_table("employee_devices")
    op.drop_index(
        op.f("ix_employee_work_configurations_employee_id"),
        table_name="employee_work_configurations",
    )
    op.drop_table("employee_work_configurations")
    op.drop_index(op.f("ix_employees_login_email"), table_name="employees")
    op.drop_index(op.f("ix_employees_employee_code"), table_name="employees")
    op.drop_index(op.f("ix_employees_email"), table_name="employees")
    op.drop_index(op.f("ix_employees_department_id"), table_name="employees")
    op.drop_table("employees")
    op.drop_index(op.f("ix_departments_name"), table_name="departments")
    op.drop_table("departments")
