from typing import Any

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_token_claims, get_current_user
from app.core.rate_limit import enforce_login_rate_limit
from app.database.session import get_db
from app.models.user import User
from app.schemas.auth import (
    AuthResponse,
    LoginRequest,
    LogoutResponse,
    SignupRequest,
    UserMeResponse,
)
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["auth"])


def _client_ip(request: Request) -> str:
    forwarded_for = request.headers.get("X-Forwarded-For")
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@router.post(
    "/signup",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new fan account",
)
def signup(payload: SignupRequest, db: Session = Depends(get_db)) -> AuthResponse:
    """Register a new user account. Role is always defaulted to `fan`."""
    return AuthService(db).signup(payload)


@router.post(
    "/login",
    response_model=AuthResponse,
    status_code=status.HTTP_200_OK,
    summary="Authenticate user and issue JWT access token",
)
def login(
    payload: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> AuthResponse:
    """Verify credentials with rate limiting and return a Bearer JWT + public user profile."""
    enforce_login_rate_limit(_client_ip(request), str(payload.email))
    return AuthService(db).login(payload)


@router.get(
    "/me",
    response_model=UserMeResponse,
    status_code=status.HTTP_200_OK,
    summary="Get authenticated user profile",
)
def get_me(current_user: User = Depends(get_current_user)) -> UserMeResponse:
    """Return the currently authenticated user's profile without sensitive fields."""
    return UserMeResponse.model_validate(current_user)


@router.post(
    "/logout",
    response_model=LogoutResponse,
    status_code=status.HTTP_200_OK,
    summary="Revoke current JWT access token",
)
def logout(
    claims: dict[str, Any] = Depends(get_current_token_claims),
    db: Session = Depends(get_db),
) -> LogoutResponse:
    """Invalidate the caller's JWT server-side via the revoked token denylist."""
    AuthService(db).logout(claims)
    return LogoutResponse()
