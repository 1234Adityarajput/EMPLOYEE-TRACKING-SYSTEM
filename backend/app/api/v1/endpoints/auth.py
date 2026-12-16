import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.deps import bearer_scheme, get_current_user
from app.core.config import get_settings
from app.core.exceptions import (
    AppException,
    AuthenticationError,
    AuthorizationError,
    ConflictError,
    DatabaseUnavailableError,
)
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.db.session import get_db
from app.models.phase13_admin_security import (
    AuditResult,
    LoginHistory,
    UserSession,
)
from app.models.user import User, UserRole
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    RefreshTokenRequest,
    RegisterRequest,
    TokenResponse,
    UserRead,
)
from app.schemas.common import MessageResponse
from app.services.phase13_service import (
    ensure_org_settings,
    ensure_roles_and_permissions,
    record_audit_log,
    record_security_event,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _issue_user_session_tokens(
    db: Session,
    user: User,
    request: Request | None = None,
    org_settings: Any | None = None,
) -> TokenResponse:
    settings = get_settings()
    org = org_settings or ensure_org_settings(db)
    exp_mins = org.session_expiration_minutes or settings.ACCESS_TOKEN_EXPIRE_MINUTES
    now_utc = datetime.now(UTC)
    jti = uuid.uuid4().hex
    sess_id = uuid.uuid4()
    raw_refresh = f"wf360_rt_{secrets.token_urlsafe(32)}"
    refresh_hash = hashlib.sha256(raw_refresh.encode("utf-8")).hexdigest()

    sess = UserSession(
        id=sess_id,
        user_id=user.id,
        session_jti=jti,
        refresh_token_hash=refresh_hash,
        ip_address=request.client.host if request and request.client else None,
        user_agent=(request.headers.get("user-agent") or "")[:240] if request else None,
        issued_at=now_utc,
        expires_at=now_utc + timedelta(days=7),
        last_activity_at=now_utc,
        is_active=True,
    )
    db.add(sess)

    token = create_access_token(
        subject=str(user.id),
        role=user.role.value,
        expires_delta=timedelta(minutes=exp_mins),
        extra_claims={"jti": jti},
    )
    return TokenResponse(
        access_token=token,
        refresh_token=raw_refresh,
        session_id=sess.id,
        expires_in_minutes=exp_mins,
        user=UserRead.model_validate(user),
    )


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register Employee Account (Foundation)",
)
def register(
    payload: RegisterRequest, request: Request, db: Session = Depends(get_db)
) -> TokenResponse:
    """Create an employee account and issue an initial JWT access token."""
    normalized_email = payload.email.lower()
    try:
        existing = db.scalar(select(User).where(User.email == normalized_email))
        if existing is not None:
            raise ConflictError(
                message="An account with this email already exists.",
                code="EMAIL_ALREADY_REGISTERED",
            )

        roles, _ = ensure_roles_and_permissions(db)
        emp_role = next((r for r in roles if r.code == "employee"), None)
        user = User(
            email=normalized_email,
            full_name=payload.full_name.strip(),
            hashed_password=hash_password(payload.password),
            role=UserRole.EMPLOYEE,
            role_id=emp_role.id if emp_role else None,
            department=payload.department.strip() if payload.department else None,
            is_active=True,
            password_updated_at=datetime.now(UTC),
        )
        db.add(user)
        db.flush()
        tok = _issue_user_session_tokens(db, user, request)
        record_audit_log(
            db,
            actor=user,
            action="user_registered",
            module="authentication",
            entity_type="user",
            entity_reference=str(user.id),
            ip_address=request.client.host if request.client else None,
            details=f"Registered account {user.email}",
        )
        db.commit()
        db.refresh(user)
    except ConflictError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            message="Database error while registering account. Ensure migrations are applied.",
            details=str(exc.__class__.__name__),
        ) from exc

    tok.user = UserRead.model_validate(user)
    return tok


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Authenticate User & Issue JWT",
)
def login(
    payload: LoginRequest, request: Request, db: Session = Depends(get_db)
) -> TokenResponse:
    """Verify user credentials, enforce lockout rules, log login history, and issue JWT."""
    normalized_email = payload.email.lower()
    ip_addr = request.client.host if request.client else None
    ua = (request.headers.get("user-agent") or "")[:240]
    now_utc = datetime.now(UTC)
    try:
        user = db.scalar(select(User).where(User.email == normalized_email))
        org = ensure_org_settings(db)
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            message="Database error during authentication. Ensure PostgreSQL is running and migrated.",
            details=str(exc.__class__.__name__),
        ) from exc

    if user is not None and user.locked_until is not None:
        locked_until = (
            user.locked_until.replace(tzinfo=UTC)
            if user.locked_until.tzinfo is None
            else user.locked_until.astimezone(UTC)
        )
        if locked_until > now_utc:
            db.add(
                LoginHistory(
                    user_id=user.id,
                    email=normalized_email,
                    success=False,
                    failure_reason="account_locked",
                    ip_address=ip_addr,
                    user_agent=ua,
                    occurred_at=now_utc,
                )
            )
            db.commit()
            raise AuthorizationError(
                "Account temporarily locked after repeated failed login attempts."
            )

    if user is None or not verify_password(payload.password, user.hashed_password):
        if user is not None:
            user.failed_login_attempts += 1
            if user.failed_login_attempts >= org.max_failed_login_attempts:
                user.locked_until = now_utc + timedelta(minutes=org.lockout_duration_minutes)
                record_security_event(
                    db,
                    event_type="account_locked",
                    severity="critical",
                    user_id=user.id,
                    ip_address=ip_addr,
                    description=f"Account {user.email} locked for {org.lockout_duration_minutes}m after {user.failed_login_attempts} failed attempts.",
                )
        db.add(
            LoginHistory(
                user_id=user.id if user else None,
                email=normalized_email,
                success=False,
                failure_reason="invalid_credentials",
                ip_address=ip_addr,
                user_agent=ua,
                occurred_at=now_utc,
            )
        )
        record_audit_log(
            db,
            actor=user,
            action="login_failed",
            module="authentication",
            entity_type="user",
            entity_reference=normalized_email,
            ip_address=ip_addr,
            result=AuditResult.FAILURE,
            details="Invalid email or password",
        )
        db.commit()
        raise AuthenticationError("Invalid email or password.")

    if not user.is_active:
        db.add(
            LoginHistory(
                user_id=user.id,
                email=normalized_email,
                success=False,
                failure_reason="account_disabled",
                ip_address=ip_addr,
                user_agent=ua,
                occurred_at=now_utc,
            )
        )
        db.commit()
        raise AuthorizationError("Account is disabled.")

    user.failed_login_attempts = 0
    user.locked_until = None
    user.last_login_at = now_utc
    db.add(
        LoginHistory(
            user_id=user.id,
            email=normalized_email,
            success=True,
            ip_address=ip_addr,
            user_agent=ua,
            occurred_at=now_utc,
        )
    )
    tok = _issue_user_session_tokens(db, user, request, org_settings=org)
    record_audit_log(
        db,
        actor=user,
        action="login_success",
        module="authentication",
        entity_type="user_session",
        entity_reference=str(tok.session_id),
        ip_address=ip_addr,
        details=f"Authenticated {user.email}",
    )
    db.commit()
    tok.user = UserRead.model_validate(user)
    return tok


