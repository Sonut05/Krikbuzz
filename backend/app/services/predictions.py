import uuid
from datetime import UTC, datetime

from fastapi import status
from sqlalchemy import case, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.logging import get_logger
from app.models.match import Ball, Innings, InningsStatus, Match
from app.models.prediction import Prediction, PredictionBucket, PredictionStatus
from app.models.user import User
from app.schemas.prediction import (
    LeaderboardEntryResponse,
    LeaderboardResponse,
    PredictionCreateRequest,
)

logger = get_logger(__name__)

_BUCKET_ORDER: tuple[str, ...] = (
    PredictionBucket.LOW.value,
    PredictionBucket.MID.value,
    PredictionBucket.HIGH.value,
)


def _utc_now() -> datetime:
    return datetime.now(UTC)


def bucket_for_runs(total_runs: int) -> PredictionBucket:
    """Map actual total over runs (batter + all extras) to its bucket."""
    if total_runs <= 5:
        return PredictionBucket.LOW
    if total_runs <= 10:
        return PredictionBucket.MID
    return PredictionBucket.HIGH


def calculate_prediction_points(predicted_bucket: str, actual_runs: int) -> int:
    """Award 10 points for exact match, 3 for adjacent bucket, 0 otherwise."""
    actual_bucket = bucket_for_runs(actual_runs).value
    pred_idx = _BUCKET_ORDER.index(predicted_bucket)
    actual_idx = _BUCKET_ORDER.index(actual_bucket)
    distance = abs(pred_idx - actual_idx)
    if distance == 0:
        return 10
    if distance == 1:
        return 3
    return 0


def has_over_started(
    db: Session,
    *,
    match_id: str,
    innings: Innings,
    over_number: int,
) -> bool:
    """Return True if ANY delivery (including wide or no-ball) exists for this over."""
    if innings.status == InningsStatus.COMPLETED:
        return True
    if innings.legal_balls > over_number * 6:
        return True
    first_ball_id = db.scalar(
        select(Ball.id)
        .where(
            Ball.match_id == match_id,
            Ball.innings_id == innings.id,
            Ball.over_number == over_number,
        )
        .limit(1)
    )
    return first_ball_id is not None


def lock_over_predictions(
    db: Session,
    *,
    match_id: str,
    innings_number: int,
    over_number: int,
) -> int:
    """Mark pending predictions for an over as locked once its first delivery is committed."""
    stmt = (
        update(Prediction)
        .where(
            Prediction.match_id == match_id,
            Prediction.innings_number == innings_number,
            Prediction.over_number == over_number,
            Prediction.status == PredictionStatus.PENDING,
        )
        .values(status=PredictionStatus.LOCKED, updated_at=_utc_now())
    )
    result = db.execute(stmt)
    return int(result.rowcount or 0)


def calculate_over_total_runs(
    db: Session,
    *,
    match_id: str,
    innings_id: int,
    over_number: int,
) -> int:
    """Sum persisted total_runs (batter runs + all extras, wides, no-balls) for an over."""
    total = db.scalar(
        select(func.coalesce(func.sum(Ball.total_runs), 0)).where(
            Ball.match_id == match_id,
            Ball.innings_id == innings_id,
            Ball.over_number == over_number,
        )
    )
    return int(total or 0)


def score_completed_over(
    db: Session,
    *,
    match_id: str,
    innings_id: int,
    innings_number: int,
    over_number: int,
) -> int:
    """Score all non-scored predictions for a completed over inside the current transaction.

    Idempotent: predictions already marked `scored` are skipped so restarts or repeated
    completion signals can never award points twice.
    """
    actual_runs = calculate_over_total_runs(
        db,
        match_id=match_id,
        innings_id=innings_id,
        over_number=over_number,
    )

    predictions = list(
        db.scalars(
            select(Prediction).where(
                Prediction.match_id == match_id,
                Prediction.innings_number == innings_number,
                Prediction.over_number == over_number,
                Prediction.status != PredictionStatus.SCORED,
            )
        ).all()
    )
    if not predictions:
        return 0

    now = _utc_now()
    for prediction in predictions:
        prediction.actual_runs = actual_runs
        prediction.points = calculate_prediction_points(prediction.predicted_bucket, actual_runs)
        prediction.status = PredictionStatus.SCORED
        prediction.updated_at = now

    logger.info(
        "predictions_scored_for_over",
        match_id=match_id,
        innings=innings_number,
        over=over_number,
        actual_runs=actual_runs,
        count=len(predictions),
    )
    return len(predictions)


