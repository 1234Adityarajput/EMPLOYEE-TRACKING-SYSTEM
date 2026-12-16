import uuid
from datetime import date, datetime, time
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.models.attendance import AttendanceStatus, LeaveApprovalStatus, LeaveType
from app.models.phase11_attendance_leave import CorrectionRequestType, CorrectionStatus


class AttendancePolicyCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    department_id: uuid.UUID | None = None
    shift_id: uuid.UUID | None = None
    standard_daily_hours: float = Field(default=8.0, gt=0, le=24)
    login_grace_minutes: int = Field(default=10, ge=0, le=180)
    late_threshold_minutes: int = Field(default=10, ge=0, le=180)
    half_day_threshold_hours: float = Field(default=4.5, gt=0, le=16)
    early_logout_threshold_minutes: int = Field(default=15, ge=0, le=180)
    overtime_enabled: bool = True
    overtime_threshold_hours: float = Field(default=8.5, gt=0, le=24)
    min_working_hours_for_present: float = Field(default=6.0, gt=0, le=24)
    weekly_off_days: list[str] = Field(default_factory=lambda: ["sat", "sun"])
    holiday_handling: Literal["exclude_from_working", "pay_as_present", "optional_work"] = "exclude_from_working"
    calculation_method: Literal["tracked_session_time", "active_time"] = "tracked_session_time"
    missing_logout_handling: Literal["pending_verification", "cap_at_shift_end", "mark_half_day"] = "pending_verification"
    late_login_alert_enabled: bool = True
    is_active: bool = True


class AttendancePolicyUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    department_id: uuid.UUID | None = None
    shift_id: uuid.UUID | None = None
    standard_daily_hours: float | None = Field(default=None, gt=0, le=24)
    login_grace_minutes: int | None = Field(default=None, ge=0, le=180)
    late_threshold_minutes: int | None = Field(default=None, ge=0, le=180)
    half_day_threshold_hours: float | None = Field(default=None, gt=0, le=16)
    early_logout_threshold_minutes: int | None = Field(default=None, ge=0, le=180)
    overtime_enabled: bool | None = None
    overtime_threshold_hours: float | None = Field(default=None, gt=0, le=24)
    min_working_hours_for_present: float | None = Field(default=None, gt=0, le=24)
    weekly_off_days: list[str] | None = None
    holiday_handling: Literal["exclude_from_working", "pay_as_present", "optional_work"] | None = None
    calculation_method: Literal["tracked_session_time", "active_time"] | None = None
    missing_logout_handling: Literal["pending_verification", "cap_at_shift_end", "mark_half_day"] | None = None
    late_login_alert_enabled: bool | None = None
    is_active: bool | None = None


class AttendancePolicyRead(BaseModel):
    id: uuid.UUID
    name: str
    department_id: uuid.UUID | None = None
    department_name: str | None = None
    shift_id: uuid.UUID | None = None
    shift_name: str | None = None
    standard_daily_hours: float
    login_grace_minutes: int
    late_threshold_minutes: int
    half_day_threshold_hours: float
    early_logout_threshold_minutes: int
    overtime_enabled: bool
    overtime_threshold_hours: float
    min_working_hours_for_present: float
    weekly_off_days: list[str]
    holiday_handling: str
    calculation_method: str
    missing_logout_handling: str
    late_login_alert_enabled: bool
    is_active: bool
    created_at: datetime
    updated_at: datetime


class WeeklyOffConfigCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    department_id: uuid.UUID | None = None
    employee_id: uuid.UUID | None = None
    weekly_off_days: list[str] = Field(default_factory=lambda: ["sat", "sun"])
    alternate_saturdays: bool = False
    effective_from: date
    is_active: bool = True


class WeeklyOffConfigRead(BaseModel):
    id: uuid.UUID
    name: str
    department_id: uuid.UUID | None = None
    department_name: str | None = None
    employee_id: uuid.UUID | None = None
    employee_name: str | None = None
    weekly_off_days: list[str]
    alternate_saturdays: bool
    effective_from: date
    is_active: bool


class AttendanceTimelineItem(BaseModel):
    timestamp: datetime
    event_kind: str
    title: str
    source: Literal["actual_timestamp", "system_calculated"] = "actual_timestamp"
    details: str | None = None


class AttendanceDetailViewResponse(BaseModel):
    attendance_id: uuid.UUID | None = None
    employee_id: uuid.UUID
    employee_code: str
    employee_name: str
    department_name: str
    designation: str
    attendance_date: date
    assigned_shift: str | None = None
    scheduled_login_time: datetime | None = None
    actual_first_login: datetime | None = None
    scheduled_logout_time: datetime | None = None
    actual_last_logout: datetime | None = None
    total_tracked_minutes: int
    active_minutes: int
    idle_minutes: int
    break_minutes: int
    late_arrival_minutes: int
    early_departure_minutes: int
    status: AttendanceStatus
    is_verified: bool
    is_regularized: bool
    notes: str | None = None
    timeline: list[AttendanceTimelineItem]


