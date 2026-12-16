import hashlib
import hmac
import math
import os
import struct
import time as pytime
import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path

from fastapi import status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.core.exceptions import AppException, AuthorizationError, NotFoundError
from app.models.agent_tracking import ScreenshotRecord
from app.models.employee import Employee
from app.models.employee_work_config import TrackingPolicy
from app.models.schedule import EmployeeScheduleAssignment
from app.models.screenshot_management import (
    ScreenshotAuditAction,
    ScreenshotAuditLog,
    ScreenshotPolicy,
    ScreenshotUploadStatus,
)
from app.models.user import User, UserRole
from app.models.work_session import WorkSession
from app.schemas.screenshot_management import (
    DateRangeFilter,
    DepartmentStorageStat,
    EmployeeScreenshotTimelineResponse,
    EmployeeStorageStat,
    RetentionPurgeResponse,
    ScreenshotAuditLogRead,
    ScreenshotItemRead,
    ScreenshotListResponse,
    ScreenshotPolicyCreateRequest,
    ScreenshotPolicyRead,
    ScreenshotPolicyUpdateRequest,
    ScreenshotSessionGroup,
    ScreenshotStorageAnalyticsResponse,
    ScreenshotSummaryResponse,
)
from app.services.monitoring_service import ensure_utc
from app.services.usage_analytics_service import resolve_date_bounds


@dataclass(frozen=True)
class EffectiveScreenshotPolicy:
    policy_id: uuid.UUID | None
    is_enabled: bool
    capture_interval_seconds: int
    image_format: str
    image_quality: int
    retention_days: int
    allow_privacy_pause: bool
    viewer_roles: list[str]


def get_screenshot_storage_root() -> Path:
    configured = os.getenv("WORKFORCE360_UPLOAD_DIR")
    if configured:
        return Path(configured) / "screenshots"
    return Path(__file__).resolve().parents[3] / "uploads" / "screenshots"


def safe_resolve_screenshot_path(relative_storage_key: str) -> Path:
    """Resolve storage key safely inside configured storage root (prevents path traversal)."""
    root = get_screenshot_storage_root().resolve()
    candidate = (root / relative_storage_key).resolve()
    if not candidate.is_relative_to(root):
        raise AuthorizationError("Invalid screenshot storage path.")
    return candidate


def extract_image_metadata(raw: bytes) -> tuple[str, str, int, int]:
    """Verify PNG/JPEG magic bytes and parse image dimensions in stdlib without altering pixels."""
    if raw.startswith(b"\x89PNG\r\n\x1a\n") and len(raw) >= 24:
        w, h = struct.unpack(">II", raw[16:24])
        return "png", "image/png", int(w), int(h)

    if raw.startswith(b"\xff\xd8\xff"):
        idx = 2
        length = len(raw)
        width, height = 0, 0
        while idx + 4 < length:
            if raw[idx] != 0xFF:
                idx += 1
                continue
            marker = raw[idx + 1]
            idx += 2
            if marker in (0xD8, 0xD9, 0x00) or (0xD0 <= marker <= 0xD7):
                continue
            if idx + 2 > length:
                break
            seg_len = struct.unpack(">H", raw[idx : idx + 2])[0]
            if marker in (0xC0, 0xC1, 0xC2, 0xC3) and idx + 7 <= length:
                height, width = struct.unpack(">HH", raw[idx + 3 : idx + 7])
                break
            idx += max(2, seg_len)
        return "jpeg", "image/jpeg", int(width), int(height)

    raise AppException(
        "Screenshot must be a valid PNG or JPEG image.",
        code="INVALID_SCREENSHOT_FORMAT",
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
    )


