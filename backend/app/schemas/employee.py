import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.employee import EmploymentStatus, EmploymentType, WorkLocation
from app.models.employee_device import (
    EmployeeDeviceConnectionStatus,
    EmployeeDeviceRegistrationStatus,
)
from app.models.employee_work_config import TrackingPolicy


class WorkConfigurationBase(BaseModel):
    work_schedule: str = Field(
        default="Mon-Fri · 09:00 - 18:00", min_length=2, max_length=100
    )
    daily_working_hours: float = Field(default=8.0, ge=1.0, le=16.0)
    timezone: str = Field(default="UTC", min_length=2, max_length=64)
    tracking_policy: TrackingPolicy = TrackingPolicy.STANDARD


class WorkConfigurationRead(WorkConfigurationBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    employee_id: uuid.UUID
    created_at: datetime
    updated_at: datetime


class EmployeeDeviceAssignRequest(BaseModel):
    device_name: str = Field(min_length=2, max_length=150)
    device_identifier: str = Field(min_length=3, max_length=128)
    os_name: str = Field(min_length=2, max_length=80)
    os_version: str | None = Field(default=None, max_length=80)
    agent_version: str = Field(default="0.1.0", min_length=1, max_length=40)


class EmployeeDeviceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    employee_id: uuid.UUID
    device_name: str
    device_identifier: str
    os_name: str
    os_version: str | None
    agent_version: str
    last_seen_at: datetime | None
    connection_status: EmployeeDeviceConnectionStatus
    registration_status: EmployeeDeviceRegistrationStatus
    is_demo: bool
    created_at: datetime
    updated_at: datetime


class EmployeeCreate(BaseModel):
    # Personal Information
    employee_code: str = Field(min_length=2, max_length=40)
    first_name: str = Field(min_length=1, max_length=80)
    last_name: str = Field(min_length=1, max_length=80)
    profile_photo_url: str | None = Field(default=None, max_length=512)
    email: EmailStr
    phone_number: str | None = Field(default=None, max_length=40)

    # Employment Information
    department_id: uuid.UUID
    designation: str = Field(min_length=2, max_length=120)
    employment_type: EmploymentType = EmploymentType.FULL_TIME
    reporting_manager_id: uuid.UUID | None = None
    reporting_manager_name: str | None = Field(default=None, max_length=150)
    joining_date: date
    work_location: WorkLocation = WorkLocation.REMOTE
    employment_status: EmploymentStatus = EmploymentStatus.ACTIVE

    # Work Configuration
    work_configuration: WorkConfigurationBase = Field(
        default_factory=WorkConfigurationBase
    )

    # Account Information (no plaintext/hashed passwords exposed)
    login_email: EmailStr | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)
    is_account_active: bool = True


class EmployeeUpdate(BaseModel):
    employee_code: str | None = Field(default=None, min_length=2, max_length=40)
    first_name: str | None = Field(default=None, min_length=1, max_length=80)
    last_name: str | None = Field(default=None, min_length=1, max_length=80)
    profile_photo_url: str | None = Field(default=None, max_length=512)
    email: EmailStr | None = None
    phone_number: str | None = Field(default=None, max_length=40)

    department_id: uuid.UUID | None = None
    designation: str | None = Field(default=None, min_length=2, max_length=120)
    employment_type: EmploymentType | None = None
    reporting_manager_id: uuid.UUID | None = None
    reporting_manager_name: str | None = Field(default=None, max_length=150)
    joining_date: date | None = None
    work_location: WorkLocation | None = None
    employment_status: EmploymentStatus | None = None

    work_configuration: WorkConfigurationBase | None = None
    login_email: EmailStr | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)
    is_account_active: bool | None = None


class EmployeeListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    employee_code: str
    first_name: str
    last_name: str
    full_name: str
    profile_photo_url: str | None
    email: EmailStr
    phone_number: str | None
    department_id: uuid.UUID
    department_name: str
    designation: str
    employment_type: EmploymentType
    reporting_manager_id: uuid.UUID | None
    reporting_manager_name: str | None
    joining_date: date
    work_location: WorkLocation
    employment_status: EmploymentStatus
    login_email: EmailStr
    is_account_active: bool
    devices_count: int = 0
    created_at: datetime
    updated_at: datetime


class EmployeeDetailRead(EmployeeListItem):
    work_configuration: WorkConfigurationRead | None = None
    devices: list[EmployeeDeviceRead] = Field(default_factory=list)


class EmployeeKpiSummary(BaseModel):
    total_employees: int
    active_employees: int
    inactive_employees: int
    departments_count: int
    remote_employees: int


class EmployeeListResponse(BaseModel):
    items: list[EmployeeListItem]
    summary: EmployeeKpiSummary
    total: int
    page: int
    page_size: int
    total_pages: int
