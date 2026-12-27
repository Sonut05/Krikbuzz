import random
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.logging import get_logger
from app.models.match import Ball, Innings, InningsStatus, Match, MatchStatus, Player, Team
from app.services.predictions import lock_over_predictions, score_completed_over
from app.services.scoring import (
    DeliveryInput,
    InningsScoreState,
    ScoredDelivery,
    score_delivery,
)
from app.simulator.generator import (
    DEMO_MATCH_ID,
    DEMO_MATCH_NAME,
    DEMO_PLAYERS,
    DEMO_TEAMS,
    DEMO_VENUE,
    generate_realistic_delivery,
)

logger = get_logger(__name__)


def _utc_now() -> datetime:
    return datetime.now(UTC)


@dataclass(frozen=True)
class SimulatedBallResult:
    """Result persisted after scoring a single delivery."""

    match_id: str
    innings_number: int
    ball: Ball
    innings: Innings
    scored: ScoredDelivery
    scored_over_number: int | None = None
    scored_predictions_count: int = 0


def ensure_demo_match_initialized(db: Session) -> Match:
    """Idempotently create the demo teams, players, match 'demo', and innings 1.

    If match 'demo' already exists, leaves all scores, innings, and balls untouched
    so restarts resume seamlessly from the persisted state.
    """
    existing = db.get(Match, DEMO_MATCH_ID)
    if existing is not None:
        return existing

    # Ensure demo teams exist.
    for team_data in DEMO_TEAMS:
        if db.get(Team, team_data["id"]) is None:
            db.add(Team(**team_data))
    db.flush()

    # Ensure players exist for each team.
    for team_id, players in DEMO_PLAYERS.items():
        for player_data in players:
            if db.get(Player, player_data["id"]) is None:
                db.add(Player(team_id=team_id, **player_data))
    db.flush()

    now = _utc_now()
    match = Match(
        id=DEMO_MATCH_ID,
        name=DEMO_MATCH_NAME,
        team_a="mum",
        team_b="blr",
        venue=DEMO_VENUE,
        status=MatchStatus.LIVE,
        current_innings=1,
        overs_limit=20,
        created_at=now,
        updated_at=now,
    )
    db.add(match)
    db.flush()

    innings_1 = Innings(
        match_id=DEMO_MATCH_ID,
        innings_number=1,
        batting_team="mum",
        bowling_team="blr",
        runs=0,
        wickets=0,
        legal_balls=0,
        extras=0,
        status=InningsStatus.LIVE,
        started_at=now,
    )
    db.add(innings_1)
    db.commit()
    db.refresh(match)

    logger.info("demo_match_initialized", match_id=DEMO_MATCH_ID, innings=1)
    return match


def _get_or_create_active_innings(db: Session, match: Match) -> tuple[Innings, int | None]:
    """Return the active innings and optional chase target_runs."""
    innings = db.scalar(
        select(Innings).where(
            Innings.match_id == match.id,
            Innings.innings_number == match.current_innings,
        )
    )
    if innings is None:
        batting_team = match.team_a if match.current_innings % 2 == 1 else match.team_b
        bowling_team = match.team_b if batting_team == match.team_a else match.team_a
        innings = Innings(
            match_id=match.id,
            innings_number=match.current_innings,
            batting_team=batting_team,
            bowling_team=bowling_team,
            status=InningsStatus.LIVE,
            started_at=_utc_now(),
        )
        db.add(innings)
        db.flush()

    target_runs: int | None = None
    if innings.innings_number % 2 == 0:
        prev_innings = db.scalar(
            select(Innings).where(
                Innings.match_id == match.id,
                Innings.innings_number == innings.innings_number - 1,
            )
        )
        if prev_innings is not None:
            target_runs = prev_innings.runs + 1

    return innings, target_runs


def _roster_names(db: Session, team_id: str) -> list[str]:
    stmt = select(Player.name).where(Player.team_id == team_id).order_by(Player.id)
    return list(db.scalars(stmt).all())