def submit_prediction(
    db: Session,
    *,
    user_id: uuid.UUID,
    match_id: str,
    payload: PredictionCreateRequest,
) -> Prediction:
    """Validate, lock-check, and persist a single prediction transactionally."""
    is_postgres = db.bind is not None and db.bind.dialect.name == "postgresql"
    match_stmt = select(Match).where(Match.id == match_id)
    if is_postgres:
        # Serialize against concurrent simulator commits on PostgreSQL.
        match_stmt = match_stmt.with_for_update()
    match = db.scalar(match_stmt)
    if match is None:
        raise AppError(
            message=f"Match '{match_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="match_not_found",
        )

    if payload.over >= match.overs_limit:
        raise AppError(
            message=f"Over {payload.over} is out of range for a {match.overs_limit}-over innings.",
            status_code=status.HTTP_400_BAD_REQUEST,
            code="invalid_over",
        )

    if payload.innings < match.current_innings:
        raise AppError(
            message="Predictions are closed for completed innings.",
            status_code=status.HTTP_409_CONFLICT,
            code="innings_completed",
        )

    if payload.innings > match.current_innings + 1:
        raise AppError(
            message=f"Innings {payload.innings} is not open for predictions yet.",
            status_code=status.HTTP_400_BAD_REQUEST,
            code="invalid_innings",
        )

    innings = db.scalar(
        select(Innings).where(
            Innings.match_id == match_id,
            Innings.innings_number == payload.innings,
        )
    )
    if innings is not None and has_over_started(
        db,
        match_id=match_id,
        innings=innings,
        over_number=payload.over,
    ):
        raise AppError(
            message=f"Predictions for innings {payload.innings}, over {payload.over} are locked.",
            status_code=status.HTTP_409_CONFLICT,
            code="over_locked",
        )

    existing = db.scalar(
        select(Prediction.id).where(
            Prediction.user_id == user_id,
            Prediction.match_id == match_id,
            Prediction.innings_number == payload.innings,
            Prediction.over_number == payload.over,
        )
    )
    if existing is not None:
        raise AppError(
            message="You have already submitted a prediction for this over.",
            status_code=status.HTTP_409_CONFLICT,
            code="duplicate_prediction",
        )

    prediction = Prediction(
        user_id=user_id,
        match_id=match_id,
        innings_number=payload.innings,
        over_number=payload.over,
        predicted_bucket=payload.bucket.value,
        actual_runs=None,
        points=0,
        status=PredictionStatus.PENDING,
    )
    db.add(prediction)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            message="You have already submitted a prediction for this over.",
            status_code=status.HTTP_409_CONFLICT,
            code="duplicate_prediction",
        ) from exc

    db.refresh(prediction)
    return prediction


def list_user_predictions(
    db: Session,
    *,
    user_id: uuid.UUID,
    match_id: str,
) -> list[Prediction]:
    if db.get(Match, match_id) is None:
        raise AppError(
            message=f"Match '{match_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="match_not_found",
        )

    stmt = (
        select(Prediction)
        .where(Prediction.match_id == match_id, Prediction.user_id == user_id)
        .order_by(Prediction.innings_number.desc(), Prediction.over_number.desc())
    )
    return list(db.scalars(stmt).all())


def get_match_leaderboard(
    db: Session,
    *,
    match_id: str,
    limit: int = 20,
    offset: int = 0,
) -> LeaderboardResponse:
    """Rank users by total points DESC, correct predictions DESC, display name ASC."""
    if db.get(Match, match_id) is None:
        raise AppError(
            message=f"Match '{match_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="match_not_found",
        )

    correct_expr = func.sum(case((Prediction.points == 10, 1), else_=0))
    total_points_expr = func.coalesce(func.sum(Prediction.points), 0)
    total_preds_expr = func.count(Prediction.id)

    agg_stmt = (
        select(
            Prediction.user_id,
            User.name.label("display_name"),
            total_points_expr.label("total_points"),
            correct_expr.label("correct_predictions"),
            total_preds_expr.label("total_predictions"),
        )
        .join(User, Prediction.user_id == User.id)
        .where(
            Prediction.match_id == match_id,
            Prediction.status == PredictionStatus.SCORED,
        )
        .group_by(Prediction.user_id, User.name)
        .order_by(
            total_points_expr.desc(),
            correct_expr.desc(),
            User.name.asc(),
            Prediction.user_id.asc(),
        )
    )

    all_rows = db.execute(agg_stmt).all()
    total = len(all_rows)
    page_rows = all_rows[offset : offset + limit]

    entries = [
        LeaderboardEntryResponse(
            rank=offset + idx + 1,
            user_id=row.user_id,
            display_name=row.display_name,
            total_points=int(row.total_points or 0),
            correct_predictions=int(row.correct_predictions or 0),
            total_predictions=int(row.total_predictions or 0),
        )
        for idx, row in enumerate(page_rows)
    ]

    return LeaderboardResponse(
        entries=entries,
        total=total,
        limit=limit,
        offset=offset,
    )