@router.post(
    "/bootstrap-admin",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Initial Administrator Account (First-Run Only)",
)
def bootstrap_admin(
    payload: RegisterRequest, request: Request, db: Session = Depends(get_db)
) -> TokenResponse:
    """Create the very first admin account when no admin exists yet."""
    normalized_email = payload.email.lower()
    try:
        admin_count = db.scalar(
            select(func.count()).select_from(User).where(User.role == UserRole.ADMIN)
        )
        if admin_count and admin_count > 0:
            raise ConflictError(
                message="An administrator account already exists. Please sign in.",
                code="ADMIN_ALREADY_INITIALIZED",
            )

        existing = db.scalar(select(User).where(User.email == normalized_email))
        if existing is not None:
            raise ConflictError(
                message="An account with this email already exists.",
                code="EMAIL_ALREADY_REGISTERED",
            )

        roles, _ = ensure_roles_and_permissions(db)
        super_role = next((r for r in roles if r.code == "super_admin"), None)
        user = User(
            email=normalized_email,
            full_name=payload.full_name.strip(),
            hashed_password=hash_password(payload.password),
            role=UserRole.ADMIN,
            role_id=super_role.id if super_role else None,
            is_super_admin=True,
            department=payload.department.strip() if payload.department else "Administration",
            is_active=True,
            last_login_at=datetime.now(UTC),
            password_updated_at=datetime.now(UTC),
        )
        db.add(user)
        db.flush()
        tok = _issue_user_session_tokens(db, user, request)
        record_audit_log(
            db,
            actor=user,
            action="super_admin_bootstrapped",
            module="authentication",
            entity_type="user",
            entity_reference=str(user.id),
            ip_address=request.client.host if request.client else None,
            details=f"Initial Super Admin {user.email} bootstrapped",
        )
        db.commit()
        db.refresh(user)
    except ConflictError:
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        raise DatabaseUnavailableError(
            message="Database error while initializing administrator account.",
            details=str(exc.__class__.__name__),
        ) from exc

    tok.user = UserRead.model_validate(user)
    return tok


