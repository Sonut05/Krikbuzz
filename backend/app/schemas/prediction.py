import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.prediction import PredictionBucket, PredictionStatus


class PredictionCreateRequest(BaseModel):
    """Fan over-run prediction request.

    `extra="forbid"` rejects spoofed fields such as `user_id` or `points`.
    """

    model_config = ConfigDict(extra="forbid")

    innings: int = Field(..., ge=1)
    over: int = Field(..., ge=0)
    bucket: PredictionBucket


class PredictionResponse(BaseModel):
    """Persisted prediction record returned to its owner."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    match_id: str
    innings_number: int
    over_number: int
    predicted_bucket: str
    actual_runs: int | None = None
    points: int
    status: PredictionStatus
    created_at: datetime
    updated_at: datetime


class PredictionListResponse(BaseModel):
    """Response envelope for GET /api/matches/{id}/predictions/me."""

    predictions: list[PredictionResponse]


class LeaderboardEntryResponse(BaseModel):
    """Public leaderboard row — never exposes email, passwords, or JWT data."""

    rank: int
    user_id: uuid.UUID
    display_name: str
    total_points: int
    correct_predictions: int
    total_predictions: int


class LeaderboardResponse(BaseModel):
    """Paginated leaderboard response for GET /api/matches/{id}/leaderboard."""

    entries: list[LeaderboardEntryResponse]
    total: int
    limit: int
    offset: int