def step_match_delivery(
    db: Session,
    match_id: str,
    *,
    delivery: DeliveryInput | None = None,
    rng: random.Random | None = None,
    continuous_demo: bool = True,
) -> SimulatedBallResult:
    """Persist exactly one scored delivery in a single database transaction.

    Uses `SELECT ... FOR UPDATE` on PostgreSQL to serialize concurrent updates.
    The unique constraint `(match_id, seq)` provides an additional safety net.
    """
    is_postgres = db.bind is not None and db.bind.dialect.name == "postgresql"
    match_stmt = select(Match).where(Match.id == match_id)
    if is_postgres:
        match_stmt = match_stmt.with_for_update()
    match = db.scalar(match_stmt)
    if match is None:
        raise ValueError(f"Match {match_id!r} not found.")

    innings, target_runs = _get_or_create_active_innings(db, match)

    # If the current innings was already completed (e.g. from prior cycle), roll forward.
    if innings.status == InningsStatus.COMPLETED:
        next_innings_number = innings.innings_number + 1
        match.current_innings = next_innings_number
        match.status = MatchStatus.LIVE
        next_batting = match.team_a if next_innings_number % 2 == 1 else match.team_b
        next_bowling = match.team_b if next_batting == match.team_a else match.team_a
        innings = Innings(
            match_id=match.id,
            innings_number=next_innings_number,
            batting_team=next_batting,
            bowling_team=next_bowling,
            status=InningsStatus.LIVE,
            started_at=_utc_now(),
        )
        db.add(innings)
        db.flush()
        target_runs = None
        if next_innings_number % 2 == 0:
            prev = db.scalar(
                select(Innings).where(
                    Innings.match_id == match.id,
                    Innings.innings_number == next_innings_number - 1,
                )
            )
            if prev is not None:
                target_runs = prev.runs + 1

    if delivery is None:
        batting_roster = _roster_names(db, innings.batting_team)
        bowling_roster = _roster_names(db, innings.bowling_team)
        delivery = generate_realistic_delivery(
            batting_roster=batting_roster,
            bowling_roster=bowling_roster,
            wickets=innings.wickets,
            legal_balls=innings.legal_balls,
            rng=rng,
        )

    state = InningsScoreState(
        runs=innings.runs,
        wickets=innings.wickets,
        legal_balls=innings.legal_balls,
        extras=innings.extras,
        overs_limit=match.overs_limit,
        target_runs=target_runs,
    )
    scored = score_delivery(state, delivery)

    max_seq = db.scalar(select(func.max(Ball.seq)).where(Ball.match_id == match.id)) or 0
    next_seq = max_seq + 1
    now = _utc_now()

    ball = Ball(
        match_id=match.id,
        innings_id=innings.id,
        seq=next_seq,
        over_number=scored.over_number,
        ball_number=scored.ball_number,
        batter=delivery.batter,
        bowler=delivery.bowler,
        runs_batter=scored.runs_batter,
        extras=scored.extras,
        total_runs=scored.total_runs,
        extra_type=scored.extra_type.value if scored.extra_type else None,
        is_legal=scored.is_legal,
        wicket=scored.wicket,
        dismissal_type=scored.dismissal_type.value if scored.dismissal_type else None,
        created_at=now,
    )
    db.add(ball)
    db.flush()

    # Lock any pending predictions for this over as soon as its first delivery lands.
    lock_over_predictions(
        db,
        match_id=match.id,
        innings_number=innings.innings_number,
        over_number=scored.over_number,
    )

    innings.runs = scored.new_runs
    innings.wickets = scored.new_wickets
    innings.legal_balls = scored.new_legal_balls
    innings.extras = scored.new_extras
    innings.status = InningsStatus.LIVE
    if innings.started_at is None:
        innings.started_at = now

    match.status = MatchStatus.LIVE
    match.updated_at = now

    scored_over_number: int | None = None
    scored_predictions_count = 0
    if scored.over_completed or scored.innings_completed:
        scored_over_number = scored.over_number
        scored_predictions_count = score_completed_over(
            db,
            match_id=match.id,
            innings_id=innings.id,
            innings_number=innings.innings_number,
            over_number=scored.over_number,
        )

    if scored.innings_completed:
        innings.status = InningsStatus.COMPLETED
        innings.completed_at = now
        if continuous_demo and match.id == DEMO_MATCH_ID:
            # Advance to next innings continuously without resetting historical balls or seq.
            next_num = innings.innings_number + 1
            match.current_innings = next_num
            next_batting = match.team_a if next_num % 2 == 1 else match.team_b
            next_bowling = match.team_b if next_batting == match.team_a else match.team_a
            db.add(
                Innings(
                    match_id=match.id,
                    innings_number=next_num,
                    batting_team=next_batting,
                    bowling_team=next_bowling,
                    status=InningsStatus.LIVE,
                    started_at=now,
                )
            )
        elif innings.innings_number % 2 == 1:
            match.current_innings = innings.innings_number + 1
            next_batting = match.team_b
            next_bowling = match.team_a
            db.add(
                Innings(
                    match_id=match.id,
                    innings_number=match.current_innings,
                    batting_team=next_batting,
                    bowling_team=next_bowling,
                    status=InningsStatus.LIVE,
                    started_at=now,
                )
            )
        else:
            match.status = MatchStatus.COMPLETED

    db.commit()
    db.refresh(ball)
    db.refresh(innings)
    return SimulatedBallResult(
        match_id=match.id,
        innings_number=innings.innings_number,
        ball=ball,
        innings=innings,
        scored=scored,
        scored_over_number=scored_over_number,
        scored_predictions_count=scored_predictions_count,
    )
