import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import status

from app.core.config import settings
from app.core.errors import AppError

_password_hasher = PasswordHasher(
    time_cost=2,
    memory_cost=65536,
    parallelism=2,
    hash_len=32,
    salt_len=16,
)

# Precomputed dummy hash used during failed email lookups to equalize timing.
DUMMY_PASSWORD_HASH: str = _password_hasher.hash("DummyPassword123!")

_UPPER_RE = re.compile(r"[A-Z]")
_LOWER_RE = re.compile(r"[a-z]")
_DIGIT_RE = re.compile(r"\d")


def normalize_email(email: str) -> str:
    """Trim whitespace and lowercase email addresses consistently."""
    return email.strip().lower()


def validate_password_strength(password: str) -> str:
    """Validate password complexity requirements for signup/admin creation."""
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if len(password) > 128:
        raise ValueError("Password must not exceed 128 characters.")
    if not _UPPER_RE.search(password):
        raise ValueError("Password must include at least one uppercase letter.")
    if not _LOWER_RE.search(password):
        raise ValueError("Password must include at least one lowercase letter.")
    if not _DIGIT_RE.search(password):
        raise ValueError("Password must include at least one number.")
    return password


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plaintext password against a stored Argon2id hash."""
    try:
        return _password_hasher.verify(hashed_password, plain_password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def create_access_token(
    user_id: uuid.UUID,
    role: str,
    expires_delta: timedelta | None = None,
) -> tuple[str, str, datetime]:
    """Generate a signed JWT access token and return (token, jti, expires_at)."""
    now = datetime.now(UTC)
    expire_delta = expires_delta or timedelta(minutes=settings.jwt_expire_minutes)
    expires_at = now + expire_delta
    jti = str(uuid.uuid4())

    payload: dict[str, Any] = {
        "sub": str(user_id),
        "role": role,
        "jti": jti,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
        "iss": settings.jwt_issuer,
        "typ": "access",
    }
    token = jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)
    return token, jti, expires_at


def decode_access_token(token: str) -> dict[str, Any]:
    """Verify and decode a signed JWT access token."""
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
            issuer=settings.jwt_issuer,
            options={"require": ["sub", "exp", "iat", "jti", "role", "iss"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise AppError(
            message="Your session has expired. Please sign in again.",
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="token_expired",
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise AppError(
            message="Invalid authentication token.",
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="invalid_token",
        ) from exc

    if payload.get("typ") != "access":
        raise AppError(
            message="Invalid authentication token type.",
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="invalid_token",
        )

    try:
        uuid.UUID(str(payload["sub"]))
    except (ValueError, KeyError) as exc:
        raise AppError(
            message="Invalid authentication token subject.",
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="invalid_token",
        ) from exc

    return payload
