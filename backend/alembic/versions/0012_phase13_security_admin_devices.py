"""Add Phase 13 security, device credentials, Windows agent releases, policies, roles/permissions, sessions, audit logs, and data/backup tables.

Revision ID: 0012_phase13_security_admin_devices
Revises: 0011_phase12_notifications_alerts
Create Date: 2026-12-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0012_phase13_security_admin_devices"
down_revision: str | None = "0011_phase12_notifications_alerts"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. Roles, permissions, role_permissions (needed before users.role_id FK)
    op.create_table(
        "roles",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.String(length=48), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("base_role", sa.String(length=24), nullable=False, server_default="employee"),
        sa.Column("is_system_role", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("is_super_admin", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
        sa.UniqueConstraint("name"),
    )
    op.create_index("ix_roles_code", "roles", ["code"])

    op.create_table(
        "permissions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.String(length=80), nullable=False),
        sa.Column("module", sa.String(length=64), nullable=False),
        sa.Column("action", sa.String(length=32), nullable=False),
        sa.Column("description", sa.String(length=240), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
        sa.UniqueConstraint("module", "action", name="uq_permission_module_action"),
    )
    op.create_index("ix_permissions_code", "permissions", ["code"])
    op.create_index("ix_permissions_module", "permissions", ["module"])

    op.create_table(
        "role_permissions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("role_id", sa.Uuid(), nullable=False),
        sa.Column("permission_id", sa.Uuid(), nullable=False),
        sa.Column("is_allowed", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["permission_id"], ["permissions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["role_id"], ["roles.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("role_id", "permission_id", name="uq_role_permission"),
    )
    op.create_index("ix_role_permissions_role_id", "role_permissions", ["role_id"])
    op.create_index("ix_role_permissions_permission_id", "role_permissions", ["permission_id"])

    # 2. Extend users & employee_devices cleanly
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(sa.Column("role_id", sa.Uuid(), nullable=True))
        batch_op.add_column(
            sa.Column("is_super_admin", sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch_op.add_column(
            sa.Column("failed_login_attempts", sa.Integer(), nullable=False, server_default="0")
        )
        batch_op.add_column(sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("password_updated_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(
            sa.Column("two_factor_enabled", sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch_op.add_column(sa.Column("two_factor_secret", sa.String(length=64), nullable=True))
        batch_op.create_index("ix_users_role_id", ["role_id"])
        batch_op.create_foreign_key("fk_users_role_id", "roles", ["role_id"], ["id"], ondelete="SET NULL")

    with op.batch_alter_table("employee_devices") as batch_op:
        batch_op.add_column(sa.Column("last_sync_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("registered_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(
            sa.Column("update_required", sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch_op.add_column(sa.Column("approved_by_user_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("rejected_reason", sa.Text(), nullable=True))
        batch_op.create_foreign_key(
            "fk_employee_devices_approved_by",
            "users",
            ["approved_by_user_id"],
            ["id"],
            ondelete="SET NULL",
        )

    # 3. Device credentials & registration requests
    op.create_table(
        "device_credentials",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_device_id", sa.Uuid(), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("token_prefix", sa.String(length=16), nullable=False),
        sa.Column("token_hash", sa.String(length=128), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("revoke_reason", sa.String(length=240), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["employee_device_id"], ["employee_devices.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["revoked_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token_hash"),
    )
    op.create_index("ix_device_credentials_employee_device_id", "device_credentials", ["employee_device_id"])
    op.create_index("ix_device_credentials_employee_id", "device_credentials", ["employee_id"])
    op.create_index("ix_device_credentials_token_prefix", "device_credentials", ["token_prefix"])
    op.create_index("ix_device_credentials_token_hash", "device_credentials", ["token_hash"])
    op.create_index("ix_device_credentials_is_active", "device_credentials", ["is_active"])

    op.create_table(
        "device_registration_requests",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_id", sa.Uuid(), nullable=False),
        sa.Column("employee_device_id", sa.Uuid(), nullable=True),
        sa.Column("device_name", sa.String(length=150), nullable=False),
        sa.Column("device_identifier", sa.String(length=128), nullable=False),
        sa.Column("os_name", sa.String(length=80), nullable=False),
        sa.Column("os_version", sa.String(length=80), nullable=True),
        sa.Column("agent_version", sa.String(length=40), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="pending"),
        sa.Column("is_duplicate_detected", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("requested_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reviewed_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_notes", sa.Text(), nullable=True),
        sa.Column("ip_address", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["employee_device_id"], ["employee_devices.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["reviewed_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_device_registration_requests_employee_id", "device_registration_requests", ["employee_id"])
    op.create_index("ix_device_registration_requests_device_identifier", "device_registration_requests", ["device_identifier"])
    op.create_index("ix_device_registration_requests_status", "device_registration_requests", ["status"])

    # 4. Windows agent releases & update statuses
    op.create_table(
        "agent_releases",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("version", sa.String(length=40), nullable=False),
        sa.Column("platform", sa.String(length=24), nullable=False, server_default="windows"),
        sa.Column("min_os_version", sa.String(length=80), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="draft"),
        sa.Column("is_stable", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("allow_auto_update", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("release_notes", sa.Text(), nullable=True),
        sa.Column("installer_filename", sa.String(length=240), nullable=True),
        sa.Column("installer_storage_key", sa.String(length=300), nullable=True),
        sa.Column("installer_size_bytes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("sha256_checksum", sa.String(length=64), nullable=True),
        sa.Column("published_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["published_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("version"),
    )
    op.create_index("ix_agent_releases_version", "agent_releases", ["version"])
    op.create_index("ix_agent_releases_status", "agent_releases", ["status"])

    op.create_table(
        "agent_update_statuses",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("employee_device_id", sa.Uuid(), nullable=False),
        sa.Column("release_id", sa.Uuid(), nullable=True),
        sa.Column("installed_version", sa.String(length=40), nullable=False),
        sa.Column("target_version", sa.String(length=40), nullable=True),
        sa.Column("state", sa.String(length=24), nullable=False, server_default="up_to_date"),
        sa.Column("last_checked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("error_message", sa.String(length=300), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["employee_device_id"], ["employee_devices.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["release_id"], ["agent_releases.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("employee_device_id", name="uq_agent_update_device"),
    )
    op.create_index("ix_agent_update_statuses_employee_device_id", "agent_update_statuses", ["employee_device_id"])
    op.create_index("ix_agent_update_statuses_state", "agent_update_statuses", ["state"])

    # 5. Organization settings & versioned monitoring policies
    op.create_table(
        "organization_settings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("organization_name", sa.String(length=160), nullable=False),
        sa.Column("company_logo_url", sa.Text(), nullable=True),
        sa.Column("official_email", sa.String(length=200), nullable=True),
        sa.Column("contact_number", sa.String(length=48), nullable=True),
        sa.Column("address", sa.Text(), nullable=True),
        sa.Column("website", sa.String(length=200), nullable=True),
        sa.Column("timezone", sa.String(length=64), nullable=False, server_default="UTC"),
        sa.Column("date_format", sa.String(length=32), nullable=False, server_default="YYYY-MM-DD"),
        sa.Column("time_format", sa.String(length=16), nullable=False, server_default="24h"),
        sa.Column("week_start_day", sa.String(length=16), nullable=False, server_default="mon"),
        sa.Column("default_working_days_json", sa.JSON(), nullable=False),
        sa.Column("default_daily_hours", sa.Float(), nullable=False, server_default="8.0"),
        sa.Column("default_shift_name", sa.String(length=120), nullable=False, server_default="General Shift"),
        sa.Column("default_break_minutes", sa.Integer(), nullable=False, server_default="45"),
        sa.Column("default_idle_threshold_seconds", sa.Integer(), nullable=False, server_default="300"),
        sa.Column("require_device_approval", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("password_min_length", sa.Integer(), nullable=False, server_default="8"),
        sa.Column("password_require_special", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("max_failed_login_attempts", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("lockout_duration_minutes", sa.Integer(), nullable=False, server_default="15"),
        sa.Column("session_expiration_minutes", sa.Integer(), nullable=False, server_default="60"),
        sa.Column("allow_optional_2fa", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "monitoring_policies",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("current_version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("department_id", sa.Uuid(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["department_id"], ["departments.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_monitoring_policies_department_id", "monitoring_policies", ["department_id"])

    op.create_table(
        "monitoring_policy_versions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("policy_id", sa.Uuid(), nullable=False),
        sa.Column("version_number", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="published"),
        sa.Column("effective_date", sa.Date(), nullable=False),
        sa.Column("session_handling_mode", sa.String(length=32), nullable=False, server_default="manual"),
        sa.Column("session_timeout_minutes", sa.Integer(), nullable=False, server_default="720"),
        sa.Column("missed_logout_handling", sa.String(length=40), nullable=False, server_default="pending_verification"),
        sa.Column("idle_threshold_seconds", sa.Integer(), nullable=False, server_default="300"),
        sa.Column("app_tracking_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("domain_tracking_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("permitted_break_minutes", sa.Integer(), nullable=False, server_default="60"),
        sa.Column("break_categories_json", sa.JSON(), nullable=False),
        sa.Column("break_alert_threshold_minutes", sa.Integer(), nullable=False, server_default="60"),
        sa.Column("screenshot_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("screenshot_interval_seconds", sa.Integer(), nullable=False, server_default="600"),
        sa.Column("screenshot_retention_days", sa.Integer(), nullable=False, server_default="30"),
        sa.Column("visible_tray_indicator_required", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("allow_private_session_exclusion", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("covert_monitoring_blocked", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("keylogging_blocked", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("webcam_mic_blocked", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("change_notes", sa.Text(), nullable=True),
        sa.Column("published_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["policy_id"], ["monitoring_policies.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["published_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_monitoring_policy_versions_policy_id", "monitoring_policy_versions", ["policy_id"])

    # 6. Sessions, login history, security events, and append-only audit logs
    op.create_table(
        "user_sessions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("session_jti", sa.String(length=64), nullable=False),
        sa.Column("refresh_token_hash", sa.String(length=128), nullable=True),
        sa.Column("ip_address", sa.String(length=64), nullable=True),
        sa.Column("user_agent", sa.String(length=240), nullable=True),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_activity_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("session_jti"),
    )
    op.create_index("ix_user_sessions_user_id", "user_sessions", ["user_id"])
    op.create_index("ix_user_sessions_session_jti", "user_sessions", ["session_jti"])
    op.create_index("ix_user_sessions_is_active", "user_sessions", ["is_active"])

    op.create_table(
        "login_history",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("success", sa.Boolean(), nullable=False),
        sa.Column("failure_reason", sa.String(length=160), nullable=True),
        sa.Column("ip_address", sa.String(length=64), nullable=True),
        sa.Column("user_agent", sa.String(length=240), nullable=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_login_history_user_id", "login_history", ["user_id"])
    op.create_index("ix_login_history_email", "login_history", ["email"])
    op.create_index("ix_login_history_success", "login_history", ["success"])
    op.create_index("ix_login_history_occurred_at", "login_history", ["occurred_at"])

    op.create_table(
        "security_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("severity", sa.String(length=20), nullable=False, server_default="warning"),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("employee_id", sa.Uuid(), nullable=True),
        sa.Column("employee_device_id", sa.Uuid(), nullable=True),
        sa.Column("ip_address", sa.String(length=64), nullable=True),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("metadata_json", sa.JSON(), nullable=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["employee_device_id"], ["employee_devices.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["employee_id"], ["employees.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_security_events_event_type", "security_events", ["event_type"])
    op.create_index("ix_security_events_severity", "security_events", ["severity"])
    op.create_index("ix_security_events_occurred_at", "security_events", ["occurred_at"])

    op.create_table(
        "system_audit_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("actor_user_id", sa.Uuid(), nullable=True),
        sa.Column("actor_email", sa.String(length=255), nullable=True),
        sa.Column("actor_role", sa.String(length=48), nullable=True),
        sa.Column("action", sa.String(length=80), nullable=False),
        sa.Column("module", sa.String(length=64), nullable=False),
        sa.Column("entity_type", sa.String(length=64), nullable=True),
        sa.Column("entity_reference", sa.String(length=128), nullable=True),
        sa.Column("ip_address", sa.String(length=64), nullable=True),
        sa.Column("result", sa.String(length=20), nullable=False, server_default="success"),
        sa.Column("details", sa.Text(), nullable=True),
        sa.Column("metadata_json", sa.JSON(), nullable=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_system_audit_logs_actor_user_id", "system_audit_logs", ["actor_user_id"])
    op.create_index("ix_system_audit_logs_action", "system_audit_logs", ["action"])
    op.create_index("ix_system_audit_logs_module", "system_audit_logs", ["module"])
    op.create_index("ix_system_audit_logs_result", "system_audit_logs", ["result"])
    op.create_index("ix_system_audit_logs_occurred_at", "system_audit_logs", ["occurred_at"])

    # 7. Data retention, storage & backup management
    op.create_table(
        "data_retention_policies",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("label", sa.String(length=120), nullable=False),
        sa.Column("retention_days", sa.Integer(), nullable=False, server_default="180"),
        sa.Column("auto_cleanup_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("legal_hold", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("last_cleanup_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_deleted_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("category"),
    )
    op.create_index("ix_data_retention_policies_category", "data_retention_policies", ["category"])

    op.create_table(
        "storage_records",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("category", sa.String(length=48), nullable=False),
        sa.Column("file_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("total_bytes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("storage_backend", sa.String(length=48), nullable=False, server_default="local_secure_fs"),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_storage_records_category", "storage_records", ["category"])

    op.create_table(
        "backup_records",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("backup_code", sa.String(length=40), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="created"),
        sa.Column("backup_type", sa.String(length=32), nullable=False, server_default="snapshot_json"),
        sa.Column("file_path", sa.String(length=300), nullable=True),
        sa.Column("size_bytes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("sha256_checksum", sa.String(length=64), nullable=True),
        sa.Column("verification_status", sa.String(length=32), nullable=False, server_default="pending"),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("restored_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("backup_code"),
    )
    op.create_index("ix_backup_records_backup_code", "backup_records", ["backup_code"])
    op.create_index("ix_backup_records_status", "backup_records", ["status"])


def downgrade() -> None:
    op.drop_table("backup_records")
    op.drop_table("storage_records")
    op.drop_table("data_retention_policies")
    op.drop_table("system_audit_logs")
    op.drop_table("security_events")
    op.drop_table("login_history")
    op.drop_table("user_sessions")
    op.drop_table("monitoring_policy_versions")
    op.drop_table("monitoring_policies")
    op.drop_table("organization_settings")
    op.drop_table("agent_update_statuses")
    op.drop_table("agent_releases")
    op.drop_table("device_registration_requests")
    op.drop_table("device_credentials")
    with op.batch_alter_table("employee_devices") as batch_op:
        batch_op.drop_constraint("fk_employee_devices_approved_by", type_="foreignkey")
        batch_op.drop_column("rejected_reason")
        batch_op.drop_column("approved_at")
        batch_op.drop_column("approved_by_user_id")
        batch_op.drop_column("update_required")
        batch_op.drop_column("registered_at")
        batch_op.drop_column("last_sync_at")
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_constraint("fk_users_role_id", type_="foreignkey")
        batch_op.drop_index("ix_users_role_id")
        batch_op.drop_column("two_factor_secret")
        batch_op.drop_column("two_factor_enabled")
        batch_op.drop_column("password_updated_at")
        batch_op.drop_column("last_login_at")
        batch_op.drop_column("locked_until")
        batch_op.drop_column("failed_login_attempts")
        batch_op.drop_column("is_super_admin")
        batch_op.drop_column("role_id")
    op.drop_table("role_permissions")
    op.drop_table("permissions")
    op.drop_table("roles")
