from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import require_fan
from app.database.session import get_db
from app.models.user import User
from app.schemas.prediction import (
    LeaderboardResponse,
    PredictionCreateRequest,
    PredictionListResponse,
    PredictionResponse,
)
from app.services.predictions import (
    get_match_leaderboard,
    list_user_predictions,
    submit_prediction,
)

router = APIRouter(prefix="/matches", tags=["predictions"])


@router.post(
    "/{match_id}/predictions",
    response_model=PredictionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit an over run prediction",
)
def create_prediction(
    match_id: str,
    payload: PredictionCreateRequest,
    current_user: User = Depends(require_fan),
    db: Session = Depends(get_db),
) -> PredictionResponse:
    """Submit a single prediction for an upcoming over (always attributed to caller)."""
    prediction = submit_prediction(
        db,
        user_id=current_user.id,
        match_id=match_id,
        payload=payload,
    )
    return PredictionResponse.model_validate(prediction)


@router.get(
    "/{match_id}/predictions/me",
    response_model=PredictionListResponse,
    summary="Get current user's predictions for a match",
)
def get_my_predictions(
    match_id: str,
    current_user: User = Depends(require_fan),
    db: Session = Depends(get_db),
) -> PredictionListResponse:
    """Return authenticated user's predictions, including status and points."""
    items = list_user_predictions(db, user_id=current_user.id, match_id=match_id)
    return PredictionListResponse(
        predictions=[PredictionResponse.model_validate(item) for item in items]
    )


@router.get(
    "/{match_id}/leaderboard",
    response_model=LeaderboardResponse,
    summary="Get ranked leaderboard for a match",
)
def get_leaderboard(
    match_id: str,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> LeaderboardResponse:
    """Return public leaderboard rankings ordered by points, accuracy, and name."""
    return get_match_leaderboard(db, match_id=match_id, limit=limit, offset=offset)
