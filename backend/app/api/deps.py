import uuid
from collections.abc import Callable

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.exceptions import (
    AuthenticationError,
    AuthorizationError,
    DatabaseUnavailableError,
)
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User, UserRole

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Resolve and validate the authenticated user from a Bearer JWT."""
    if credentials is None or not credentials.credentials:
        raise AuthenticationError("Missing bearer authentication token.")

    try:
        payload = decode_access_token(credentials.credentials)
        subject = payload.get("sub")
        token_type = payload.get("type")
        if not subject or token_type != "access":
            raise AuthenticationError("Invalid authentication token payload.")
        user_id = uuid.UUID(subject)
        token_jti = payload.get("jti")
    except (jwt.PyJWTError, ValueError) as exc:
        raise AuthenticationError("Invalid or expired authentication token.") from exc

    try:
        user = db.scalar(select(User).where(User.id == user_id))
        if user is not None and token_jti:
            from app.models.phase13_admin_security import UserSession

            sess = db.scalar(
                select(UserSession).where(UserSession.session_jti == str(token_jti))
            )
            if sess is not None and not sess.is_active:
                raise AuthenticationError("Session has been revoked or signed out.")
    except AuthenticationError:
        raise
    except SQLAlchemyError as exc:
        raise DatabaseUnavailableError(
            "Unable to verify user session against the database."
        ) from exc

    if user is None:
        raise AuthenticationError("Authenticated user no longer exists.")
    if not user.is_active:
        raise AuthorizationError("User account is inactive.")

    return user


def require_roles(*allowed_roles: UserRole) -> Callable[[User], User]:
    """Dependency factory enforcing role-based access control (RBAC)."""

    def role_guard(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise AuthorizationError(
                message="Insufficient role permissions for this resource.",
                details={
                    "required_roles": [role.value for role in allowed_roles],
                    "current_role": current_user.role.value,
                },
            )
        return current_user

    return role_guard