def create_signed_view_token(
    screenshot_id: uuid.UUID,
    user_id: uuid.UUID,
    ttl_seconds: int = 120,
) -> str:
    settings = get_settings()
    exp = int(pytime.time()) + ttl_seconds
    msg = f"{screenshot_id}:{user_id}:{exp}".encode("utf-8")
    sig = hmac.new(settings.SECRET_KEY.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    return f"{user_id}.{exp}.{sig}"


def verify_signed_view_token(token: str, screenshot_id: uuid.UUID) -> uuid.UUID | None:
    parts = token.split(".")
    if len(parts) != 3:
        return None
    user_id_raw, exp_raw, sig = parts
    try:
        user_id = uuid.UUID(user_id_raw)
        exp = int(exp_raw)
    except ValueError:
        return None
    if exp < int(pytime.time()):
        return None
    settings = get_settings()
    expected_msg = f"{screenshot_id}:{user_id}:{exp}".encode("utf-8")
    expected_sig = hmac.new(
        settings.SECRET_KEY.encode("utf-8"), expected_msg, hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        return None
    return user_id


def _is_policy_effective_on(policy: ScreenshotPolicy, day: date) -> bool:
    if policy.effective_start_date and day < policy.effective_start_date:
        return False
    if policy.effective_end_date and day > policy.effective_end_date:
        return False
    return True


def resolve_effective_screenshot_policy(
    db: Session,
    employee: Employee,
    today: date | None = None,
) -> EffectiveScreenshotPolicy:
    ref_day = today or datetime.now(UTC).date()
    work_cfg = employee.work_configuration
    base_tracking = work_cfg.tracking_policy if work_cfg else TrackingPolicy.STANDARD

    # Base defaults when no custom ScreenshotPolicy row exists
    fallback = EffectiveScreenshotPolicy(
        policy_id=None,
        is_enabled=base_tracking != TrackingPolicy.DISABLED,
        capture_interval_seconds=300 if base_tracking == TrackingPolicy.STRICT_WFH else 600,
        image_format="jpeg",
        image_quality=75,
        retention_days=30,
        allow_privacy_pause=base_tracking != TrackingPolicy.STRICT_WFH,
        viewer_roles=["admin"],
    )
    if base_tracking == TrackingPolicy.DISABLED:
        return fallback

    policies = list(
        db.scalars(select(ScreenshotPolicy).order_by(ScreenshotPolicy.updated_at.desc())).all()
    )
    active_sched = db.scalar(
        select(EmployeeScheduleAssignment.work_schedule_id)
        .where(
            EmployeeScheduleAssignment.employee_id == employee.id,
            EmployeeScheduleAssignment.is_active.is_(True),
        )
        .order_by(EmployeeScheduleAssignment.effective_from.desc())
    )

    chosen: ScreenshotPolicy | None = None
    # Precedence: Employee -> Department -> Work Schedule -> Default
    for p in policies:
        if not _is_policy_effective_on(p, ref_day):
            continue
        if p.employee_id == employee.id:
            chosen = p
            break
    if chosen is None and employee.department_id is not None:
        for p in policies:
            if not _is_policy_effective_on(p, ref_day):
                continue
            if p.employee_id is None and p.department_id == employee.department_id:
                chosen = p
                break
    if chosen is None and active_sched is not None:
        for p in policies:
            if not _is_policy_effective_on(p, ref_day):
                continue
            if (
                p.employee_id is None
                and p.department_id is None
                and p.work_schedule_id == active_sched
            ):
                chosen = p
                break
    if chosen is None:
        for p in policies:
            if not _is_policy_effective_on(p, ref_day):
                continue
            if p.is_default:
                chosen = p
                break

    if chosen is None:
        return fallback

    return EffectiveScreenshotPolicy(
        policy_id=chosen.id,
        is_enabled=chosen.is_enabled,
        capture_interval_seconds=chosen.capture_interval_seconds,
        image_format=chosen.image_format,
        image_quality=chosen.image_quality,
        retention_days=chosen.retention_days,
        allow_privacy_pause=chosen.allow_privacy_pause,
        viewer_roles=list(chosen.viewer_roles or ["admin"]),
    )


def assert_viewer_authorized(
    db: Session,
    record: ScreenshotRecord,
    user: User,
) -> None:
    if user.role == UserRole.ADMIN:
        return
    if user.role == UserRole.MANAGER:
        allowed_roles = ["admin"]
        if record.policy_id is not None:
            policy = db.scalar(
                select(ScreenshotPolicy).where(ScreenshotPolicy.id == record.policy_id)
            )
            if policy is not None and policy.viewer_roles:
                allowed_roles = list(policy.viewer_roles)
        elif record.employee is not None:
            eff = resolve_effective_screenshot_policy(db, record.employee)
            allowed_roles = eff.viewer_roles
        if "manager" in [r.lower() for r in allowed_roles]:
            return
    raise AuthorizationError("You are not authorized to view or download this screenshot.")


def record_screenshot_audit(
    db: Session,
    *,
    action: ScreenshotAuditAction,
    actor: User | None = None,
    screenshot_id: uuid.UUID | None = None,
    policy_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    details: str | None = None,
) -> None:
    db.add(
        ScreenshotAuditLog(
            screenshot_id=screenshot_id,
            policy_id=policy_id,
            employee_id=employee_id,
            actor_user_id=actor.id if actor else None,
            actor_email=actor.email if actor else None,
            action=action,
            details=details,
            occurred_at=datetime.now(UTC),
        )
    )


def _to_screenshot_item(r: ScreenshotRecord) -> ScreenshotItemRead:
    emp = r.employee
    dev = r.employee_device
    dept = emp.department if emp else None
    return ScreenshotItemRead(
        id=r.id,
        employee_id=r.employee_id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip() if emp else "Unknown",
        employee_code=emp.employee_code if emp else "—",
        department_id=emp.department_id if emp else None,
        department_name=dept.name if dept else "Unassigned",
        device_id=r.employee_device_id,
        device_name=dev.device_name if dev else "Unknown Device",
        work_session_id=r.work_session_id,
        captured_at=ensure_utc(r.captured_at) or datetime.now(UTC),
        active_application=r.active_application,
        image_format=r.image_format,
        image_width=r.image_width,
        image_height=r.image_height,
        file_size_bytes=r.file_size_bytes,
        content_type=r.content_type,
        upload_status=r.upload_status,
        retention_expires_at=ensure_utc(r.retention_expires_at),
        is_privacy_paused=r.is_privacy_paused,
        created_at=ensure_utc(r.created_at) or datetime.now(UTC),
    )


def _query_filtered_screenshots(
    db: Session,
    *,
    start_dt: datetime,
    end_dt: datetime,
    department_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    upload_status: ScreenshotUploadStatus | None = None,
    search: str | None = None,
) -> list[ScreenshotRecord]:
    stmt = (
        select(ScreenshotRecord)
        .join(Employee, Employee.id == ScreenshotRecord.employee_id)
        .where(
            ScreenshotRecord.captured_at >= start_dt,
            ScreenshotRecord.captured_at <= end_dt,
        )
        .options(
            selectinload(ScreenshotRecord.employee).selectinload(Employee.department),
            selectinload(ScreenshotRecord.employee_device),
        )
        .order_by(ScreenshotRecord.captured_at.desc())
    )
    if department_id is not None:
        stmt = stmt.where(Employee.department_id == department_id)
    if employee_id is not None:
        stmt = stmt.where(ScreenshotRecord.employee_id == employee_id)
    if upload_status is not None:
        stmt = stmt.where(ScreenshotRecord.upload_status == upload_status)
    if search and search.strip():
        pat = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Employee.first_name).like(pat),
                func.lower(Employee.last_name).like(pat),
                func.lower(Employee.employee_code).like(pat),
                func.lower(func.coalesce(ScreenshotRecord.active_application, "")).like(pat),
            )
        )
    return list(db.scalars(stmt).all())