class AttendanceDirectCorrectionRequest(BaseModel):
    check_in_at: datetime | None = None
    check_out_at: datetime | None = None
    break_duration_minutes: int | None = Field(default=None, ge=0, le=600)
    status: AttendanceStatus | None = None
    reason: str = Field(min_length=3, max_length=500)


class AttendanceCorrectionCreate(BaseModel):
    attendance_date: date
    request_type: CorrectionRequestType
    requested_check_in_at: datetime | None = None
    requested_check_out_at: datetime | None = None
    requested_status: AttendanceStatus | None = None
    requested_break_minutes: int | None = Field(default=None, ge=0, le=600)
    reason: str = Field(min_length=3, max_length=1000)


class AttendanceCorrectionDecision(BaseModel):
    review_comments: str | None = Field(default=None, max_length=1000)


class AttendanceCorrectionRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_name: str
    attendance_id: uuid.UUID | None = None
    attendance_date: date
    request_type: CorrectionRequestType
    requested_check_in_at: datetime | None = None
    requested_check_out_at: datetime | None = None
    requested_status: AttendanceStatus | None = None
    requested_break_minutes: int | None = None
    reason: str
    attachment_name: str | None = None
    status: CorrectionStatus
    original_snapshot_json: dict[str, Any] | None = None
    corrected_snapshot_json: dict[str, Any] | None = None
    reviewer_name: str | None = None
    review_comments: str | None = None
    reviewed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class AttendanceAuditLogRead(BaseModel):
    id: uuid.UUID
    attendance_id: uuid.UUID | None = None
    correction_request_id: uuid.UUID | None = None
    employee_id: uuid.UUID | None = None
    actor_email: str | None = None
    action: str
    original_data_json: dict[str, Any] | None = None
    new_data_json: dict[str, Any] | None = None
    details: str | None = None
    occurred_at: datetime


class LeaveTypeCreate(BaseModel):
    code: str = Field(min_length=2, max_length=40)
    name: str = Field(min_length=2, max_length=100)
    description: str | None = None
    annual_allocation: float = Field(default=12.0, ge=0, le=365)
    carry_forward_enabled: bool = False
    max_carry_forward_days: float = Field(default=0.0, ge=0, le=365)
    is_paid: bool = True
    is_enabled: bool = True
    min_duration_days: float = Field(default=0.5, gt=0, le=30)
    max_duration_days: float = Field(default=30.0, gt=0, le=365)
    requires_document: bool = False
    legacy_enum: LeaveType | None = None


class LeaveTypeUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = None
    annual_allocation: float | None = Field(default=None, ge=0, le=365)
    carry_forward_enabled: bool | None = None
    max_carry_forward_days: float | None = Field(default=None, ge=0, le=365)
    is_paid: bool | None = None
    is_enabled: bool | None = None
    min_duration_days: float | None = Field(default=None, gt=0, le=30)
    max_duration_days: float | None = Field(default=None, gt=0, le=365)
    requires_document: bool | None = None


class LeaveTypeRead(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    description: str | None = None
    annual_allocation: float
    carry_forward_enabled: bool
    max_carry_forward_days: float
    is_paid: bool
    is_enabled: bool
    min_duration_days: float
    max_duration_days: float
    requires_document: bool
    legacy_enum: LeaveType | None = None


class LeaveBalanceRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_name: str
    leave_type_id: uuid.UUID
    leave_type_code: str
    leave_type_name: str
    is_paid: bool
    year: int
    allocated_days: float
    carried_forward_days: float
    used_days: float
    pending_days: float
    remaining_days: float


class LeaveApplicationCreate(BaseModel):
    employee_id: uuid.UUID | None = None
    leave_type_id: uuid.UUID | None = None
    leave_type: LeaveType | None = None
    start_date: date
    end_date: date
    is_half_day: bool = False
    half_day_session: Literal["first_half", "second_half"] | None = None
    reason: str = Field(min_length=3, max_length=1000)


class LeaveApprovalHistoryRead(BaseModel):
    id: uuid.UUID
    actor_name: str
    action: str
    comments: str | None = None
    occurred_at: datetime


class LeaveApplicationRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str
    employee_code: str
    department_name: str
    leave_type: LeaveType
    leave_type_config_id: uuid.UUID | None = None
    leave_type_name: str
    start_date: date
    end_date: date
    number_of_days: float
    is_half_day: bool
    half_day_session: str | None = None
    reason: str
    attachment_name: str | None = None
    request_date: date
    approval_status: LeaveApprovalStatus
    admin_comments: str | None = None
    info_requested_message: str | None = None
    reviewed_at: datetime | None = None
    cancelled_at: datetime | None = None
    approvals: list[LeaveApprovalHistoryRead] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class LeaveRejectRequest(BaseModel):
    admin_comments: str = Field(min_length=3, max_length=1000)


class LeaveInfoRequest(BaseModel):
    message: str = Field(min_length=3, max_length=1000)


class LeaveAnalyticsSummary(BaseModel):
    total_requests: int
    pending_approvals: int
    approved_leaves: int
    rejected_leaves: int
    cancelled_leaves: int
    employees_currently_on_leave: int
    monthly_trends: list[dict[str, Any]]
    department_distribution: list[dict[str, Any]]
    type_distribution: list[dict[str, Any]]
