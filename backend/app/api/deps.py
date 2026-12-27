import uuid
from collections.abc import Callable
from typing import Any

from fastapi import Depends, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import decode_access_token
from app.database.session import get_db
from app.models.user import User, UserRole
from app.repositories.user_repository import UserRepository

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_token_claims(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    """Extract and validate JWT Bearer claims from the Authorization header."""
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise AppError(
            message="Authentication credentials were not provided.",
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="missing_token",
        )
    return decode_access_token(credentials.credentials)


def get_current_user(
    claims: dict[str, Any] = Depends(get_current_token_claims),
    db: Session = Depends(get_db),
) -> User:
    """Resolve the active, non-revoked authenticated user from JWT claims."""
    repo = UserRepository(db)
    jti = str(claims["jti"])
    if repo.is_token_revoked(jti):
        raise AppError(
            message="This session has been revoked. Please sign in again.",
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="token_revoked",
        )

    user_id = uuid.UUID(str(claims["sub"]))
    user = repo.get_by_id(user_id)
    if user is None or not user.is_active:
        raise AppError(
            message="Account not found or inactive.",
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="inactive_user",
        )
    return user


def require_roles(*allowed_roles: UserRole) -> Callable[[User], User]:
    """Build a FastAPI dependency enforcing backend role-based access control."""

    def _role_guard(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise AppError(
                message="You do not have permission to access this resource.",
                status_code=status.HTTP_403_FORBIDDEN,
                code="forbidden",
            )
        return current_user

    return _role_guard


require_fan = require_roles(UserRole.FAN, UserRole.ADMIN)
require_admin = require_roles(UserRole.ADMIN)