@router.post("/refresh", response_model=TokenResponse, summary="Rotate Refresh & Access Tokens")
def refresh_session_token(
    payload: RefreshTokenRequest, request: Request, db: Session = Depends(get_db)
) -> TokenResponse:
    rhash = hashlib.sha256(payload.refresh_token.strip().encode("utf-8")).hexdigest()
    sess = db.scalar(
        select(UserSession).where(
            UserSession.refresh_token_hash == rhash,
            UserSession.is_active.is_(True),
        )
    )
    now_utc = datetime.now(UTC)
    exp = (
        sess.expires_at.replace(tzinfo=UTC)
        if sess and sess.expires_at.tzinfo is None
        else (sess.expires_at.astimezone(UTC) if sess else None)
    )
    if sess is None or (exp and exp < now_utc):
        raise AuthenticationError("Invalid or expired refresh token.")
    user = db.scalar(select(User).where(User.id == sess.user_id, User.is_active.is_(True)))
    if user is None:
        raise AuthenticationError("User account inactive or missing.")
    sess.is_active = False
    sess.revoked_at = now_utc
    tok = _issue_user_session_tokens(db, user, request)
    db.commit()
    return tok


@router.post("/logout", response_model=MessageResponse, summary="Revoke Current Session")
def logout_current_session(
    request: Request,
    credentials=Depends(bearer_scheme),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    now_utc = datetime.now(UTC)
    if credentials and credentials.credentials:
        try:
            claims = decode_access_token(credentials.credentials)
            jti = claims.get("jti")
            if jti:
                sess = db.scalar(select(UserSession).where(UserSession.session_jti == str(jti)))
                if sess:
                    sess.is_active = False
                    sess.revoked_at = now_utc
        except Exception:
            pass
    record_audit_log(
        db,
        actor=current_user,
        action="logout",
        module="authentication",
        entity_type="user",
        entity_reference=str(current_user.id),
        ip_address=request.client.host if request.client else None,
        details=f"User {current_user.email} signed out",
    )
    db.commit()
    return MessageResponse(message="Signed out and session revoked.")


@router.post("/change-password", response_model=MessageResponse, summary="Change Own Password")
def change_own_password(
    payload: ChangePasswordRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise AuthenticationError("Current password is incorrect.")
    org = ensure_org_settings(db)
    if len(payload.new_password) < org.password_min_length:
        raise AppException(
            f"Password must be at least {org.password_min_length} characters.",
            code="PASSWORD_POLICY_VIOLATION",
            status_code=422,
        )
    current_user.hashed_password = hash_password(payload.new_password)
    current_user.password_updated_at = datetime.now(UTC)
    record_audit_log(
        db,
        actor=current_user,
        action="password_changed",
        module="authentication",
        entity_type="user",
        entity_reference=str(current_user.id),
        ip_address=request.client.host if request.client else None,
        details="User updated password",
    )
    db.commit()
    return MessageResponse(message="Password updated successfully.")


@router.get(
    "/me",
    response_model=UserRead,
    summary="Get Current Authenticated User",
)
def read_current_user(current_user: User = Depends(get_current_user)) -> UserRead:
    """Return the authenticated user's profile from the Bearer token."""
    return UserRead.model_validate(current_user)
