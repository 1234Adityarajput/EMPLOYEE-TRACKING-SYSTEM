from fastapi import APIRouter, Depends, status
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.exceptions import (
    AuthenticationError,
    AuthorizationError,
    ConflictError,
    DatabaseUnavailableError,
)
from app.core.security import create_access_token, hash_password, verify_password
from app.db.session import get_db
from app.models.user import User, UserRole
from app.schemas.auth import LoginRequest, RegisterRequest, TokenResponse, UserRead

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register Employee Account (Foundation)",
)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> TokenResponse:
    """Create an employee account and issue an initial JWT access token."""
    normalized_email = payload.email.lower()
    try:
        existing = db.scalar(select(User).where(User.email == normalized_email))
        if existing is not None:
            raise ConflictError(
                message="An account with this email already exists.",
                code="EMAIL_ALREADY_REGISTERED",
            )

        user = User(
            email=normalized_email,
            full_name=payload.full_name.strip(),
            hashed_password=hash_password(payload.password),
            role=UserRole.EMPLOYEE,
            department=payload.department.strip() if payload.department else None,
            is_active=True,
        )
        db.add(user)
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

    settings = get_settings()
    token = create_access_token(subject=str(user.id), role=user.role.value)
    return TokenResponse(
        access_token=token,
        expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        user=UserRead.model_validate(user),
    )


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Authenticate User & Issue JWT",
)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    """Verify user credentials and issue a signed JWT access token."""
    normalized_email = payload.email.lower()
    try:
        user = db.scalar(select(User).where(User.email == normalized_email))
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            message="Database error during authentication. Ensure PostgreSQL is running and migrated.",
            details=str(exc.__class__.__name__),
        ) from exc

    if user is None or not verify_password(payload.password, user.hashed_password):
        raise AuthenticationError("Invalid email or password.")

    if not user.is_active:
        raise AuthorizationError("Account is disabled.")

    settings = get_settings()
    token = create_access_token(subject=str(user.id), role=user.role.value)
    return TokenResponse(
        access_token=token,
        expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        user=UserRead.model_validate(user),
    )


@router.post(
    "/bootstrap-admin",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Initial Administrator Account (First-Run Only)",
)
def bootstrap_admin(
    payload: RegisterRequest, db: Session = Depends(get_db)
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

        user = User(
            email=normalized_email,
            full_name=payload.full_name.strip(),
            hashed_password=hash_password(payload.password),
            role=UserRole.ADMIN,
            department=payload.department.strip() if payload.department else "Administration",
            is_active=True,
        )
        db.add(user)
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

    settings = get_settings()
    token = create_access_token(subject=str(user.id), role=user.role.value)
    return TokenResponse(
        access_token=token,
        expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        user=UserRead.model_validate(user),
    )


@router.get(
    "/me",
    response_model=UserRead,
    summary="Get Current Authenticated User",
)
def read_current_user(current_user: User = Depends(get_current_user)) -> UserRead:
    """Return the authenticated user's profile from the Bearer token."""
    return UserRead.model_validate(current_user)
