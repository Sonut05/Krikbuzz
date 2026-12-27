import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.revoked_token import RevokedToken
from app.models.user import User, UserRole


class UserRepository:
    """Data access layer for User and RevokedToken persistence."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, user_id: uuid.UUID) -> User | None:
        stmt = select(User).where(User.id == user_id)
        return self.db.scalar(stmt)

    def get_by_email(self, email: str) -> User | None:
        stmt = select(User).where(User.email == email)
        return self.db.scalar(stmt)

    def create(
        self,
        *,
        name: str,
        email: str,
        hashed_password: str,
        role: UserRole = UserRole.FAN,
    ) -> User:
        user = User(
            name=name,
            email=email,
            hashed_password=hashed_password,
            role=role,
            is_active=True,
        )
        self.db.add(user)
        self.db.commit()
        self.db.refresh(user)
        return user

    def is_token_revoked(self, jti: str) -> bool:
        stmt = select(RevokedToken.id).where(RevokedToken.jti == jti)
        return self.db.scalar(stmt) is not None

    def revoke_token(self, *, jti: str, user_id: uuid.UUID, expires_at: datetime) -> None:
        if self.is_token_revoked(jti):
            return
        record = RevokedToken(
            jti=jti,
            user_id=user_id,
            expires_at=expires_at,
        )
        self.db.add(record)
        self.db.commit()
