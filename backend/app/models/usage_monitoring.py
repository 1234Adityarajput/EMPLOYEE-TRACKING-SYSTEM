import enum
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.models.agent_tracking import ApplicationCategory


class ClassificationTargetType(str, enum.Enum):
    APPLICATION = "application"
    WEBSITE = "website"


class Application(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Canonical catalog of detected or administrator-classified desktop applications."""

    __tablename__ = "applications"

    name: Mapped[str] = mapped_column(String(150), index=True, nullable=False)
    executable_name: Mapped[str] = mapped_column(
        String(150), unique=True, index=True, nullable=False
    )
    category_label: Mapped[str] = mapped_column(
        String(80), default="General", nullable=False
    )
    default_productivity: Mapped[ApplicationCategory] = mapped_column(
        Enum(
            ApplicationCategory,
            name="application_default_productivity",
            native_enum=False,
        ),
        default=ApplicationCategory.UNCLASSIFIED,
        nullable=False,
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    classifications = relationship(
        "ApplicationClassification",
        back_populates="application",
        cascade="all, delete-orphan",
    )


class ApplicationClassification(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Configurable company-wide or department-specific application classification policy."""

    __tablename__ = "application_classifications"

    application_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("applications.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    executable_name: Mapped[str] = mapped_column(String(150), index=True, nullable=False)
    application_name: Mapped[str] = mapped_column(String(150), nullable=False)
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("departments.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    category_label: Mapped[str] = mapped_column(
        String(80), default="General", nullable=False
    )
    productivity: Mapped[ApplicationCategory] = mapped_column(
        Enum(
            ApplicationCategory,
            name="application_classification_productivity",
            native_enum=False,
        ),
        index=True,
        nullable=False,
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    application = relationship("Application", back_populates="classifications")
    department = relationship("Department")
    updated_by_user = relationship("User")


class WebsiteDomain(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Canonical domain-level website catalog (domain only; no query/path/form storage)."""

    __tablename__ = "website_domains"

    domain: Mapped[str] = mapped_column(
        String(255), unique=True, index=True, nullable=False
    )
    category_label: Mapped[str] = mapped_column(
        String(80), default="Web", nullable=False
    )
    default_productivity: Mapped[ApplicationCategory] = mapped_column(
        Enum(
            ApplicationCategory,
            name="website_default_productivity",
            native_enum=False,
        ),
        default=ApplicationCategory.UNCLASSIFIED,
        nullable=False,
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    classifications = relationship(
        "WebsiteClassification",
        back_populates="website_domain",
        cascade="all, delete-orphan",
    )


class WebsiteUsageLog(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Domain-only browser usage duration record from authorized work sessions."""

    __tablename__ = "website_usage_logs"

    website_domain_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("website_domains.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    work_session_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("work_sessions.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    employee_device_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("employee_devices.id", ondelete="SET NULL"),
        nullable=True,
    )
    domain: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    browser_name: Mapped[str] = mapped_column(String(100), nullable=False)
    browser_executable: Mapped[str] = mapped_column(String(150), nullable=False)
    category: Mapped[ApplicationCategory] = mapped_column(
        Enum(
            ApplicationCategory,
            name="website_usage_category",
            native_enum=False,
        ),
        default=ApplicationCategory.UNCLASSIFIED,
        nullable=False,
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    ended_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    client_event_id: Mapped[str | None] = mapped_column(
        String(80), unique=True, index=True, nullable=True
    )

    website_domain = relationship("WebsiteDomain")
    employee = relationship("Employee")
    work_session = relationship("WorkSession")
    employee_device = relationship("EmployeeDevice")


class WebsiteClassification(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Configurable domain-level productivity classification policy."""

    __tablename__ = "website_classifications"

    website_domain_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("website_domains.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    domain: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("departments.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    category_label: Mapped[str] = mapped_column(
        String(80), default="Web", nullable=False
    )
    productivity: Mapped[ApplicationCategory] = mapped_column(
        Enum(
            ApplicationCategory,
            name="website_classification_productivity",
            native_enum=False,
        ),
        index=True,
        nullable=False,
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    website_domain = relationship("WebsiteDomain", back_populates="classifications")
    department = relationship("Department")
    updated_by_user = relationship("User")


class ClassificationHistory(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Audit trail recording every application or website classification change."""

    __tablename__ = "classification_history"

    target_type: Mapped[ClassificationTargetType] = mapped_column(
        Enum(
            ClassificationTargetType,
            name="classification_target_type",
            native_enum=False,
        ),
        index=True,
        nullable=False,
    )
    target_key: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    application_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("applications.id", ondelete="SET NULL"),
        nullable=True,
    )
    website_domain_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("website_domains.id", ondelete="SET NULL"),
        nullable=True,
    )
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("departments.id", ondelete="SET NULL"),
        nullable=True,
    )
    previous_category: Mapped[ApplicationCategory | None] = mapped_column(
        Enum(
            ApplicationCategory,
            name="history_previous_category",
            native_enum=False,
        ),
        nullable=True,
    )
    new_category: Mapped[ApplicationCategory] = mapped_column(
        Enum(
            ApplicationCategory,
            name="history_new_category",
            native_enum=False,
        ),
        nullable=False,
    )
    reason: Mapped[str | None] = mapped_column(String(250), nullable=True)
    changed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    changed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )

    department = relationship("Department")
    changed_by_user = relationship("User")
