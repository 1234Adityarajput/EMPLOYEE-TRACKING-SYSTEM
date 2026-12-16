import os
import uuid
from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from typing import Any

from fastapi import UploadFile
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.exceptions import (
    AppException,
    AuthorizationError,
    ConflictError,
    NotFoundError,
)
from app.models.agent_tracking import WorkBreak
from app.models.attendance import (
    Attendance,
    AttendanceStatus,
    LeaveApprovalStatus,
    LeaveRequest,
    LeaveType,
)
from app.models.department import Department
from app.models.employee import Employee
from app.models.monitoring import ActivityEvent
from app.models.phase11_attendance_leave import (
    AttendanceAuditLog,
    AttendanceCorrectionRequest,
    AttendancePolicy,
    CorrectionStatus,
    LeaveApproval,
    LeaveBalance,
    LeaveTypeConfig,
    WeeklyOffConfiguration,
)
from app.models.task_management import NotificationCategory
from app.models.user import User, UserRole
from app.models.work_session import WorkSession
from app.schemas.phase11_attendance_leave import (
    AttendanceAuditLogRead,
    AttendanceCorrectionCreate,
    AttendanceCorrectionDecision,
    AttendanceCorrectionRead,
    AttendanceDetailViewResponse,
    AttendanceDirectCorrectionRequest,
    AttendancePolicyCreate,
    AttendancePolicyRead,
    AttendancePolicyUpdate,
    AttendanceTimelineItem,
    LeaveAnalyticsSummary,
    LeaveApplicationCreate,
    LeaveApplicationRead,
    LeaveApprovalHistoryRead,
    LeaveBalanceRead,
    LeaveTypeCreate,
    LeaveTypeRead,
    LeaveTypeUpdate,
    WeeklyOffConfigCreate,
    WeeklyOffConfigRead,
)
from app.services.attendance_calculator import (
    _ensure_utc,
    _safe_zone,
    recalculate_attendance_for_employee_date,
    resolve_effective_rule,
)
from app.services.productivity_engine import (
    AccessScope,
    assert_employee_access,
    assert_org_or_manager_access,
    resolve_access_scope,
)
from app.services.task_service import create_notification_once

MAX_DOC_BYTES = 10 * 1024 * 1024
ALLOWED_DOC_EXTS = {".pdf", ".png", ".jpg", ".jpeg", ".txt", ".docx"}

DEFAULT_LEAVE_TYPES = [
    ("CASUAL", "Casual Leave", 12.0, False, 0.0, True, 0.5, 10.0, False, LeaveType.CASUAL),
    ("SICK", "Sick Leave", 10.0, False, 0.0, True, 0.5, 15.0, True, LeaveType.SICK),
    ("EARNED", "Earned Leave", 15.0, True, 15.0, True, 1.0, 30.0, False, LeaveType.EARNED),
    ("PAID", "Paid Leave", 10.0, False, 0.0, True, 0.5, 15.0, False, LeaveType.PAID),
    ("UNPAID", "Unpaid Leave", 30.0, False, 0.0, False, 0.5, 60.0, False, LeaveType.UNPAID),
    ("EMERGENCY", "Emergency Leave", 5.0, False, 0.0, True, 0.5, 5.0, False, LeaveType.EMERGENCY),
    ("OTHER", "Other", 5.0, False, 0.0, True, 0.5, 15.0, False, LeaveType.OTHER),
]


def _get_doc_root(subdir: str) -> Path:
    configured = os.getenv("WORKFORCE360_UPLOAD_DIR")
    if configured:
        root = Path(configured) / subdir
    else:
        root = Path(__file__).resolve().parents[3] / "uploads" / subdir
    root.mkdir(parents=True, exist_ok=True)
    return root


def _safe_doc_path(subdir: str, key: str) -> Path:
    root = _get_doc_root(subdir).resolve()
    target = (root / key).resolve()
    if not target.is_relative_to(root):
        raise AuthorizationError("Invalid document storage key.")
    return target


async def _save_uploaded_doc(subdir: str, entity_id: uuid.UUID, file: UploadFile) -> tuple[str, str]:
    filename = Path(file.filename or "document.pdf").name
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_DOC_EXTS:
        raise AppException(
            message=f"Unsupported file extension '{ext}'. Allowed: {sorted(ALLOWED_DOC_EXTS)}",
            code="UNSUPPORTED_FILE_TYPE",
        )
    content = await file.read()
    if len(content) > MAX_DOC_BYTES:
        raise AppException(
            message="Supporting document exceeds 10 MB limit.",
            code="FILE_TOO_LARGE",
        )
    rel_key = f"{entity_id}/{uuid.uuid4().hex}{ext}"
    dest = _safe_doc_path(subdir, rel_key)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(content)
    return rel_key, filename


def _emp_user_id(db: Session, emp: Employee) -> uuid.UUID | None:
    if emp.user_id is not None:
        return emp.user_id
    return db.scalar(
        select(User.id).where(func.lower(User.email) == emp.login_email.lower())
    )


def _approver_user_ids(db: Session, emp: Employee) -> list[uuid.UUID]:
    ids: set[uuid.UUID] = set()
    admins = db.scalars(
        select(User.id).where(User.role == UserRole.ADMIN, User.is_active.is_(True))
    ).all()
    ids.update(admins)
    if emp.reporting_manager_id is not None:
        mgr_emp = db.scalar(select(Employee).where(Employee.id == emp.reporting_manager_id))
        if mgr_emp is not None:
            uid = _emp_user_id(db, mgr_emp)
            if uid is not None:
                ids.add(uid)
    if emp.department is not None:
        dept_mgrs = db.scalars(
            select(User.id).where(
                User.role == UserRole.MANAGER,
                User.is_active.is_(True),
                func.lower(User.department) == emp.department.name.lower(),
            )
        ).all()
        ids.update(dept_mgrs)
    return list(ids)


def record_attendance_audit(
    db: Session,
    *,
    actor: User | None,
    action: str,
    employee_id: uuid.UUID | None = None,
    attendance_id: uuid.UUID | None = None,
    correction_request_id: uuid.UUID | None = None,
    original_data: dict[str, Any] | None = None,
    new_data: dict[str, Any] | None = None,
    details: str | None = None,
) -> None:
    db.add(
        AttendanceAuditLog(
            attendance_id=attendance_id,
            correction_request_id=correction_request_id,
            employee_id=employee_id,
            actor_user_id=actor.id if actor else None,
            actor_email=actor.email if actor else "system@workforce360.local",
            action=action[:60],
            original_data_json=original_data,
            new_data_json=new_data,
            details=details[:400] if details else None,
            occurred_at=datetime.now(UTC),
        )
    )


# ==================== POLICIES & WEEKLY OFFS ====================


def _to_policy_read(p: AttendancePolicy) -> AttendancePolicyRead:
    return AttendancePolicyRead(
        id=p.id,
        name=p.name,
        department_id=p.department_id,
        department_name=p.department.name if p.department else None,
        shift_id=p.shift_id,
        shift_name=p.shift.name if p.shift else None,
        standard_daily_hours=p.standard_daily_hours,
        login_grace_minutes=p.login_grace_minutes,
        late_threshold_minutes=p.late_threshold_minutes,
        half_day_threshold_hours=p.half_day_threshold_hours,
        early_logout_threshold_minutes=p.early_logout_threshold_minutes,
        overtime_enabled=p.overtime_enabled,
        overtime_threshold_hours=p.overtime_threshold_hours,
        min_working_hours_for_present=p.min_working_hours_for_present,
        weekly_off_days=p.weekly_off_days or ["sat", "sun"],
        holiday_handling=p.holiday_handling,
        calculation_method=p.calculation_method,
        missing_logout_handling=p.missing_logout_handling,
        late_login_alert_enabled=p.late_login_alert_enabled,
        is_active=p.is_active,
        created_at=p.created_at,
        updated_at=p.updated_at,
    )