def build_screenshot_summary(
    db: Session,
    *,
    date_range: DateRangeFilter,
    start_date: date | None,
    end_date: date | None,
    department_id: uuid.UUID | None,
    employee_id: uuid.UUID | None,
) -> ScreenshotSummaryResponse:
    now = datetime.now(UTC)
    start_dt, end_dt, _, _ = resolve_date_bounds(date_range, start_date, end_date, now)
    records = _query_filtered_screenshots(
        db,
        start_dt=start_dt,
        end_dt=end_dt,
        department_id=department_id,
        employee_id=employee_id,
    )

    today_start = datetime.combine(now.date(), time.min, tzinfo=UTC)
    today_end = datetime.combine(now.date(), time.max, tzinfo=UTC)
    expiring_cutoff = now + timedelta(days=7)

    total_bytes = sum(r.file_size_bytes for r in records)
    captured_today = int(
        db.scalar(
            select(func.count())
            .select_from(ScreenshotRecord)
            .where(
                ScreenshotRecord.captured_at >= today_start,
                ScreenshotRecord.captured_at <= today_end,
            )
        )
        or 0
    )
    pending = sum(1 for r in records if r.upload_status == ScreenshotUploadStatus.PENDING)
    failed = sum(1 for r in records if r.upload_status == ScreenshotUploadStatus.FAILED)
    expiring_soon = sum(
        1
        for r in records
        if r.retention_expires_at is not None
        and (ensure_utc(r.retention_expires_at) or now) <= expiring_cutoff
    )

    return ScreenshotSummaryResponse(
        total_screenshots=len(records),
        captured_today=captured_today,
        employees_monitored=len({r.employee_id for r in records}),
        pending_uploads=pending,
        failed_uploads=failed,
        total_storage_bytes=total_bytes,
        average_size_bytes=int(total_bytes / len(records)) if records else 0,
        expiring_soon_count=expiring_soon,
    )


