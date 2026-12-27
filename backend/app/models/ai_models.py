import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    false,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


def utc_now() -> datetime:
    """Return timezone-aware current UTC timestamp."""
    return datetime.now(UTC)


class AICommentary(Base):
    """Persisted ball-by-ball and milestone AI commentary linked to ball sequence."""

    __tablename__ = "ai_commentaries"
    __table_args__ = (
        UniqueConstraint("match_id", "ball_sequence", name="uq_ai_commentary_match_seq"),
        Index("ix_ai_commentary_match_seq", "match_id", "ball_sequence"),
        Index("ix_ai_commentary_match_important", "match_id", "is_important"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    match_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("matches.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    innings_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("innings.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    ball_sequence: Mapped[int] = mapped_column(Integer, nullable=False)
    commentary_text: Mapped[str] = mapped_column(Text, nullable=False)
    commentary_type: Mapped[str] = mapped_column(String(24), nullable=False, default="ai")
    event_type: Mapped[str] = mapped_column(String(32), nullable=False, default="delivery")
    source: Mapped[str] = mapped_column(String(24), nullable=False, default="FALLBACK")
    over_number: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    ball_number: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    batter: Mapped[str | None] = mapped_column(String(120), nullable=True)
    bowler: Mapped[str | None] = mapped_column(String(120), nullable=True)
    score_snapshot: Mapped[str | None] = mapped_column(String(48), nullable=True)
    is_important: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, server_default=func.now()
    )


class AIMatchConversation(Base):
    """Per-user, per-match conversation thread for Ask the Match."""

    __tablename__ = "ai_match_conversations"
    __table_args__ = (
        Index("ix_ai_conv_user_match", "user_id", "match_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    match_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("matches.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
        server_default=func.now(),
    )


class AIMatchMessage(Base):
    """Individual user or assistant turn within an Ask the Match conversation."""

    __tablename__ = "ai_match_messages"
    __table_args__ = (
        Index("ix_ai_msg_conv_created", "conversation_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("ai_match_conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role: Mapped[str] = mapped_column(String(16), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, server_default=func.now()
    )