def list_attendance_policies(db: Session) -> list[AttendancePolicyRead]:
    rows = db.scalars(
        select(AttendancePolicy)
        .options(selectinload(AttendancePolicy.department), selectinload(AttendancePolicy.shift))
        .order_by(AttendancePolicy.created_at.desc())
    ).all()
    return [_to_policy_read(p) for p in rows]


def create_attendance_policy(
    db: Session, payload: AttendancePolicyCreate, actor: User
) -> AttendancePolicyRead:
    p = AttendancePolicy(
        name=payload.name.strip(),
        department_id=payload.department_id,
        shift_id=payload.shift_id,
        standard_daily_hours=payload.standard_daily_hours,
        login_grace_minutes=payload.login_grace_minutes,
        late_threshold_minutes=payload.late_threshold_minutes,
        half_day_threshold_hours=payload.half_day_threshold_hours,
        early_logout_threshold_minutes=payload.early_logout_threshold_minutes,
        overtime_enabled=payload.overtime_enabled,
        overtime_threshold_hours=payload.overtime_threshold_hours,
        min_working_hours_for_present=payload.min_working_hours_for_present,
        weekly_off_days=[d.lower() for d in payload.weekly_off_days],
        holiday_handling=payload.holiday_handling,
        calculation_method=payload.calculation_method,
        missing_logout_handling=payload.missing_logout_handling,
        late_login_alert_enabled=payload.late_login_alert_enabled,
        is_active=payload.is_active,
        updated_by_user_id=actor.id,
    )
    db.add(p)
    db.flush()
    record_attendance_audit(
        db,
        actor=actor,
        action="policy_created",
        details=f"Created attendance policy '{p.name}'",
    )
    db.commit()
    loaded = db.scalar(
        select(AttendancePolicy)
        .where(AttendancePolicy.id == p.id)
        .options(selectinload(AttendancePolicy.department), selectinload(AttendancePolicy.shift))
    )
    return _to_policy_read(loaded)  # type: ignore[arg-type]