def list_screenshots_gallery(
    db: Session,
    *,
    date_range: DateRangeFilter,
    start_date: date | None,
    end_date: date | None,
    department_id: uuid.UUID | None,
    employee_id: uuid.UUID | None,
    upload_status: ScreenshotUploadStatus | None,
    search: str | None,
    page: int,
    page_size: int,
) -> ScreenshotListResponse:
    now = datetime.now(UTC)
    start_dt, end_dt, _, _ = resolve_date_bounds(date_range, start_date, end_date, now)
    records = _query_filtered_screenshots(
        db,
        start_dt=start_dt,
        end_dt=end_dt,
        department_id=department_id,
        employee_id=employee_id,
        upload_status=upload_status,
        search=search,
    )
    summary = build_screenshot_summary(
        db,
        date_range=date_range,
        start_date=start_date,
        end_date=end_date,
        department_id=department_id,
        employee_id=employee_id,
    )

    total = len(records)
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    page_items = [_to_screenshot_item(r) for r in records[offset : offset + page_size]]
    return ScreenshotListResponse(
        items=page_items,
        summary=summary,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


def get_employee_screenshot_timeline(
    db: Session,
    employee_id: uuid.UUID,
    *,
    date_range: DateRangeFilter,
    start_date: date | None,
    end_date: date | None,
) -> EmployeeScreenshotTimelineResponse:
    emp = db.scalar(
        select(Employee)
        .where(Employee.id == employee_id)
        .options(selectinload(Employee.department))
    )
    if emp is None:
        raise NotFoundError("Employee not found.")

    start_dt, end_dt, s_day, e_day = resolve_date_bounds(date_range, start_date, end_date)
    records = _query_filtered_screenshots(
        db, start_dt=start_dt, end_dt=end_dt, employee_id=employee_id
    )

    by_session: dict[uuid.UUID, list[ScreenshotRecord]] = defaultdict(list)
    for r in records:
        by_session[r.work_session_id].append(r)

    session_ids = list(by_session.keys())
    session_map: dict[uuid.UUID, WorkSession] = {}
    if session_ids:
        sess_rows = db.scalars(
            select(WorkSession)
            .where(WorkSession.id.in_(session_ids))
            .options(selectinload(WorkSession.employee_device))
        ).all()
        session_map = {s.id: s for s in sess_rows}

    groups: list[ScreenshotSessionGroup] = []
    for sid, shots in by_session.items():
        ws = session_map.get(sid)
        shots_sorted = sorted(shots, key=lambda x: ensure_utc(x.captured_at) or start_dt)
        started = ensure_utc(ws.started_at) if ws else (ensure_utc(shots_sorted[0].captured_at) or start_dt)
        dev_name = (
            ws.employee_device.device_name
            if ws and ws.employee_device
            else (shots_sorted[0].employee_device.device_name if shots_sorted[0].employee_device else "Device")
        )
        groups.append(
            ScreenshotSessionGroup(
                work_session_id=sid,
                session_date=started.date().isoformat(),
                started_at=started,
                ended_at=ensure_utc(ws.ended_at) if ws else None,
                session_status=ws.status if ws else "ended",
                device_name=dev_name,
                screenshots=[_to_screenshot_item(s) for s in shots_sorted],
            )
        )
    groups.sort(key=lambda g: g.started_at, reverse=True)

    return EmployeeScreenshotTimelineResponse(
        employee_id=emp.id,
        employee_name=f"{emp.first_name} {emp.last_name}".strip(),
        employee_code=emp.employee_code,
        department_name=emp.department.name if emp.department else "Unassigned",
        start_date=s_day.isoformat(),
        end_date=e_day.isoformat(),
        total_screenshots=len(records),
        total_storage_bytes=sum(r.file_size_bytes for r in records),
        session_groups=groups,
    )


def get_storage_analytics(
    db: Session,
    *,
    date_range: DateRangeFilter,
    start_date: date | None,
    end_date: date | None,
) -> ScreenshotStorageAnalyticsResponse:
    now = datetime.now(UTC)
    start_dt, end_dt, _, _ = resolve_date_bounds(date_range, start_date, end_date, now)
    records = _query_filtered_screenshots(db, start_dt=start_dt, end_dt=end_dt)
    total_bytes = sum(r.file_size_bytes for r in records)
    expiring_cutoff = now + timedelta(days=7)
    expiring_count = sum(
        1
        for r in records
        if r.retention_expires_at is not None
        and (ensure_utc(r.retention_expires_at) or now) <= expiring_cutoff
    )

    dept_buckets: dict[tuple[uuid.UUID | None, str], list[ScreenshotRecord]] = defaultdict(list)
    emp_buckets: dict[uuid.UUID, list[ScreenshotRecord]] = defaultdict(list)
    for r in records:
        dept = r.employee.department if r.employee else None
        dept_buckets[(dept.id if dept else None, dept.name if dept else "Unassigned")].append(r)
        emp_buckets[r.employee_id].append(r)

    by_dept = [
        DepartmentStorageStat(
            department_id=did,
            department_name=dname,
            screenshot_count=len(grp),
            storage_bytes=sum(g.file_size_bytes for g in grp),
            share_percentage=round(
                (sum(g.file_size_bytes for g in grp) / total_bytes) * 100.0, 1
            )
            if total_bytes > 0
            else 0.0,
        )
        for (did, dname), grp in dept_buckets.items()
    ]
    by_dept.sort(key=lambda x: x.storage_bytes, reverse=True)

    by_emp = []
    for eid, grp in emp_buckets.items():
        emp = grp[0].employee
        sb = sum(g.file_size_bytes for g in grp)
        latest = max(ensure_utc(g.captured_at) or now for g in grp)
        by_emp.append(
            EmployeeStorageStat(
                employee_id=eid,
                employee_name=f"{emp.first_name} {emp.last_name}".strip() if emp else "Employee",
                employee_code=emp.employee_code if emp else "—",
                department_name=emp.department.name if emp and emp.department else "Unassigned",
                screenshot_count=len(grp),
                storage_bytes=sb,
                average_size_bytes=int(sb / len(grp)),
                latest_capture_at=latest,
            )
        )
    by_emp.sort(key=lambda x: x.storage_bytes, reverse=True)

    return ScreenshotStorageAnalyticsResponse(
        total_storage_bytes=total_bytes,
        screenshot_count=len(records),
        average_size_bytes=int(total_bytes / len(records)) if records else 0,
        expiring_within_7d_count=expiring_count,
        by_department=by_dept,
        by_employee=by_emp,
    )


def delete_screenshot_and_file(
    db: Session,
    record: ScreenshotRecord,
    *,
    actor: User,
    action: ScreenshotAuditAction = ScreenshotAuditAction.DELETED,
    reason: str = "Deleted by administrator",
) -> int:
    freed = record.file_size_bytes
    target = safe_resolve_screenshot_path(record.file_path)
    if target.exists():
        target.unlink()
    record_screenshot_audit(
        db,
        action=action,
        actor=actor,
        screenshot_id=record.id,
        employee_id=record.employee_id,
        details=f"{reason} ({record.file_size_bytes} bytes)",
    )
    db.delete(record)
    return freed


def purge_expired_screenshots(db: Session, *, actor: User) -> RetentionPurgeResponse:
    now = datetime.now(UTC)
    expired = list(
        db.scalars(
            select(ScreenshotRecord).where(
                ScreenshotRecord.retention_expires_at.is_not(None),
                ScreenshotRecord.retention_expires_at <= now,
            )
        ).all()
    )
    purged = 0
    freed = 0
    for rec in expired:
        freed += delete_screenshot_and_file(
            db,
            rec,
            actor=actor,
            action=ScreenshotAuditAction.RETENTION_PURGED,
            reason="Retention period expired",
        )
        purged += 1
    db.commit()
    return RetentionPurgeResponse(purged_count=purged, freed_bytes=freed)


def _policy_to_read(p: ScreenshotPolicy) -> ScreenshotPolicyRead:
    return ScreenshotPolicyRead(
        id=p.id,
        name=p.name,
        is_enabled=p.is_enabled,
        is_default=p.is_default,
        capture_interval_seconds=p.capture_interval_seconds,
        image_format=p.image_format,
        image_quality=p.image_quality,
        retention_days=p.retention_days,
        allow_privacy_pause=p.allow_privacy_pause,
        department_id=p.department_id,
        department_name=p.department.name if p.department else None,
        employee_id=p.employee_id,
        employee_name=(
            f"{p.employee.first_name} {p.employee.last_name}".strip()
            if p.employee
            else None
        ),
        work_schedule_id=p.work_schedule_id,
        work_schedule_name=p.work_schedule.name if p.work_schedule else None,
        viewer_roles=list(p.viewer_roles or ["admin"]),
        effective_start_date=p.effective_start_date,
        effective_end_date=p.effective_end_date,
        updated_at=ensure_utc(p.updated_at) or datetime.now(UTC),
    )


def list_screenshot_policies(db: Session) -> list[ScreenshotPolicyRead]:
    rows = db.scalars(
        select(ScreenshotPolicy)
        .options(
            selectinload(ScreenshotPolicy.department),
            selectinload(ScreenshotPolicy.employee),
            selectinload(ScreenshotPolicy.work_schedule),
        )
        .order_by(ScreenshotPolicy.is_default.desc(), ScreenshotPolicy.updated_at.desc())
    ).all()
    return [_policy_to_read(r) for r in rows]


def create_screenshot_policy(
    db: Session,
    payload: ScreenshotPolicyCreateRequest,
    *,
    actor: User,
) -> ScreenshotPolicyRead:
    if payload.is_default:
        existing_defaults = db.scalars(
            select(ScreenshotPolicy).where(ScreenshotPolicy.is_default.is_(True))
        ).all()
        for d in existing_defaults:
            d.is_default = False

    policy = ScreenshotPolicy(
        name=payload.name.strip(),
        is_enabled=payload.is_enabled,
        is_default=payload.is_default,
        capture_interval_seconds=payload.capture_interval_seconds,
        image_format=payload.image_format,
        image_quality=payload.image_quality,
        retention_days=payload.retention_days,
        allow_privacy_pause=payload.allow_privacy_pause,
        department_id=payload.department_id,
        employee_id=payload.employee_id,
        work_schedule_id=payload.work_schedule_id,
        viewer_roles=list(dict.fromkeys(payload.viewer_roles)),
        effective_start_date=payload.effective_start_date,
        effective_end_date=payload.effective_end_date,
        updated_by_user_id=actor.id,
    )
    db.add(policy)
    db.flush()
    record_screenshot_audit(
        db,
        action=ScreenshotAuditAction.POLICY_CREATED,
        actor=actor,
        policy_id=policy.id,
        employee_id=policy.employee_id,
        details=f"Policy '{policy.name}' (interval={policy.capture_interval_seconds}s, retention={policy.retention_days}d)",
    )
    db.commit()
    db.refresh(policy)
    return list_screenshot_policies_by_id(db, policy.id)


def list_screenshot_policies_by_id(db: Session, policy_id: uuid.UUID) -> ScreenshotPolicyRead:
    p = db.scalar(
        select(ScreenshotPolicy)
        .where(ScreenshotPolicy.id == policy_id)
        .options(
            selectinload(ScreenshotPolicy.department),
            selectinload(ScreenshotPolicy.employee),
            selectinload(ScreenshotPolicy.work_schedule),
        )
    )
    if p is None:
        raise NotFoundError("Screenshot policy not found.")
    return _policy_to_read(p)


def update_screenshot_policy(
    db: Session,
    policy_id: uuid.UUID,
    payload: ScreenshotPolicyUpdateRequest,
    *,
    actor: User,
) -> ScreenshotPolicyRead:
    policy = db.scalar(select(ScreenshotPolicy).where(ScreenshotPolicy.id == policy_id))
    if policy is None:
        raise NotFoundError("Screenshot policy not found.")

    if payload.is_default is True:
        others = db.scalars(
            select(ScreenshotPolicy).where(
                ScreenshotPolicy.is_default.is_(True), ScreenshotPolicy.id != policy_id
            )
        ).all()
        for o in others:
            o.is_default = False

    for field in (
        "name",
        "is_enabled",
        "is_default",
        "capture_interval_seconds",
        "image_format",
        "image_quality",
        "retention_days",
        "allow_privacy_pause",
        "effective_start_date",
        "effective_end_date",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(policy, field, val.strip() if isinstance(val, str) else val)

    if payload.viewer_roles is not None:
        policy.viewer_roles = list(dict.fromkeys(payload.viewer_roles))
    policy.updated_by_user_id = actor.id

    record_screenshot_audit(
        db,
        action=ScreenshotAuditAction.POLICY_UPDATED,
        actor=actor,
        policy_id=policy.id,
        employee_id=policy.employee_id,
        details=f"Policy '{policy.name}' updated",
    )
    db.commit()
    return list_screenshot_policies_by_id(db, policy_id)


def delete_screenshot_policy(db: Session, policy_id: uuid.UUID, *, actor: User) -> None:
    policy = db.scalar(select(ScreenshotPolicy).where(ScreenshotPolicy.id == policy_id))
    if policy is None:
        raise NotFoundError("Screenshot policy not found.")
    record_screenshot_audit(
        db,
        action=ScreenshotAuditAction.POLICY_DELETED,
        actor=actor,
        policy_id=policy.id,
        details=f"Policy '{policy.name}' removed",
    )
    db.delete(policy)
    db.commit()


def list_screenshot_audit_logs(db: Session, limit: int = 50) -> list[ScreenshotAuditLogRead]:
    rows = db.scalars(
        select(ScreenshotAuditLog)
        .order_by(ScreenshotAuditLog.occurred_at.desc())
        .limit(limit)
    ).all()
    return [ScreenshotAuditLogRead.model_validate(r) for r in rows]
