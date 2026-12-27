import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.core.security import normalize_email, validate_password_strength
from app.models.user import UserRole


class SignupRequest(BaseModel):
    """Public registration payload.

    `extra="forbid"` rejects unexpected fields (such as `role: "admin"`) so
    privilege escalation cannot be attempted during public signup.
    """

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if len(cleaned) < 2:
            raise ValueError("Name must be at least 2 characters long.")
        return cleaned

    @field_validator("email")
    @classmethod
    def lowercase_email(cls, value: EmailStr) -> str:
        return normalize_email(str(value))

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, value: str) -> str:
        return validate_password_strength(value)


class LoginRequest(BaseModel):
    """User login payload."""

    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def lowercase_email(cls, value: EmailStr) -> str:
        return normalize_email(str(value))


class UserPublicResponse(BaseModel):
    """Public user representation returned on signup/login (never exposes password hash)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    email: EmailStr
    role: UserRole


class UserMeResponse(UserPublicResponse):
    """Authenticated user profile returned by GET /api/auth/me."""

    is_active: bool
    created_at: datetime
    updated_at: datetime


class AuthResponse(BaseModel):
    """Exact authentication contract returned by signup and login."""

    token: str
    user: UserPublicResponse


class LogoutResponse(BaseModel):
    """Logout acknowledgement."""

    status: Literal["ok"] = "ok"
    message: str = "Logged out successfully."