def update_attendance_policy(
    db: Session, policy_id: uuid.UUID, payload: AttendancePolicyUpdate, actor: User
) -> AttendancePolicyRead:
    p = db.scalar(
        select(AttendancePolicy)
        .where(AttendancePolicy.id == policy_id)
        .options(selectinload(AttendancePolicy.department), selectinload(AttendancePolicy.shift))
    )
    if p is None:
        raise NotFoundError("Attendance policy not found.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        if field == "weekly_off_days" and val is not None:
            setattr(p, field, [d.lower() for d in val])
        elif field == "name" and val is not None:
            setattr(p, field, val.strip())
        else:
            setattr(p, field, val)
    p.updated_by_user_id = actor.id
    record_attendance_audit(
        db,
        actor=actor,
        action="policy_updated",
        details=f"Updated attendance policy '{p.name}'",
    )
    db.commit()
    db.refresh(p)
    return _to_policy_read(p)


def delete_attendance_policy(db: Session, policy_id: uuid.UUID, actor: User) -> None:
    p = db.scalar(select(AttendancePolicy).where(AttendancePolicy.id == policy_id))
    if p is None:
        raise NotFoundError("Attendance policy not found.")
    record_attendance_audit(
        db, actor=actor, action="policy_deleted", details=f"Deleted policy '{p.name}'"
    )
    db.delete(p)
    db.commit()


def list_weekly_off_configs(db: Session) -> list[WeeklyOffConfigRead]:
    rows = db.scalars(
        select(WeeklyOffConfiguration)
        .options(
            selectinload(WeeklyOffConfiguration.department),
            selectinload(WeeklyOffConfiguration.employee),
        )
        .order_by(WeeklyOffConfiguration.effective_from.desc())
    ).all()
    return [
        WeeklyOffConfigRead(
            id=w.id,
            name=w.name,
            department_id=w.department_id,
            department_name=w.department.name if w.department else None,
            employee_id=w.employee_id,
            employee_name=f"{w.employee.first_name} {w.employee.last_name}".strip() if w.employee else None,
            weekly_off_days=w.weekly_off_days,
            alternate_saturdays=w.alternate_saturdays,
            effective_from=w.effective_from,
            is_active=w.is_active,
        )
        for w in rows
    ]


def create_weekly_off_config(
    db: Session, payload: WeeklyOffConfigCreate, actor: User
) -> WeeklyOffConfigRead:
    w = WeeklyOffConfiguration(
        name=payload.name.strip(),
        department_id=payload.department_id,
        employee_id=payload.employee_id,
        weekly_off_days=[d.lower() for d in payload.weekly_off_days],
        alternate_saturdays=payload.alternate_saturdays,
        effective_from=payload.effective_from,
        is_active=payload.is_active,
    )
    db.add(w)
    record_attendance_audit(
        db, actor=actor, action="weekly_off_created", details=f"Created weekly off '{w.name}'"
    )
    db.commit()
    loaded = db.scalar(
        select(WeeklyOffConfiguration)
        .where(WeeklyOffConfiguration.id == w.id)
        .options(
            selectinload(WeeklyOffConfiguration.department),
            selectinload(WeeklyOffConfiguration.employee),
        )
    )
    assert loaded is not None
    return WeeklyOffConfigRead(
        id=loaded.id,
        name=loaded.name,
        department_id=loaded.department_id,
        department_name=loaded.department.name if loaded.department else None,
        employee_id=loaded.employee_id,
        employee_name=f"{loaded.employee.first_name} {loaded.employee.last_name}".strip() if loaded.employee else None,
        weekly_off_days=loaded.weekly_off_days,
        alternate_saturdays=loaded.alternate_saturdays,
        effective_from=loaded.effective_from,
        is_active=loaded.is_active,
    )


def delete_weekly_off_config(db: Session, config_id: uuid.UUID, actor: User) -> None:
    w = db.scalar(select(WeeklyOffConfiguration).where(WeeklyOffConfiguration.id == config_id))
    if w is None:
        raise NotFoundError("Weekly off configuration not found.")
    record_attendance_audit(
        db, actor=actor, action="weekly_off_deleted", details=f"Deleted weekly off '{w.name}'"
    )
    db.delete(w)
    db.commit()


# ==================== ATTENDANCE DETAIL & REGULARIZATION ====================


def get_attendance_detail_view(
    db: Session, scope: AccessScope, employee_id: uuid.UUID, target_date: date
) -> AttendanceDetailViewResponse:
    assert_employee_access(scope, employee_id)
    emp = db.scalar(
        select(Employee)
        .where(Employee.id == employee_id)
        .options(selectinload(Employee.department), selectinload(Employee.work_configuration))
    )
    if emp is None:
        raise NotFoundError("Employee not found.")

    rule = resolve_effective_rule(db, emp, target_date)
    tz = _safe_zone(rule.timezone)
    sched_start_local = datetime.combine(target_date, rule.start_time, tzinfo=tz)
    end_d = target_date + timedelta(days=1) if rule.is_overnight else target_date
    sched_end_local = datetime.combine(end_d, rule.end_time, tzinfo=tz)
    if sched_end_local <= sched_start_local:
        sched_end_local += timedelta(days=1)
    sched_start_utc = sched_start_local.astimezone(UTC)
    sched_end_utc = sched_end_local.astimezone(UTC)

    att = db.scalar(
        select(Attendance).where(
            Attendance.employee_id == employee_id,
            Attendance.attendance_date == target_date,
        )
    )

    win_start = sched_start_utc - timedelta(hours=4)
    win_end = sched_end_utc + timedelta(hours=6)
    if rule.is_flexible:
        win_start = datetime.combine(target_date, time.min, tzinfo=tz).astimezone(UTC)
        win_end = datetime.combine(target_date, time.max, tzinfo=tz).astimezone(UTC)

    sessions = db.scalars(
        select(WorkSession)
        .where(
            WorkSession.employee_id == employee_id,
            WorkSession.started_at >= win_start,
            WorkSession.started_at <= win_end,
        )
        .order_by(WorkSession.started_at.asc())
    ).all()
    breaks = db.scalars(
        select(WorkBreak)
        .where(
            WorkBreak.employee_id == employee_id,
            WorkBreak.started_at >= win_start,
            WorkBreak.started_at <= win_end,
        )
        .order_by(WorkBreak.started_at.asc())
    ).all()
    events = db.scalars(
        select(ActivityEvent)
        .where(
            ActivityEvent.employee_id == employee_id,
            ActivityEvent.occurred_at >= win_start,
            ActivityEvent.occurred_at <= win_end,
        )
        .order_by(ActivityEvent.occurred_at.asc())
        .limit(80)
    ).all()

    timeline: list[AttendanceTimelineItem] = [
        AttendanceTimelineItem(
            timestamp=sched_start_utc,
            event_kind="scheduled_start",
            title=f"Scheduled Shift Start ({rule.shift_name or rule.schedule_name or 'Default'})",
            source="system_calculated",
            details=f"Grace period: {rule.grace_period_minutes}m · TZ: {rule.timezone}",
        ),
        AttendanceTimelineItem(
            timestamp=sched_end_utc,
            event_kind="scheduled_end",
            title="Scheduled Shift End",
            source="system_calculated",
        ),
    ]

    for ws in sessions:
        timeline.append(
            AttendanceTimelineItem(
                timestamp=_ensure_utc(ws.started_at),
                event_kind="session_started",
                title="Work Session Started",
                source="actual_timestamp",
                details=f"Active {ws.active_seconds // 60}m · Idle {ws.idle_seconds // 60}m",
            )
        )
        if ws.ended_at is not None:
            timeline.append(
                AttendanceTimelineItem(
                    timestamp=_ensure_utc(ws.ended_at),
                    event_kind="session_ended",
                    title="Work Session Ended",
                    source="actual_timestamp",
                )
            )

    for br in breaks:
        timeline.append(
            AttendanceTimelineItem(
                timestamp=_ensure_utc(br.started_at),
                event_kind="break_started",
                title=f"Break Started ({br.break_type.value})",
                source="actual_timestamp",
                details=br.reason,
            )
        )
        if br.ended_at is not None:
            timeline.append(
                AttendanceTimelineItem(
                    timestamp=_ensure_utc(br.ended_at),
                    event_kind="break_ended",
                    title=f"Break Ended ({br.duration_seconds // 60}m)",
                    source="actual_timestamp",
                )
            )

    for ev in events:
        timeline.append(
            AttendanceTimelineItem(
                timestamp=_ensure_utc(ev.occurred_at),
                event_kind=ev.event_type.value.lower(),
                title=f"Tracking Event: {ev.event_type.value}",
                source="actual_timestamp",
                details=ev.application_name or f"Duration {ev.duration_seconds}s",
            )
        )

    timeline.sort(key=lambda item: item.timestamp)

    return AttendanceDetailViewResponse(
        attendance_id=att.id if att else None,
        employee_id=emp.id,
        employee_code=emp.employee_code,
        employee_name=f"{emp.first_name} {emp.last_name}".strip(),
        department_name=emp.department.name if emp.department else "Unassigned",
        designation=emp.designation,
        attendance_date=target_date,
        assigned_shift=att.shift_name if att else (rule.shift_name or rule.schedule_name),
        scheduled_login_time=sched_start_utc,
        actual_first_login=att.check_in_at if att else (_ensure_utc(sessions[0].started_at) if sessions else None),
        scheduled_logout_time=sched_end_utc,
        actual_last_logout=att.check_out_at if att else None,
        total_tracked_minutes=att.total_working_minutes if att else 0,
        active_minutes=att.active_minutes if att else sum(s.active_seconds for s in sessions) // 60,
        idle_minutes=att.idle_minutes if att else sum(s.idle_seconds for s in sessions) // 60,
        break_minutes=att.break_duration_minutes if att else sum(s.break_seconds for s in sessions) // 60,
        late_arrival_minutes=att.late_duration_minutes if att else 0,
        early_departure_minutes=att.early_departure_minutes if att else 0,
        status=att.status if att else AttendanceStatus.PENDING_VERIFICATION,
        is_verified=att.is_verified if att else False,
        is_regularized=att.is_regularized if att else False,
        notes=att.notes if att else None,
        timeline=timeline,
    )


def _snapshot_attendance(att: Attendance | None) -> dict[str, Any] | None:
    if att is None:
        return None
    return {
        "check_in_at": att.check_in_at.isoformat() if att.check_in_at else None,
        "check_out_at": att.check_out_at.isoformat() if att.check_out_at else None,
        "total_working_minutes": att.total_working_minutes,
        "break_duration_minutes": att.break_duration_minutes,
        "late_duration_minutes": att.late_duration_minutes,
        "early_departure_minutes": att.early_departure_minutes,
        "status": att.status.value,
        "notes": att.notes,
    }


def _to_correction_read(c: AttendanceCorrectionRequest) -> AttendanceCorrectionRead:
    emp = c.employee
    return AttendanceCorrectionRead(
        id=c.id,
        employee_id=c.employee_id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip() if emp else "Unknown",
        employee_code=emp.employee_code if emp else "—",
        department_name=emp.department.name if emp and emp.department else "Unassigned",
        attendance_id=c.attendance_id,
        attendance_date=c.attendance_date,
        request_type=c.request_type,
        requested_check_in_at=c.requested_check_in_at,
        requested_check_out_at=c.requested_check_out_at,
        requested_status=c.requested_status,
        requested_break_minutes=c.requested_break_minutes,
        reason=c.reason,
        attachment_name=c.attachment_name,
        status=c.status,
        original_snapshot_json=c.original_snapshot_json,
        corrected_snapshot_json=c.corrected_snapshot_json,
        reviewer_name=c.reviewer_name,
        review_comments=c.review_comments,
        reviewed_at=c.reviewed_at,
        created_at=c.created_at,
        updated_at=c.updated_at,
    )


def list_correction_requests(
    db: Session, scope: AccessScope, status_filter: CorrectionStatus | None = None
) -> list[AttendanceCorrectionRead]:
    stmt = (
        select(AttendanceCorrectionRequest)
        .options(
            selectinload(AttendanceCorrectionRequest.employee).selectinload(Employee.department)
        )
        .order_by(AttendanceCorrectionRequest.created_at.desc())
    )
    if not scope.is_org_wide:
        if not scope.allowed_employee_ids:
            return []
        stmt = stmt.where(AttendanceCorrectionRequest.employee_id.in_(scope.allowed_employee_ids))
    if status_filter is not None:
        stmt = stmt.where(AttendanceCorrectionRequest.status == status_filter)
    rows = db.scalars(stmt).all()
    return [_to_correction_read(r) for r in rows]


def submit_correction_request(
    db: Session,
    scope: AccessScope,
    payload: AttendanceCorrectionCreate,
    actor: User,
    employee_id: uuid.UUID | None = None,
) -> AttendanceCorrectionRead:
    target_emp_id = employee_id or scope.self_employee_id
    if target_emp_id is None:
        raise NotFoundError("No employee profile linked to submit correction.")
    assert_employee_access(scope, target_emp_id)

    emp = db.scalar(
        select(Employee)
        .where(Employee.id == target_emp_id)
        .options(selectinload(Employee.department))
    )
    if emp is None:
        raise NotFoundError("Employee not found.")

    if (
        payload.requested_check_in_at
        and payload.requested_check_out_at
        and payload.requested_check_out_at <= payload.requested_check_in_at
    ):
        raise AppException(
            message="Requested logout time must be after login time.",
            code="INVALID_CORRECTION_TIMESTAMPS",
        )

    att = db.scalar(
        select(Attendance).where(
            Attendance.employee_id == emp.id,
            Attendance.attendance_date == payload.attendance_date,
        )
    )
    req = AttendanceCorrectionRequest(
        employee_id=emp.id,
        attendance_id=att.id if att else None,
        attendance_date=payload.attendance_date,
        request_type=payload.request_type,
        requested_check_in_at=payload.requested_check_in_at,
        requested_check_out_at=payload.requested_check_out_at,
        requested_status=payload.requested_status,
        requested_break_minutes=payload.requested_break_minutes,
        reason=payload.reason.strip(),
        status=CorrectionStatus.PENDING,
        original_snapshot_json=_snapshot_attendance(att),
    )
    db.add(req)
    db.flush()

    record_attendance_audit(
        db,
        actor=actor,
        action="correction_submitted",
        employee_id=emp.id,
        attendance_id=att.id if att else None,
        correction_request_id=req.id,
        original_data=req.original_snapshot_json,
        details=f"Submitted {payload.request_type.value} correction for {payload.attendance_date.isoformat()}",
    )

    for uid in _approver_user_ids(db, emp):
        if uid != actor.id:
            create_notification_once(
                db,
                recipient_user_id=uid,
                employee_id=emp.id,
                category=NotificationCategory.CORRECTION_SUBMITTED,
                title="Attendance Correction Requested",
                message=f"{emp.first_name} {emp.last_name} requested regularization for {payload.attendance_date.isoformat()}.",
                dedup_key=f"corr_sub:{req.id}:{uid}",
            )

    db.commit()
    loaded = db.scalar(
        select(AttendanceCorrectionRequest)
        .where(AttendanceCorrectionRequest.id == req.id)
        .options(selectinload(AttendanceCorrectionRequest.employee).selectinload(Employee.department))
    )
    return _to_correction_read(loaded)  # type: ignore[arg-type]


async def upload_correction_attachment(
    db: Session,
    scope: AccessScope,
    request_id: uuid.UUID,
    file: UploadFile,
) -> AttendanceCorrectionRead:
    req = db.scalar(
        select(AttendanceCorrectionRequest)
        .where(AttendanceCorrectionRequest.id == request_id)
        .options(selectinload(AttendanceCorrectionRequest.employee).selectinload(Employee.department))
    )
    if req is None:
        raise NotFoundError("Correction request not found.")
    assert_employee_access(scope, req.employee_id)
    key, fname = await _save_uploaded_doc("attendance_corrections", req.id, file)
    req.attachment_key = key
    req.attachment_name = fname
    db.commit()
    db.refresh(req)
    return _to_correction_read(req)


def _apply_regularization_to_attendance(
    db: Session,
    *,
    emp: Employee,
    att: Attendance | None,
    target_date: date,
    check_in: datetime | None,
    check_out: datetime | None,
    break_mins: int | None,
    status_val: AttendanceStatus | None,
    note_text: str,
) -> Attendance:
    rule = resolve_effective_rule(db, emp, target_date)
    record = att or Attendance(employee_id=emp.id, attendance_date=target_date)
    if check_in is not None:
        record.check_in_at = _ensure_utc(check_in)
    if check_out is not None:
        record.check_out_at = _ensure_utc(check_out)
    if break_mins is not None:
        record.break_duration_minutes = break_mins

    if record.check_in_at is not None and record.check_out_at is not None:
        span_mins = max(
            0,
            int((_ensure_utc(record.check_out_at) - _ensure_utc(record.check_in_at)).total_seconds() // 60),
        )
        record.total_working_minutes = max(0, span_mins - record.break_duration_minutes)

    if status_val is not None:
        record.status = status_val
    elif record.status in (AttendanceStatus.ABSENT, AttendanceStatus.PENDING_VERIFICATION):
        record.status = AttendanceStatus.PRESENT

    record.schedule_name = record.schedule_name or rule.schedule_name
    record.shift_name = record.shift_name or rule.shift_name
    record.is_overnight = rule.is_overnight
    record.is_verified = True
    record.is_regularized = True
    record.notes = note_text
    db.add(record)
    db.flush()
    return record


def decide_correction_request(
    db: Session,
    scope: AccessScope,
    request_id: uuid.UUID,
    approve: bool,
    payload: AttendanceCorrectionDecision,
    actor: User,
) -> AttendanceCorrectionRead:
    assert_org_or_manager_access(scope)
    req = db.scalar(
        select(AttendanceCorrectionRequest)
        .where(AttendanceCorrectionRequest.id == request_id)
        .options(
            selectinload(AttendanceCorrectionRequest.employee).selectinload(Employee.department),
            selectinload(AttendanceCorrectionRequest.employee).selectinload(Employee.work_configuration),
        )
    )
    if req is None:
        raise NotFoundError("Correction request not found.")
    assert_employee_access(scope, req.employee_id)
    if req.status != CorrectionStatus.PENDING:
        raise ConflictError("This correction request has already been reviewed.")

    if not approve and not (payload.review_comments and payload.review_comments.strip()):
        raise AppException(
            message="Rejection comments are required when rejecting a correction request.",
            code="REJECTION_REASON_REQUIRED",
        )

    now = datetime.now(UTC)
    req.reviewed_by_user_id = actor.id
    req.reviewer_name = actor.full_name
    req.review_comments = payload.review_comments.strip() if payload.review_comments else None
    req.reviewed_at = now

    if approve:
        att = db.scalar(
            select(Attendance).where(
                Attendance.employee_id == req.employee_id,
                Attendance.attendance_date == req.attendance_date,
            )
        )
        if req.original_snapshot_json is None:
            req.original_snapshot_json = _snapshot_attendance(att)
        updated_att = _apply_regularization_to_attendance(
            db,
            emp=req.employee,
            att=att,
            target_date=req.attendance_date,
            check_in=req.requested_check_in_at,
            check_out=req.requested_check_out_at,
            break_mins=req.requested_break_minutes,
            status_val=req.requested_status,
            note_text=f"Regularized ({req.request_type.value}): {req.reason}",
        )
        req.attendance_id = updated_att.id
        req.status = CorrectionStatus.APPROVED
        req.corrected_snapshot_json = _snapshot_attendance(updated_att)

        record_attendance_audit(
            db,
            actor=actor,
            action="correction_approved",
            employee_id=req.employee_id,
            attendance_id=updated_att.id,
            correction_request_id=req.id,
            original_data=req.original_snapshot_json,
            new_data=req.corrected_snapshot_json,
            details=f"Approved regularization for {req.attendance_date.isoformat()}",
        )
        emp_uid = _emp_user_id(db, req.employee)
        create_notification_once(
            db,
            recipient_user_id=emp_uid,
            employee_id=req.employee_id,
            category=NotificationCategory.CORRECTION_APPROVED,
            title="Attendance Regularization Approved",
            message=f"Your attendance correction for {req.attendance_date.isoformat()} was approved.",
            dedup_key=f"corr_app:{req.id}",
        )
    else:
        req.status = CorrectionStatus.REJECTED
        record_attendance_audit(
            db,
            actor=actor,
            action="correction_rejected",
            employee_id=req.employee_id,
            attendance_id=req.attendance_id,
            correction_request_id=req.id,
            original_data=req.original_snapshot_json,
            details=f"Rejected regularization: {req.review_comments}",
        )
        emp_uid = _emp_user_id(db, req.employee)
        create_notification_once(
            db,
            recipient_user_id=emp_uid,
            employee_id=req.employee_id,
            category=NotificationCategory.CORRECTION_REJECTED,
            title="Attendance Regularization Rejected",
            message=f"Your correction for {req.attendance_date.isoformat()} was rejected: {req.review_comments}",
            dedup_key=f"corr_rej:{req.id}",
        )

    db.commit()
    db.refresh(req)
    return _to_correction_read(req)


def apply_direct_attendance_correction(
    db: Session,
    scope: AccessScope,
    attendance_id: uuid.UUID,
    payload: AttendanceDirectCorrectionRequest,
    actor: User,
) -> Attendance:
    assert_org_or_manager_access(scope)
    att = db.scalar(
        select(Attendance)
        .where(Attendance.id == attendance_id)
        .options(
            selectinload(Attendance.employee).selectinload(Employee.department),
            selectinload(Attendance.employee).selectinload(Employee.work_configuration),
        )
    )
    if att is None:
        raise NotFoundError("Attendance record not found.")
    assert_employee_access(scope, att.employee_id)

    orig = _snapshot_attendance(att)
    updated = _apply_regularization_to_attendance(
        db,
        emp=att.employee,
        att=att,
        target_date=att.attendance_date,
        check_in=payload.check_in_at,
        check_out=payload.check_out_at,
        break_mins=payload.break_duration_minutes,
        status_val=payload.status,
        note_text=f"Admin/Manager correction: {payload.reason.strip()}",
    )
    record_attendance_audit(
        db,
        actor=actor,
        action="direct_correction",
        employee_id=att.employee_id,
        attendance_id=updated.id,
        original_data=orig,
        new_data=_snapshot_attendance(updated),
        details=payload.reason.strip(),
    )
    db.commit()
    db.refresh(updated)
    return updated


def list_attendance_audit_logs(
    db: Session, scope: AccessScope, limit: int = 100
) -> list[AttendanceAuditLogRead]:
    assert_org_or_manager_access(scope)
    stmt = select(AttendanceAuditLog).order_by(AttendanceAuditLog.occurred_at.desc()).limit(limit)
    if not scope.is_org_wide and scope.allowed_employee_ids is not None:
        stmt = stmt.where(
            or_(
                AttendanceAuditLog.employee_id.in_(scope.allowed_employee_ids),
                AttendanceAuditLog.actor_user_id == scope.user.id,
            )
        )
    rows = db.scalars(stmt).all()
    return [
        AttendanceAuditLogRead(
            id=r.id,
            attendance_id=r.attendance_id,
            correction_request_id=r.correction_request_id,
            employee_id=r.employee_id,
            actor_email=r.actor_email,
            action=r.action,
            original_data_json=r.original_data_json,
            new_data_json=r.new_data_json,
            details=r.details,
            occurred_at=r.occurred_at,
        )
        for r in rows
    ]


# ==================== LEAVE TYPES, BALANCES & WORKFLOW ====================


def ensure_default_leave_types(db: Session) -> list[LeaveTypeConfig]:
    existing = db.scalars(select(LeaveTypeConfig).order_by(LeaveTypeConfig.name.asc())).all()
    existing_codes = {lt.code.upper() for lt in existing}
    added = False
    for code, name, alloc, cf, max_cf, paid, min_d, max_d, req_doc, leg in DEFAULT_LEAVE_TYPES:
        if code not in existing_codes:
            db.add(
                LeaveTypeConfig(
                    code=code,
                    name=name,
                    annual_allocation=alloc,
                    carry_forward_enabled=cf,
                    max_carry_forward_days=max_cf,
                    is_paid=paid,
                    is_enabled=True,
                    min_duration_days=min_d,
                    max_duration_days=max_d,
                    requires_document=req_doc,
                    legacy_enum=leg,
                )
            )
            added = True
    if added:
        db.commit()
        existing = db.scalars(select(LeaveTypeConfig).order_by(LeaveTypeConfig.name.asc())).all()
    return list(existing)


def _to_leave_type_read(lt: LeaveTypeConfig) -> LeaveTypeRead:
    return LeaveTypeRead(
        id=lt.id,
        code=lt.code,
        name=lt.name,
        description=lt.description,
        annual_allocation=lt.annual_allocation,
        carry_forward_enabled=lt.carry_forward_enabled,
        max_carry_forward_days=lt.max_carry_forward_days,
        is_paid=lt.is_paid,
        is_enabled=lt.is_enabled,
        min_duration_days=lt.min_duration_days,
        max_duration_days=lt.max_duration_days,
        requires_document=lt.requires_document,
        legacy_enum=lt.legacy_enum,
    )


def list_leave_types(db: Session, enabled_only: bool = False) -> list[LeaveTypeRead]:
    items = ensure_default_leave_types(db)
    if enabled_only:
        items = [x for x in items if x.is_enabled]
    return [_to_leave_type_read(x) for x in items]


def create_leave_type(db: Session, payload: LeaveTypeCreate) -> LeaveTypeRead:
    ensure_default_leave_types(db)
    code = payload.code.strip().upper()
    name = payload.name.strip()
    dup = db.scalar(
        select(LeaveTypeConfig).where(
            or_(func.upper(LeaveTypeConfig.code) == code, func.lower(LeaveTypeConfig.name) == name.lower())
        )
    )
    if dup is not None:
        raise ConflictError(f"Leave type '{name}' ({code}) already exists.")
    lt = LeaveTypeConfig(
        code=code,
        name=name,
        description=payload.description,
        annual_allocation=payload.annual_allocation,
        carry_forward_enabled=payload.carry_forward_enabled,
        max_carry_forward_days=payload.max_carry_forward_days,
        is_paid=payload.is_paid,
        is_enabled=payload.is_enabled,
        min_duration_days=payload.min_duration_days,
        max_duration_days=payload.max_duration_days,
        requires_document=payload.requires_document,
        legacy_enum=payload.legacy_enum or LeaveType.OTHER,
    )
    db.add(lt)
    db.commit()
    db.refresh(lt)
    return _to_leave_type_read(lt)


def update_leave_type(
    db: Session, leave_type_id: uuid.UUID, payload: LeaveTypeUpdate
) -> LeaveTypeRead:
    ensure_default_leave_types(db)
    lt = db.scalar(select(LeaveTypeConfig).where(LeaveTypeConfig.id == leave_type_id))
    if lt is None:
        raise NotFoundError("Leave type not found.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(lt, field, val.strip() if isinstance(val, str) else val)
    db.commit()
    db.refresh(lt)
    return _to_leave_type_read(lt)


def ensure_employee_leave_balances(
    db: Session, employee_id: uuid.UUID, year: int
) -> list[LeaveBalance]:
    types = ensure_default_leave_types(db)
    existing = db.scalars(
        select(LeaveBalance)
        .where(LeaveBalance.employee_id == employee_id, LeaveBalance.year == year)
        .options(
            selectinload(LeaveBalance.leave_type),
            selectinload(LeaveBalance.employee).selectinload(Employee.department),
        )
    ).all()
    by_type = {b.leave_type_id: b for b in existing}
    added = False
    for lt in types:
        if not lt.is_enabled:
            continue
        if lt.id not in by_type:
            cf_days = 0.0
            if lt.carry_forward_enabled:
                prev = db.scalar(
                    select(LeaveBalance).where(
                        LeaveBalance.employee_id == employee_id,
                        LeaveBalance.leave_type_id == lt.id,
                        LeaveBalance.year == year - 1,
                    )
                )
                if prev is not None:
                    prev_rem = max(0.0, prev.allocated_days + prev.carried_forward_days - prev.used_days)
                    cf_days = min(prev_rem, lt.max_carry_forward_days)
            db.add(
                LeaveBalance(
                    employee_id=employee_id,
                    leave_type_id=lt.id,
                    year=year,
                    allocated_days=lt.annual_allocation,
                    carried_forward_days=cf_days,
                    used_days=0.0,
                    pending_days=0.0,
                )
            )
            added = True
    if added:
        db.commit()
        existing = db.scalars(
            select(LeaveBalance)
            .where(LeaveBalance.employee_id == employee_id, LeaveBalance.year == year)
            .options(
                selectinload(LeaveBalance.leave_type),
                selectinload(LeaveBalance.employee).selectinload(Employee.department),
            )
        ).all()
    return list(existing)


def _to_balance_read(b: LeaveBalance) -> LeaveBalanceRead:
    emp = b.employee
    lt = b.leave_type
    remaining = max(0.0, round(b.allocated_days + b.carried_forward_days - b.used_days - b.pending_days, 2))
    return LeaveBalanceRead(
        id=b.id,
        employee_id=b.employee_id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip() if emp else "Unknown",
        employee_code=emp.employee_code if emp else "—",
        department_name=emp.department.name if emp and emp.department else "Unassigned",
        leave_type_id=b.leave_type_id,
        leave_type_code=lt.code if lt else "OTHER",
        leave_type_name=lt.name if lt else "Other",
        is_paid=lt.is_paid if lt else True,
        year=b.year,
        allocated_days=b.allocated_days,
        carried_forward_days=b.carried_forward_days,
        used_days=b.used_days,
        pending_days=b.pending_days,
        remaining_days=remaining,
    )


def get_employee_balances(
    db: Session, scope: AccessScope, employee_id: uuid.UUID, year: int
) -> list[LeaveBalanceRead]:
    assert_employee_access(scope, employee_id)
    emp = db.scalar(select(Employee).where(Employee.id == employee_id))
    if emp is None:
        raise NotFoundError("Employee not found.")
    rows = ensure_employee_leave_balances(db, employee_id, year)
    return [_to_balance_read(b) for b in rows]


def list_all_leave_balances(
    db: Session, scope: AccessScope, year: int, department_id: uuid.UUID | None = None
) -> list[LeaveBalanceRead]:
    assert_org_or_manager_access(scope)
    stmt = select(Employee).where(Employee.is_account_active.is_(True))
    if not scope.is_org_wide:
        if not scope.allowed_employee_ids:
            return []
        stmt = stmt.where(Employee.id.in_(scope.allowed_employee_ids))
    if department_id is not None:
        stmt = stmt.where(Employee.department_id == department_id)
    emps = db.scalars(stmt.order_by(Employee.first_name.asc())).all()
    out: list[LeaveBalanceRead] = []
    for emp in emps:
        bals = ensure_employee_leave_balances(db, emp.id, year)
        out.extend(_to_balance_read(b) for b in bals)
    return out


def _to_leave_app_read(lv: LeaveRequest) -> LeaveApplicationRead:
    emp = lv.employee
    lt_cfg = lv.leave_type_config
    approvals = sorted(lv.approvals or [], key=lambda a: a.occurred_at)
    return LeaveApplicationRead(
        id=lv.id,
        employee_id=lv.employee_id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip() if emp else "Unknown",
        employee_code=emp.employee_code if emp else "—",
        department_name=emp.department.name if emp and emp.department else "Unassigned",
        leave_type=lv.leave_type,
        leave_type_config_id=lv.leave_type_config_id,
        leave_type_name=lt_cfg.name if lt_cfg else lv.leave_type.value.replace("_", " ").title(),
        start_date=lv.start_date,
        end_date=lv.end_date,
        number_of_days=lv.number_of_days,
        is_half_day=lv.is_half_day,
        half_day_session=lv.half_day_session,
        reason=lv.reason,
        attachment_name=lv.attachment_name,
        request_date=lv.request_date,
        approval_status=lv.approval_status,
        admin_comments=lv.admin_comments,
        info_requested_message=lv.info_requested_message,
        reviewed_at=lv.reviewed_at,
        cancelled_at=lv.cancelled_at,
        approvals=[
            LeaveApprovalHistoryRead(
                id=a.id,
                actor_name=a.actor_name,
                action=a.action,
                comments=a.comments,
                occurred_at=a.occurred_at,
            )
            for a in approvals
        ],
        created_at=lv.created_at,
        updated_at=lv.updated_at,
    )


def submit_leave_application(
    db: Session,
    scope: AccessScope,
    payload: LeaveApplicationCreate,
    actor: User,
) -> LeaveApplicationRead:
    types = ensure_default_leave_types(db)
    target_emp_id = payload.employee_id or scope.self_employee_id
    if target_emp_id is None:
        raise NotFoundError("No employee profile linked to submit leave.")
    assert_employee_access(scope, target_emp_id)

    emp = db.scalar(
        select(Employee)
        .where(Employee.id == target_emp_id)
        .options(selectinload(Employee.department))
    )
    if emp is None:
        raise NotFoundError("Employee not found.")

    if payload.end_date < payload.start_date:
        raise AppException("End date cannot be earlier than start date.", code="INVALID_LEAVE_RANGE")
    if payload.is_half_day and payload.start_date != payload.end_date:
        raise AppException(
            "Half-day leave must start and end on the same date.",
            code="INVALID_HALF_DAY_RANGE",
        )

    num_days = 0.5 if payload.is_half_day else float((payload.end_date - payload.start_date).days + 1)

    # Resolve LeaveTypeConfig
    lt_cfg: LeaveTypeConfig | None = None
    if payload.leave_type_id is not None:
        lt_cfg = next((t for t in types if t.id == payload.leave_type_id), None)
    elif payload.leave_type is not None:
        lt_cfg = next((t for t in types if t.legacy_enum == payload.leave_type), None)
    if lt_cfg is None:
        raise NotFoundError("Selected leave type was not found.")
    if not lt_cfg.is_enabled:
        raise AppException(f"Leave type '{lt_cfg.name}' is currently disabled.", code="LEAVE_TYPE_DISABLED")

    if num_days < lt_cfg.min_duration_days or num_days > lt_cfg.max_duration_days:
        raise AppException(
            f"Leave duration ({num_days}d) must be between {lt_cfg.min_duration_days}d and {lt_cfg.max_duration_days}d.",
            code="LEAVE_DURATION_OUT_OF_RANGE",
        )

    # Prevent overlapping leave requests
    overlap = db.scalar(
        select(LeaveRequest).where(
            LeaveRequest.employee_id == emp.id,
            LeaveRequest.approval_status.in_(
                [
                    LeaveApprovalStatus.PENDING,
                    LeaveApprovalStatus.APPROVED,
                    LeaveApprovalStatus.INFO_REQUESTED,
                ]
            ),
            LeaveRequest.start_date <= payload.end_date,
            LeaveRequest.end_date >= payload.start_date,
        )
    )
    if overlap is not None:
        raise ConflictError(
            message=f"Overlapping leave already exists ({overlap.start_date} to {overlap.end_date}).",
            code="OVERLAPPING_LEAVE",
        )

    # Balance check & pending deduction
    bals = ensure_employee_leave_balances(db, emp.id, payload.start_date.year)
    bal = next((b for b in bals if b.leave_type_id == lt_cfg.id), None)
    if bal is not None and lt_cfg.is_paid and lt_cfg.annual_allocation > 0:
        avail = bal.allocated_days + bal.carried_forward_days - bal.used_days - bal.pending_days
        if num_days > avail + 1e-6:
            raise AppException(
                message=f"Insufficient {lt_cfg.name} balance: {avail:.1f}d remaining, {num_days:.1f}d requested.",
                code="INSUFFICIENT_LEAVE_BALANCE",
            )
        bal.pending_days += num_days

    now = datetime.now(UTC)
    leave = LeaveRequest(
        employee_id=emp.id,
        leave_type=lt_cfg.legacy_enum or payload.leave_type or LeaveType.OTHER,
        leave_type_config_id=lt_cfg.id,
        start_date=payload.start_date,
        end_date=payload.end_date,
        number_of_days=num_days,
        is_half_day=payload.is_half_day,
        half_day_session=payload.half_day_session,
        reason=payload.reason.strip(),
        request_date=now.date(),
        approval_status=LeaveApprovalStatus.PENDING,
    )
    db.add(leave)
    db.flush()

    db.add(
        LeaveApproval(
            leave_request_id=leave.id,
            actor_user_id=actor.id,
            actor_name=actor.full_name,
            action="submitted",
            comments=f"Submitted {num_days}d {lt_cfg.name}",
            occurred_at=now,
        )
    )

    for uid in _approver_user_ids(db, emp):
        if uid != actor.id:
            create_notification_once(
                db,
                recipient_user_id=uid,
                employee_id=emp.id,
                category=NotificationCategory.LEAVE_SUBMITTED,
                title="Leave Application Submitted",
                message=f"{emp.first_name} {emp.last_name} applied for {num_days}d {lt_cfg.name} ({payload.start_date}..{payload.end_date}).",
                dedup_key=f"leave_sub:{leave.id}:{uid}",
            )

    db.commit()
    loaded = db.scalar(
        select(LeaveRequest)
        .where(LeaveRequest.id == leave.id)
        .options(
            selectinload(LeaveRequest.employee).selectinload(Employee.department),
            selectinload(LeaveRequest.leave_type_config),
            selectinload(LeaveRequest.approvals),
        )
    )
    return _to_leave_app_read(loaded)  # type: ignore[arg-type]


async def upload_leave_attachment(
    db: Session, scope: AccessScope, leave_id: uuid.UUID, file: UploadFile
) -> LeaveApplicationRead:
    lv = db.scalar(
        select(LeaveRequest)
        .where(LeaveRequest.id == leave_id)
        .options(
            selectinload(LeaveRequest.employee).selectinload(Employee.department),
            selectinload(LeaveRequest.leave_type_config),
            selectinload(LeaveRequest.approvals),
        )
    )
    if lv is None:
        raise NotFoundError("Leave application not found.")
    assert_employee_access(scope, lv.employee_id)
    key, fname = await _save_uploaded_doc("leave_attachments", lv.id, file)
    lv.attachment_key = key
    lv.attachment_name = fname
    db.commit()
    db.refresh(lv)
    return _to_leave_app_read(lv)


def list_leave_applications(
    db: Session,
    scope: AccessScope,
    *,
    my_only: bool = False,
    approval_status: LeaveApprovalStatus | None = None,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
) -> list[LeaveApplicationRead]:
    stmt = (
        select(LeaveRequest)
        .join(Employee, LeaveRequest.employee_id == Employee.id)
        .options(
            selectinload(LeaveRequest.employee).selectinload(Employee.department),
            selectinload(LeaveRequest.leave_type_config),
            selectinload(LeaveRequest.approvals),
        )
        .order_by(LeaveRequest.created_at.desc())
    )
    if my_only:
        if scope.self_employee_id is None:
            return []
        stmt = stmt.where(LeaveRequest.employee_id == scope.self_employee_id)
    elif not scope.is_org_wide:
        if not scope.allowed_employee_ids:
            return []
        stmt = stmt.where(LeaveRequest.employee_id.in_(scope.allowed_employee_ids))

    if approval_status is not None:
        stmt = stmt.where(LeaveRequest.approval_status == approval_status)
    if department_id is not None:
        stmt = stmt.where(Employee.department_id == department_id)
    if employee_id is not None:
        assert_employee_access(scope, employee_id)
        stmt = stmt.where(LeaveRequest.employee_id == employee_id)

    rows = db.scalars(stmt).unique().all()
    return [_to_leave_app_read(r) for r in rows]


def approve_leave_application(
    db: Session,
    scope: AccessScope,
    leave_id: uuid.UUID,
    comments: str | None,
    actor: User,
) -> LeaveApplicationRead:
    assert_org_or_manager_access(scope)
    lv = db.scalar(
        select(LeaveRequest)
        .where(LeaveRequest.id == leave_id)
        .options(
            selectinload(LeaveRequest.employee).selectinload(Employee.department),
            selectinload(LeaveRequest.employee).selectinload(Employee.work_configuration),
            selectinload(LeaveRequest.leave_type_config),
            selectinload(LeaveRequest.approvals),
        )
    )
    if lv is None:
        raise NotFoundError("Leave application not found.")
    assert_employee_access(scope, lv.employee_id)
    if lv.approval_status not in (LeaveApprovalStatus.PENDING, LeaveApprovalStatus.INFO_REQUESTED):
        raise ConflictError(f"Cannot approve leave in status '{lv.approval_status.value}'.")

    now = datetime.now(UTC)
    lv.approval_status = LeaveApprovalStatus.APPROVED
    lv.admin_comments = comments.strip() if comments else None
    lv.reviewed_by_user_id = actor.id
    lv.reviewed_at = now

    # Move pending_days -> used_days
    if lv.leave_type_config_id is not None:
        bal = db.scalar(
            select(LeaveBalance).where(
                LeaveBalance.employee_id == lv.employee_id,
                LeaveBalance.leave_type_id == lv.leave_type_config_id,
                LeaveBalance.year == lv.start_date.year,
            )
        )
        if bal is not None:
            bal.pending_days = max(0.0, bal.pending_days - lv.number_of_days)
            bal.used_days += lv.number_of_days

    db.add(
        LeaveApproval(
            leave_request_id=lv.id,
            actor_user_id=actor.id,
            actor_name=actor.full_name,
            action="approved",
            comments=lv.admin_comments,
            occurred_at=now,
        )
    )
    db.flush()

    cursor = lv.start_date
    while cursor <= lv.end_date:
        recalculate_attendance_for_employee_date(db, lv.employee, cursor)
        cursor += timedelta(days=1)

    emp_uid = _emp_user_id(db, lv.employee)
    create_notification_once(
        db,
        recipient_user_id=emp_uid,
        employee_id=lv.employee_id,
        category=NotificationCategory.LEAVE_APPROVED,
        title="Leave Approved",
        message=f"Your leave ({lv.start_date}..{lv.end_date}) has been approved.",
        dedup_key=f"leave_app:{lv.id}",
    )
    if 0 <= (lv.start_date - now.date()).days <= 7:
        create_notification_once(
            db,
            recipient_user_id=emp_uid,
            employee_id=lv.employee_id,
            category=NotificationCategory.LEAVE_UPCOMING,
            title="Upcoming Approved Leave",
            message=f"Reminder: approved leave begins on {lv.start_date.isoformat()}.",
            dedup_key=f"leave_upc:{lv.id}",
        )

    db.commit()
    db.refresh(lv)
    return _to_leave_app_read(lv)


def reject_leave_application(
    db: Session,
    scope: AccessScope,
    leave_id: uuid.UUID,
    comments: str,
    actor: User,
) -> LeaveApplicationRead:
    assert_org_or_manager_access(scope)
    if not comments or not comments.strip():
        raise AppException("A rejection reason is required.", code="REJECTION_REASON_REQUIRED")

    lv = db.scalar(
        select(LeaveRequest)
        .where(LeaveRequest.id == leave_id)
        .options(
            selectinload(LeaveRequest.employee).selectinload(Employee.department),
            selectinload(LeaveRequest.employee).selectinload(Employee.work_configuration),
            selectinload(LeaveRequest.leave_type_config),
            selectinload(LeaveRequest.approvals),
        )
    )
    if lv is None:
        raise NotFoundError("Leave application not found.")
    assert_employee_access(scope, lv.employee_id)
    if lv.approval_status == LeaveApprovalStatus.CANCELLED:
        raise ConflictError("Cancelled leave cannot be rejected.")

    was_approved = lv.approval_status == LeaveApprovalStatus.APPROVED
    was_pending = lv.approval_status in (LeaveApprovalStatus.PENDING, LeaveApprovalStatus.INFO_REQUESTED)

    now = datetime.now(UTC)
    lv.approval_status = LeaveApprovalStatus.REJECTED
    lv.admin_comments = comments.strip()
    lv.reviewed_by_user_id = actor.id
    lv.reviewed_at = now

    if lv.leave_type_config_id is not None:
        bal = db.scalar(
            select(LeaveBalance).where(
                LeaveBalance.employee_id == lv.employee_id,
                LeaveBalance.leave_type_id == lv.leave_type_config_id,
                LeaveBalance.year == lv.start_date.year,
            )
        )
        if bal is not None:
            if was_pending:
                bal.pending_days = max(0.0, bal.pending_days - lv.number_of_days)
            elif was_approved:
                bal.used_days = max(0.0, bal.used_days - lv.number_of_days)

    db.add(
        LeaveApproval(
            leave_request_id=lv.id,
            actor_user_id=actor.id,
            actor_name=actor.full_name,
            action="rejected",
            comments=lv.admin_comments,
            occurred_at=now,
        )
    )
    db.flush()

    if was_approved:
        cursor = lv.start_date
        while cursor <= lv.end_date:
            recalculate_attendance_for_employee_date(db, lv.employee, cursor)
            cursor += timedelta(days=1)

    emp_uid = _emp_user_id(db, lv.employee)
    create_notification_once(
        db,
        recipient_user_id=emp_uid,
        employee_id=lv.employee_id,
        category=NotificationCategory.LEAVE_REJECTED,
        title="Leave Rejected",
        message=f"Your leave ({lv.start_date}..{lv.end_date}) was rejected: {lv.admin_comments}",
        dedup_key=f"leave_rej:{lv.id}",
    )

    db.commit()
    db.refresh(lv)
    return _to_leave_app_read(lv)


def request_info_leave_application(
    db: Session,
    scope: AccessScope,
    leave_id: uuid.UUID,
    message: str,
    actor: User,
) -> LeaveApplicationRead:
    assert_org_or_manager_access(scope)
    lv = db.scalar(
        select(LeaveRequest)
        .where(LeaveRequest.id == leave_id)
        .options(
            selectinload(LeaveRequest.employee).selectinload(Employee.department),
            selectinload(LeaveRequest.leave_type_config),
            selectinload(LeaveRequest.approvals),
        )
    )
    if lv is None:
        raise NotFoundError("Leave application not found.")
    assert_employee_access(scope, lv.employee_id)
    now = datetime.now(UTC)
    lv.approval_status = LeaveApprovalStatus.INFO_REQUESTED
    lv.info_requested_message = message.strip()
    lv.reviewed_by_user_id = actor.id
    lv.reviewed_at = now
    db.add(
        LeaveApproval(
            leave_request_id=lv.id,
            actor_user_id=actor.id,
            actor_name=actor.full_name,
            action="info_requested",
            comments=lv.info_requested_message,
            occurred_at=now,
        )
    )
    emp_uid = _emp_user_id(db, lv.employee)
    create_notification_once(
        db,
        recipient_user_id=emp_uid,
        employee_id=lv.employee_id,
        category=NotificationCategory.LEAVE_INFO_REQUESTED,
        title="Additional Info Requested for Leave",
        message=f"Reviewer note: {lv.info_requested_message}",
        dedup_key=f"leave_info:{lv.id}:{now.isoformat()}",
    )
    db.commit()
    db.refresh(lv)
    return _to_leave_app_read(lv)


def cancel_leave_application(
    db: Session,
    scope: AccessScope,
    leave_id: uuid.UUID,
    actor: User,
) -> LeaveApplicationRead:
    lv = db.scalar(
        select(LeaveRequest)
        .where(LeaveRequest.id == leave_id)
        .options(
            selectinload(LeaveRequest.employee).selectinload(Employee.department),
            selectinload(LeaveRequest.leave_type_config),
            selectinload(LeaveRequest.approvals),
        )
    )
    if lv is None:
        raise NotFoundError("Leave application not found.")
    assert_employee_access(scope, lv.employee_id)
    if lv.approval_status not in (LeaveApprovalStatus.PENDING, LeaveApprovalStatus.INFO_REQUESTED):
        raise ConflictError("Only pending or info-requested leave applications can be cancelled.")

    now = datetime.now(UTC)
    lv.approval_status = LeaveApprovalStatus.CANCELLED
    lv.cancelled_at = now
    if lv.leave_type_config_id is not None:
        bal = db.scalar(
            select(LeaveBalance).where(
                LeaveBalance.employee_id == lv.employee_id,
                LeaveBalance.leave_type_id == lv.leave_type_config_id,
                LeaveBalance.year == lv.start_date.year,
            )
        )
        if bal is not None:
            bal.pending_days = max(0.0, bal.pending_days - lv.number_of_days)

    db.add(
        LeaveApproval(
            leave_request_id=lv.id,
            actor_user_id=actor.id,
            actor_name=actor.full_name,
            action="cancelled",
            comments="Cancelled by applicant",
            occurred_at=now,
        )
    )
    for uid in _approver_user_ids(db, lv.employee):
        if uid != actor.id:
            create_notification_once(
                db,
                recipient_user_id=uid,
                employee_id=lv.employee_id,
                category=NotificationCategory.LEAVE_CANCELLED,
                title="Leave Application Cancelled",
                message=f"{lv.employee.first_name} {lv.employee.last_name} cancelled leave ({lv.start_date}..{lv.end_date}).",
                dedup_key=f"leave_can:{lv.id}:{uid}",
            )

    db.commit()
    db.refresh(lv)
    return _to_leave_app_read(lv)


def build_leave_analytics(db: Session, scope: AccessScope) -> LeaveAnalyticsSummary:
    assert_org_or_manager_access(scope)
    stmt = select(LeaveRequest).options(
        selectinload(LeaveRequest.employee).selectinload(Employee.department),
        selectinload(LeaveRequest.leave_type_config),
    )
    if not scope.is_org_wide:
        if not scope.allowed_employee_ids:
            return LeaveAnalyticsSummary(
                total_requests=0,
                pending_approvals=0,
                approved_leaves=0,
                rejected_leaves=0,
                cancelled_leaves=0,
                employees_currently_on_leave=0,
                monthly_trends=[],
                department_distribution=[],
                type_distribution=[],
            )
        stmt = stmt.where(LeaveRequest.employee_id.in_(scope.allowed_employee_ids))

    rows = db.scalars(stmt).all()
    today = datetime.now(UTC).date()
    on_leave_emps = {
        r.employee_id
        for r in rows
        if r.approval_status == LeaveApprovalStatus.APPROVED and r.start_date <= today <= r.end_date
    }

    by_month: dict[str, dict[str, int]] = defaultdict(lambda: {"count": 0, "days": 0})
    by_dept: dict[str, int] = defaultdict(int)
    by_type: dict[str, int] = defaultdict(int)
    for r in rows:
        mkey = r.start_date.strftime("%Y-%m")
        by_month[mkey]["count"] += 1
        by_month[mkey]["days"] += int(round(r.number_of_days))
        dname = r.employee.department.name if r.employee and r.employee.department else "Unassigned"
        by_dept[dname] += 1
        tname = r.leave_type_config.name if r.leave_type_config else r.leave_type.value.title()
        by_type[tname] += 1

    return LeaveAnalyticsSummary(
        total_requests=len(rows),
        pending_approvals=sum(
            1 for r in rows if r.approval_status in (LeaveApprovalStatus.PENDING, LeaveApprovalStatus.INFO_REQUESTED)
        ),
        approved_leaves=sum(1 for r in rows if r.approval_status == LeaveApprovalStatus.APPROVED),
        rejected_leaves=sum(1 for r in rows if r.approval_status == LeaveApprovalStatus.REJECTED),
        cancelled_leaves=sum(1 for r in rows if r.approval_status == LeaveApprovalStatus.CANCELLED),
        employees_currently_on_leave=len(on_leave_emps),
        monthly_trends=[{"month": k, **v} for k, v in sorted(by_month.items())],
        department_distribution=[{"department": k, "count": v} for k, v in sorted(by_dept.items())],
        type_distribution=[{"leave_type": k, "count": v} for k, v in sorted(by_type.items())],
    )
