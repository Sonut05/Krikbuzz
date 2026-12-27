import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.logging import get_logger
from app.core.security import (
    DUMMY_PASSWORD_HASH,
    create_access_token,
    hash_password,
    normalize_email,
    verify_password,
)
from app.models.user import User, UserRole
from app.repositories.user_repository import UserRepository
from app.schemas.auth import AuthResponse, LoginRequest, SignupRequest, UserPublicResponse

logger = get_logger(__name__)


class AuthService:
    """Authentication business logic for signup, login, and token revocation."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.users = UserRepository(db)

    def signup(self, payload: SignupRequest) -> AuthResponse:
        email = normalize_email(str(payload.email))
        if self.users.get_by_email(email) is not None:
            raise AppError(
                message="Unable to create account with this email address.",
                status_code=status.HTTP_409_CONFLICT,
                code="email_already_registered",
            )

        hashed = hash_password(payload.password)
        try:
            user = self.users.create(
                name=payload.name,
                email=email,
                hashed_password=hashed,
                # Always enforce FAN role on public signup.
                role=UserRole.FAN,
            )
        except IntegrityError as exc:
            self.db.rollback()
            raise AppError(
                message="Unable to create account with this email address.",
                status_code=status.HTTP_409_CONFLICT,
                code="email_already_registered",
            ) from exc

        token, _, _ = create_access_token(user_id=user.id, role=user.role.value)
        logger.info("user_signed_up", user_id=str(user.id), role=user.role.value)
        return AuthResponse(
            token=token,
            user=UserPublicResponse.model_validate(user),
        )

    def login(self, payload: LoginRequest) -> AuthResponse:
        email = normalize_email(str(payload.email))
        user = self.users.get_by_email(email)

        if user is None:
            # Perform dummy verification to reduce timing side-channel enumeration.
            verify_password(payload.password, DUMMY_PASSWORD_HASH)
            raise AppError(
                message="Invalid email or password.",
                status_code=status.HTTP_401_UNAUTHORIZED,
                code="invalid_credentials",
            )

        if not verify_password(payload.password, user.hashed_password) or not user.is_active:
            logger.warning("login_failed", user_id=str(user.id), is_active=user.is_active)
            raise AppError(
                message="Invalid email or password.",
                status_code=status.HTTP_401_UNAUTHORIZED,
                code="invalid_credentials",
            )

        token, _, _ = create_access_token(user_id=user.id, role=user.role.value)
        logger.info("user_logged_in", user_id=str(user.id), role=user.role.value)
        return AuthResponse(
            token=token,
            user=UserPublicResponse.model_validate(user),
        )

    def logout(self, claims: dict[str, Any]) -> None:
        jti = str(claims["jti"])
        user_id = uuid.UUID(str(claims["sub"]))
        expires_at = datetime.fromtimestamp(int(claims["exp"]), tz=UTC)
        self.users.revoke_token(jti=jti, user_id=user_id, expires_at=expires_at)
        logger.info("user_logged_out", user_id=str(user_id))

    def get_active_user_by_id(self, user_id: uuid.UUID) -> User | None:
        user = self.users.get_by_id(user_id)
        if user is None or not user.is_active:
            return None
        return user
