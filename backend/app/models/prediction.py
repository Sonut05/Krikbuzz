import enum
import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


def utc_now() -> datetime:
    """Return timezone-aware current UTC timestamp."""
    return datetime.now(UTC)


class PredictionBucket(str, enum.Enum):
    """Allowed run-range buckets for over predictions."""

    LOW = "0-5"
    MID = "6-10"
    HIGH = "11+"


class PredictionStatus(str, enum.Enum):
    """Lifecycle status for a user's over prediction."""

    PENDING = "pending"
    LOCKED = "locked"
    SCORED = "scored"


class Prediction(Base):
    """Persistent user prediction for total runs in a single over."""

    __tablename__ = "predictions"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "match_id",
            "innings_number",
            "over_number",
            name="uq_predictions_user_match_inn_over",
        ),
        CheckConstraint(
            "predicted_bucket IN ('0-5', '6-10', '11+')",
            name="valid_bucket",
        ),
        Index(
            "ix_predictions_match_inn_over_status",
            "match_id",
            "innings_number",
            "over_number",
            "status",
        ),
        Index(
            "ix_predictions_match_user_points",
            "match_id",
            "user_id",
            "points",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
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
    innings_number: Mapped[int] = mapped_column(Integer, nullable=False)
    over_number: Mapped[int] = mapped_column(Integer, nullable=False)
    predicted_bucket: Mapped[str] = mapped_column(String(16), nullable=False)
    actual_runs: Mapped[int | None] = mapped_column(Integer, nullable=True)
    points: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    status: Mapped[PredictionStatus] = mapped_column(
        Enum(
            PredictionStatus,
            name="prediction_status",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
            create_constraint=True,
        ),
        nullable=False,
        default=PredictionStatus.PENDING,
        server_default=PredictionStatus.PENDING.value,
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
        server_default=func.now(),
    )
