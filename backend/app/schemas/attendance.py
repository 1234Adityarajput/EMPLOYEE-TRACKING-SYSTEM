import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.attendance import (
    AttendanceStatus,
    HolidayType,
    LeaveApprovalStatus,
    LeaveType,
)


class AttendanceDistribution(BaseModel):
    present: int
    absent: int
    late: int
    on_leave: int
    half_day: int
    holiday: int = 0
    weekly_off: int = 0
    pending_verification: int = 0


class DailyAttendanceTrendPoint(BaseModel):
    date: date
    label: str
    present: int
    absent: int
    late: int
    on_leave: int
    attendance_percentage: float


class AttendanceDashboardSummary(BaseModel):
    total_employees: int
    present_today: int
    absent_today: int
    late_arrivals: int
    on_leave: int
    half_day: int
    weekly_off: int = 0
    pending_verification: int = 0
    attendance_percentage: float = 0.0
    average_working_hours: float
    distribution: AttendanceDistribution
    daily_trend: list[DailyAttendanceTrendPoint]


class AttendanceRecordRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_id: uuid.UUID
    department_name: str
    attendance_date: date
    check_in_at: datetime | None
    check_out_at: datetime | None
    total_working_minutes: int
    active_minutes: int = 0
    idle_minutes: int = 0
    break_duration_minutes: int
    late_duration_minutes: int
    early_departure_minutes: int = 0
    status: AttendanceStatus
    schedule_name: str | None
    shift_name: str | None
    is_overnight: bool
    is_verified: bool = True
    is_regularized: bool = False
    notes: str | None


class AttendanceListResponse(BaseModel):
    items: list[AttendanceRecordRead]
    total: int
    page: int
    page_size: int
    total_pages: int


class AttendanceRecalculateRequest(BaseModel):
    target_date: date
    end_date: date | None = None
    employee_id: uuid.UUID | None = None


class EmployeeAttendanceHistorySummary(BaseModel):
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_name: str
    designation: str
    present_days: int
    absent_days: int
    late_arrivals: int
    half_days: int
    leave_days: int
    holiday_days: int
    total_working_hours: float
    average_daily_working_hours: float


class EmployeeAttendanceHistoryResponse(BaseModel):
    summary: EmployeeAttendanceHistorySummary
    records: list[AttendanceRecordRead]


class AttendanceCalendarDay(BaseModel):
    date: date
    status: AttendanceStatus | None
    check_in_at: datetime | None = None
    check_out_at: datetime | None = None
    total_working_minutes: int = 0
    break_duration_minutes: int = 0
    late_duration_minutes: int = 0
    holiday_name: str | None = None
    leave_type: LeaveType | None = None
    leave_reason: str | None = None
    schedule_name: str | None = None
    shift_name: str | None = None
    is_overnight: bool = False
    notes: str | None = None


class EmployeeAttendanceCalendarResponse(BaseModel):
    summary: EmployeeAttendanceHistorySummary
    year: int
    month: int
    days: list[AttendanceCalendarDay]


class HolidayCreate(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    holiday_date: date
    description: str | None = Field(default=None, max_length=1000)
    holiday_type: HolidayType = HolidayType.PUBLIC
    department_id: uuid.UUID | None = None
    applicable_employee_ids: list[uuid.UUID] | None = None


class HolidayUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    holiday_date: date | None = None
    description: str | None = Field(default=None, max_length=1000)
    holiday_type: HolidayType | None = None
    department_id: uuid.UUID | None = None
    applicable_employee_ids: list[uuid.UUID] | None = None


class HolidayRead(BaseModel):
    id: uuid.UUID
    name: str
    holiday_date: date
    description: str | None
    holiday_type: HolidayType
    department_id: uuid.UUID | None
    department_name: str | None = None
    applicable_employee_ids: list[str] | None = None
    created_at: datetime
    updated_at: datetime


class LeaveRequestCreate(BaseModel):
    employee_id: uuid.UUID
    leave_type: LeaveType
    start_date: date
    end_date: date
    reason: str = Field(min_length=3, max_length=1000)


class LeaveDecisionRequest(BaseModel):
    admin_comments: str | None = Field(default=None, max_length=1000)


class LeaveRequestRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_name: str
    leave_type: LeaveType
    leave_type_config_id: uuid.UUID | None = None
    leave_type_name: str | None = None
    start_date: date
    end_date: date
    number_of_days: float
    is_half_day: bool = False
    half_day_session: str | None = None
    reason: str
    attachment_name: str | None = None
    request_date: date
    approval_status: LeaveApprovalStatus
    admin_comments: str | None
    info_requested_message: str | None = None
    reviewed_at: datetime | None
    cancelled_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class LeaveListResponse(BaseModel):
    items: list[LeaveRequestRead]
    total: int
    page: int
    page_size: int
    total_pages: int
