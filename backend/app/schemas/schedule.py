import uuid
from datetime import date, datetime, time

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.schedule import ShiftType

VALID_WEEKDAYS = {"mon", "tue", "wed", "thu", "fri", "sat", "sun"}


class WorkScheduleBase(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    working_days: list[str] = Field(
        default_factory=lambda: ["mon", "tue", "wed", "thu", "fri"],
        min_length=1,
    )
    start_time: time
    end_time: time
    daily_working_hours: float = Field(default=8.0, ge=1.0, le=16.0)
    break_duration_minutes: int = Field(default=45, ge=0, le=240)
    grace_period_minutes: int = Field(default=10, ge=0, le=120)
    timezone: str = Field(default="UTC", min_length=2, max_length=64)
    effective_from: date
    is_active: bool = True
    department_id: uuid.UUID | None = None

    @field_validator("working_days")
    @classmethod
    def validate_days(cls, days: list[str]) -> list[str]:
        normalized = [d.strip().lower() for d in days if d.strip()]
        invalid = [d for d in normalized if d not in VALID_WEEKDAYS]
        if invalid:
            raise ValueError(f"Invalid working days: {invalid}")
        return list(dict.fromkeys(normalized))


class WorkScheduleCreate(WorkScheduleBase):
    pass


class WorkScheduleUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    working_days: list[str] | None = Field(default=None, min_length=1)
    start_time: time | None = None
    end_time: time | None = None
    daily_working_hours: float | None = Field(default=None, ge=1.0, le=16.0)
    break_duration_minutes: int | None = Field(default=None, ge=0, le=240)
    grace_period_minutes: int | None = Field(default=None, ge=0, le=120)
    timezone: str | None = Field(default=None, min_length=2, max_length=64)
    effective_from: date | None = None
    is_active: bool | None = None
    department_id: uuid.UUID | None = None

    @field_validator("working_days")
    @classmethod
    def validate_days(cls, days: list[str] | None) -> list[str] | None:
        if days is None:
            return None
        normalized = [d.strip().lower() for d in days if d.strip()]
        invalid = [d for d in normalized if d not in VALID_WEEKDAYS]
        if invalid:
            raise ValueError(f"Invalid working days: {invalid}")
        return list(dict.fromkeys(normalized))


class WorkScheduleRead(WorkScheduleBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    department_name: str | None = None
    assigned_employees_count: int = 0
    created_at: datetime
    updated_at: datetime


class AssignScheduleEmployeesRequest(BaseModel):
    employee_ids: list[uuid.UUID] = Field(min_length=1)
    effective_from: date
    effective_to: date | None = None


class AssignScheduleDepartmentRequest(BaseModel):
    department_id: uuid.UUID
    effective_from: date
    apply_to_existing_employees: bool = True


class ScheduleAssignmentRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_name: str
    work_schedule_id: uuid.UUID
    schedule_name: str
    effective_from: date
    effective_to: date | None
    is_active: bool


class ShiftBase(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    shift_code: str | None = Field(default=None, max_length=32)
    shift_type: ShiftType = ShiftType.GENERAL
    start_time: time
    end_time: time
    is_overnight: bool | None = None
    is_flexible: bool = False
    break_duration_minutes: int = Field(default=45, ge=0, le=240)
    grace_period_minutes: int = Field(default=10, ge=0, le=120)
    weekly_off_days: list[str] = Field(default_factory=lambda: ["sat", "sun"])
    department_id: uuid.UUID | None = None
    timezone: str = Field(default="UTC", min_length=2, max_length=64)
    is_active: bool = True


class ShiftCreate(ShiftBase):
    pass


class ShiftUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    shift_code: str | None = Field(default=None, max_length=32)
    shift_type: ShiftType | None = None
    start_time: time | None = None
    end_time: time | None = None
    is_overnight: bool | None = None
    is_flexible: bool | None = None
    break_duration_minutes: int | None = Field(default=None, ge=0, le=240)
    grace_period_minutes: int | None = Field(default=None, ge=0, le=120)
    weekly_off_days: list[str] | None = None
    department_id: uuid.UUID | None = None
    timezone: str | None = Field(default=None, min_length=2, max_length=64)
    is_active: bool | None = None


class ShiftRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    shift_code: str | None = None
    shift_type: ShiftType
    start_time: time
    end_time: time
    is_overnight: bool
    is_flexible: bool = False
    break_duration_minutes: int
    grace_period_minutes: int
    weekly_off_days: list[str] = Field(default_factory=lambda: ["sat", "sun"])
    department_id: uuid.UUID | None = None
    department_name: str | None = None
    timezone: str
    is_active: bool
    assigned_employees_count: int = 0
    created_at: datetime
    updated_at: datetime


class AssignShiftEmployeesRequest(BaseModel):
    employee_ids: list[uuid.UUID] = Field(min_length=1)
    effective_from: date
    effective_to: date | None = None
    notes: str | None = Field(default=None, max_length=250)


class ShiftAssignGenericRequest(BaseModel):
    shift_id: uuid.UUID
    employee_ids: list[uuid.UUID] = Field(default_factory=list)
    department_id: uuid.UUID | None = None
    effective_from: date
    effective_to: date | None = None
    notes: str | None = Field(default=None, max_length=250)


class ShiftAssignmentRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_name: str
    shift_id: uuid.UUID
    shift_name: str
    shift_code: str | None = None
    shift_type: ShiftType
    start_time: time | None = None
    end_time: time | None = None
    is_overnight: bool
    is_flexible: bool = False
    effective_from: date
    effective_to: date | None
    is_active: bool
    notes: str | None = None
