"""Add Phase 7 application & website catalog, usage logs, classifications, and audit history.

Revision ID: 0006_app_and_website_usage
Revises: 0005_agent_tracking_details
Create Date: 2026-12-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006_app_and_website_usage"
down_revision: str | None = "0005_agent_tracking_details"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "applications",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("executable_name", sa.String(length=150), nullable=False),
        sa.Column("category_label", sa.String(length=80), nullable=False, server_default="General"),
        sa.Column(
            "default_productivity",
            sa.Enum(
                "productive",
                "neutral",
                "unproductive",
                "unclassified",
                name="application_default_productivity",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("executable_name"),
    )
    op.create_index(op.f("ix_applications_name"), "applications", ["name"], unique=False)
    op.create_index(op.f("ix_applications_executable_name"), "applications", ["executable_name"], unique=True)

    with op.batch_alter_table("application_usage_logs") as batch_op:
        batch_op.add_column(sa.Column("application_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("process_id", sa.Integer(), nullable=True))
        batch_op.add_column(
            sa.Column("is_idle_excluded", sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch_op.create_index(
            op.f("ix_application_usage_logs_application_id"),
            ["application_id"],
            unique=False,
        )
        batch_op.create_foreign_key(
            op.f("fk_application_usage_logs_application_id_applications"),
            "applications",
            ["application_id"],
            ["id"],
            ondelete="SET NULL",
        )

    op.create_table(
        "application_classifications",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("application_id", sa.Uuid(), nullable=False),
        sa.Column("executable_name", sa.String(length=150), nullable=False),
        sa.Column("application_name", sa.String(length=150), nullable=False),
        sa.Column("department_id", sa.Uuid(), nullable=True),
        sa.Column("category_label", sa.String(length=80), nullable=False, server_default="General"),
        sa.Column(
            "productivity",
            sa.Enum(
                "productive",
                "neutral",
                "unproductive",
                "unclassified",
                name="application_classification_productivity",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("updated_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["application_id"], ["applications.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["department_id"], ["departments.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["updated_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_application_classifications_application_id"), "application_classifications", ["application_id"], unique=False)
    op.create_index(op.f("ix_application_classifications_executable_name"), "application_classifications", ["executable_name"], unique=False)
    op.create_index(op.f("ix_application_classifications_department_id"), "application_classifications", ["department_id"], unique=False)
    op.create_index(op.f("ix_application_classifications_productivity"), "application_classifications", ["productivity"], unique=False)

    op.create_table(
        "website_domains",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("domain", sa.String(length=255), nullable=False),
        sa.Column("category_label", sa.String(length=80), nullable=False, server_default="Web"),
        sa.Column(
            "default_productivity",
            sa.Enum(
                "productive",
                "neutral",
                "unproductive",
                "unclassified",
                name="website_default_productivity",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("domain"),
    )
    op.create_index(op.f("ix_website_domains_domain"), "website_domains", ["domain"], unique=True)

    op.create_table(
        "website_usage_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("website_domain_id", sa.Uuid(), nullable=True),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("work_session_id", sa.Uuid(), nullable=True),
        sa.Column("employee_device_id", sa.Uuid(), nullable=True),
        sa.Column("domain", sa.String(length=255), nullable=False),
        sa.Column("browser_name", sa.String(length=100), nullable=False),
        sa.Column("browser_executable", sa.String(length=150), nullable=False),
        sa.Column(
            "category",
            sa.Enum(
                "productive",
                "neutral",
                "unproductive",
                "unclassified",
                name="website_usage_category",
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
        sa.ForeignKeyConstraint(["website_domain_id"], ["website_domains.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["work_session_id"], ["work_sessions.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_website_usage_logs_website_domain_id"), "website_usage_logs", ["website_domain_id"], unique=False)
    op.create_index(op.f("ix_website_usage_logs_employee_id"), "website_usage_logs", ["employee_id"], unique=False)
    op.create_index(op.f("ix_website_usage_logs_work_session_id"), "website_usage_logs", ["work_session_id"], unique=False)
    op.create_index(op.f("ix_website_usage_logs_domain"), "website_usage_logs", ["domain"], unique=False)
    op.create_index(op.f("ix_website_usage_logs_started_at"), "website_usage_logs", ["started_at"], unique=False)
    op.create_index(op.f("ix_website_usage_logs_client_event_id"), "website_usage_logs", ["client_event_id"], unique=True)

    op.create_table(
        "website_classifications",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("website_domain_id", sa.Uuid(), nullable=False),
        sa.Column("domain", sa.String(length=255), nullable=False),
        sa.Column("department_id", sa.Uuid(), nullable=True),
        sa.Column("category_label", sa.String(length=80), nullable=False, server_default="Web"),
        sa.Column(
            "productivity",
            sa.Enum(
                "productive",
                "neutral",
                "unproductive",
                "unclassified",
                name="website_classification_productivity",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("updated_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["department_id"], ["departments.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["updated_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["website_domain_id"], ["website_domains.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_website_classifications_website_domain_id"), "website_classifications", ["website_domain_id"], unique=False)
    op.create_index(op.f("ix_website_classifications_domain"), "website_classifications", ["domain"], unique=False)
    op.create_index(op.f("ix_website_classifications_department_id"), "website_classifications", ["department_id"], unique=False)
    op.create_index(op.f("ix_website_classifications_productivity"), "website_classifications", ["productivity"], unique=False)

    op.create_table(
        "classification_history",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "target_type",
            sa.Enum("application", "website", name="classification_target_type", native_enum=False),
            nullable=False,
        ),
        sa.Column("target_key", sa.String(length=255), nullable=False),
        sa.Column("application_id", sa.Uuid(), nullable=True),
        sa.Column("website_domain_id", sa.Uuid(), nullable=True),
        sa.Column("department_id", sa.Uuid(), nullable=True),
        sa.Column(
            "previous_category",
            sa.Enum(
                "productive",
                "neutral",
                "unproductive",
                "unclassified",
                name="history_previous_category",
                native_enum=False,
            ),
            nullable=True,
        ),
        sa.Column(
            "new_category",
            sa.Enum(
                "productive",
                "neutral",
                "unproductive",
                "unclassified",
                name="history_new_category",
                native_enum=False,
            ),
            nullable=False,
        ),
        sa.Column("reason", sa.String(length=250), nullable=True),
        sa.Column("changed_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("changed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["application_id"], ["applications.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["changed_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["department_id"], ["departments.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["website_domain_id"], ["website_domains.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_classification_history_target_type"), "classification_history", ["target_type"], unique=False)
    op.create_index(op.f("ix_classification_history_target_key"), "classification_history", ["target_key"], unique=False)
    op.create_index(op.f("ix_classification_history_changed_at"), "classification_history", ["changed_at"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_classification_history_changed_at"), table_name="classification_history")
    op.drop_index(op.f("ix_classification_history_target_key"), table_name="classification_history")
    op.drop_index(op.f("ix_classification_history_target_type"), table_name="classification_history")
    op.drop_table("classification_history")

    op.drop_index(op.f("ix_website_classifications_productivity"), table_name="website_classifications")
    op.drop_index(op.f("ix_website_classifications_department_id"), table_name="website_classifications")
    op.drop_index(op.f("ix_website_classifications_domain"), table_name="website_classifications")
    op.drop_index(op.f("ix_website_classifications_website_domain_id"), table_name="website_classifications")
    op.drop_table("website_classifications")

    op.drop_index(op.f("ix_website_usage_logs_client_event_id"), table_name="website_usage_logs")
    op.drop_index(op.f("ix_website_usage_logs_started_at"), table_name="website_usage_logs")
    op.drop_index(op.f("ix_website_usage_logs_domain"), table_name="website_usage_logs")
    op.drop_index(op.f("ix_website_usage_logs_work_session_id"), table_name="website_usage_logs")
    op.drop_index(op.f("ix_website_usage_logs_employee_id"), table_name="website_usage_logs")
    op.drop_index(op.f("ix_website_usage_logs_website_domain_id"), table_name="website_usage_logs")
    op.drop_table("website_usage_logs")

    op.drop_index(op.f("ix_website_domains_domain"), table_name="website_domains")
    op.drop_table("website_domains")

    op.drop_index(op.f("ix_application_classifications_productivity"), table_name="application_classifications")
    op.drop_index(op.f("ix_application_classifications_department_id"), table_name="application_classifications")
    op.drop_index(op.f("ix_application_classifications_executable_name"), table_name="application_classifications")
    op.drop_index(op.f("ix_application_classifications_application_id"), table_name="application_classifications")
    op.drop_table("application_classifications")

    with op.batch_alter_table("application_usage_logs") as batch_op:
        batch_op.drop_constraint(op.f("fk_application_usage_logs_application_id_applications"), type_="foreignkey")
        batch_op.drop_index(op.f("ix_application_usage_logs_application_id"))
        batch_op.drop_column("is_idle_excluded")
        batch_op.drop_column("process_id")
        batch_op.drop_column("application_id")

    op.drop_index(op.f("ix_applications_executable_name"), table_name="applications")
    op.drop_index(op.f("ix_applications_name"), table_name="applications")
    op.drop_table("applications")
