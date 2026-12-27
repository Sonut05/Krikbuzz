import enum
from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    false,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base


def utc_now() -> datetime:
    """Return timezone-aware current UTC timestamp."""
    return datetime.now(UTC)


class MatchStatus(str, enum.Enum):
    """Lifecycle status for a cricket match."""

    UPCOMING = "upcoming"
    LIVE = "live"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class MatchFormat(str, enum.Enum):
    """Supported cricket match formats."""

    T20 = "T20"
    ODI = "ODI"
    TEST = "Test"


class InningsStatus(str, enum.Enum):
    """Lifecycle status for a single innings."""

    UPCOMING = "upcoming"
    LIVE = "live"
    COMPLETED = "completed"


class Team(Base):
    """Cricket team metadata."""

    __tablename__ = "teams"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    short_name: Mapped[str] = mapped_column(String(12), unique=True, nullable=False)
    logo_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )

    players: Mapped[list["Player"]] = relationship(
        "Player",
        back_populates="team",
        cascade="all, delete-orphan",
    )


class Player(Base):
    """Squad player belonging to a Team."""

    __tablename__ = "players"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    team_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("teams.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    role: Mapped[str] = mapped_column(String(60), nullable=False)
    batting_style: Mapped[str | None] = mapped_column(String(60), nullable=True)
    bowling_style: Mapped[str | None] = mapped_column(String(60), nullable=True)

    team: Mapped["Team"] = relationship("Team", back_populates="players")


class Match(Base):
    """Cricket match header record."""

    __tablename__ = "matches"
    __table_args__ = (
        CheckConstraint(
            "match_format IN ('T20', 'ODI', 'Test')",
            name="valid_match_format",
        ),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(180), nullable=False)
    team_a: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("teams.id", ondelete="RESTRICT"),
        nullable=False,
    )
    team_b: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("teams.id", ondelete="RESTRICT"),
        nullable=False,
    )
    venue: Mapped[str] = mapped_column(String(180), nullable=False)
    status: Mapped[MatchStatus] = mapped_column(
        Enum(
            MatchStatus,
            name="match_status",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
            create_constraint=True,
        ),
        nullable=False,
        default=MatchStatus.UPCOMING,
        server_default=MatchStatus.UPCOMING.value,
        index=True,
    )
    current_innings: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=1,
        server_default="1",
    )
    overs_limit: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=20,
        server_default="20",
    )
    match_format: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default=MatchFormat.T20.value,
        server_default=MatchFormat.T20.value,
    )
    scheduled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    is_archived: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=false(),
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

    innings: Mapped[list["Innings"]] = relationship(
        "Innings",
        back_populates="match",
        cascade="all, delete-orphan",
        order_by="Innings.innings_number",
    )
    balls: Mapped[list["Ball"]] = relationship(
        "Ball",
        back_populates="match",
        cascade="all, delete-orphan",
        order_by="Ball.seq",
    )


class Innings(Base):
    """Cumulative match innings scoreboard state."""

    __tablename__ = "innings"
    __table_args__ = (
        UniqueConstraint("match_id", "innings_number", name="uq_innings_match_number"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    match_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("matches.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    innings_number: Mapped[int] = mapped_column(Integer, nullable=False)
    batting_team: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("teams.id", ondelete="RESTRICT"),
        nullable=False,
    )
    bowling_team: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("teams.id", ondelete="RESTRICT"),
        nullable=False,
    )
    runs: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    wickets: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    legal_balls: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    extras: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    status: Mapped[InningsStatus] = mapped_column(
        Enum(
            InningsStatus,
            name="innings_status",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
            create_constraint=True,
        ),
        nullable=False,
        default=InningsStatus.UPCOMING,
        server_default=InningsStatus.UPCOMING.value,
    )
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    match: Mapped["Match"] = relationship("Match", back_populates="innings")
    balls: Mapped[list["Ball"]] = relationship(
        "Ball",
        back_populates="innings",
        cascade="all, delete-orphan",
        order_by="Ball.seq",
    )


class Ball(Base):
    """Permanent ball-by-ball delivery log with strictly monotonic seq per match."""

    __tablename__ = "balls"
    __table_args__ = (
        UniqueConstraint("match_id", "seq", name="uq_balls_match_id_seq"),
        Index("ix_balls_match_id_seq", "match_id", "seq"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    match_id: Mapped[str] = mapped_column(
        String(64),
        ForeignKey("matches.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    innings_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("innings.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    seq: Mapped[int] = mapped_column(Integer, nullable=False)
    over_number: Mapped[int] = mapped_column(Integer, nullable=False)
    ball_number: Mapped[int] = mapped_column(Integer, nullable=False)
    batter: Mapped[str] = mapped_column(String(120), nullable=False)
    bowler: Mapped[str] = mapped_column(String(120), nullable=False)
    runs_batter: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    extras: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    total_runs: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    extra_type: Mapped[str | None] = mapped_column(String(24), nullable=True)
    is_legal: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    wicket: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    dismissal_type: Mapped[str | None] = mapped_column(String(40), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )

    match: Mapped["Match"] = relationship("Match", back_populates="balls")
    innings: Mapped["Innings"] = relationship("Innings", back_populates="balls")
