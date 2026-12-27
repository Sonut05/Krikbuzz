import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.match import InningsStatus, MatchFormat, MatchStatus
from app.models.prediction import PredictionStatus
from app.models.user import UserRole


class RecentActivityItem(BaseModel):
    """Sanitized platform activity entry shown on the admin dashboard."""

    id: str
    kind: Literal["user_registered", "match_updated", "prediction_submitted", "ball_bowled"]
    title: str
    subtitle: str
    timestamp: datetime


class AdminDashboardResponse(BaseModel):
    """Aggregate KPI snapshot for GET /api/admin/dashboard."""

    total_users: int
    active_users: int
    total_matches: int
    live_matches: int
    upcoming_matches: int
    completed_matches: int
    cancelled_matches: int
    total_predictions: int
    scored_predictions: int
    total_prediction_points: int
    recent_activity: list[RecentActivityItem]


class AdminTeamInput(BaseModel):
    """Team fields accepted when creating or updating a match."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(..., min_length=2, max_length=120)
    short_name: str = Field(..., min_length=2, max_length=12)
    logo_url: str | None = Field(default=None, max_length=512)

    @field_validator("short_name")
    @classmethod
    def uppercase_short_name(cls, value: str) -> str:
        return value.upper()


class AdminMatchCreateRequest(BaseModel):
    """Payload for POST /api/admin/matches."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    id: str | None = Field(default=None, min_length=2, max_length=64, pattern=r"^[a-zA-Z0-9_-]+$")
    name: str | None = Field(default=None, max_length=180)
    team_a: AdminTeamInput
    team_b: AdminTeamInput
    venue: str = Field(..., min_length=2, max_length=180)
    scheduled_at: datetime | None = None
    match_format: MatchFormat = MatchFormat.T20
    overs_limit: int | None = Field(default=None, ge=1, le=90)
    status: MatchStatus = MatchStatus.UPCOMING

    @model_validator(mode="after")
    def validate_distinct_teams(self) -> "AdminMatchCreateRequest":
        if self.team_a.name.lower() == self.team_b.name.lower():
            raise ValueError("Team 1 and Team 2 must have different names.")
        if self.team_a.short_name.lower() == self.team_b.short_name.lower():
            raise ValueError("Team 1 and Team 2 must have different short names.")
        return self


class AdminMatchUpdateRequest(BaseModel):
    """Payload for PUT /api/admin/matches/{id}."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=2, max_length=180)
    team_a: AdminTeamInput | None = None
    team_b: AdminTeamInput | None = None
    venue: str | None = Field(default=None, min_length=2, max_length=180)
    scheduled_at: datetime | None = None
    match_format: MatchFormat | None = None
    overs_limit: int | None = Field(default=None, ge=1, le=90)
    status: MatchStatus | None = None


class AdminTeamResponse(BaseModel):
    id: str
    name: str
    short_name: str
    logo_url: str | None = None


class AdminInningsResponse(BaseModel):
    innings_number: int
    batting_team: str
    bowling_team: str
    runs: int
    wickets: int
    legal_balls: int
    overs: str
    extras: int
    run_rate: float
    status: InningsStatus


class AdminBallResponse(BaseModel):
    seq: int
    innings_id: int
    over_number: int
    ball_number: int
    batter: str
    bowler: str
    runs_batter: int
    extras: int
    total_runs: int
    extra_type: str | None = None
    is_legal: bool
    wicket: bool
    dismissal_type: str | None = None
    created_at: datetime


class AdminMatchSummaryResponse(BaseModel):
    id: str
    name: str
    venue: str
    status: MatchStatus
    match_format: str
    scheduled_at: datetime | None = None
    is_archived: bool
    team_a: AdminTeamResponse
    team_b: AdminTeamResponse
    current_innings: int
    overs_limit: int
    score: int
    wickets: int
    legal_balls: int
    overs: str
    extras: int
    run_rate: float
    last_seq: int
    simulator_state: Literal["running", "paused", "stopped"]
    total_predictions: int
    created_at: datetime
    updated_at: datetime


class AdminMatchDetailResponse(AdminMatchSummaryResponse):
    innings: list[AdminInningsResponse]
    recent_balls: list[AdminBallResponse]


class AdminMatchListResponse(BaseModel):
    matches: list[AdminMatchSummaryResponse]
    total: int


class AdminSimulatorControlResponse(BaseModel):
    match_id: str
    match_status: MatchStatus
    simulator_state: Literal["running", "paused", "stopped"]
    message: str


class AdminUserSummaryResponse(BaseModel):
    """Sanitized user view for admin lists — never exposes password hash or JWT."""

    id: uuid.UUID
    name: str
    email: str
    role: UserRole
    is_active: bool
    created_at: datetime
    updated_at: datetime
    total_predictions: int
    correct_predictions: int
    total_points: int


class AdminUserListResponse(BaseModel):
    users: list[AdminUserSummaryResponse]
    total: int
    limit: int
    offset: int


class AdminUserPredictionItem(BaseModel):
    id: uuid.UUID
    match_id: str
    innings_number: int
    over_number: int
    predicted_bucket: str
    actual_runs: int | None = None
    points: int
    status: PredictionStatus
    created_at: datetime


class AdminUserDetailResponse(AdminUserSummaryResponse):
    recent_predictions: list[AdminUserPredictionItem]


class AdminUserStatusUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    is_active: bool


class AdminUserRoleUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: UserRole


class AdminPredictionSummaryStats(BaseModel):
    total: int
    pending: int
    locked: int
    scored: int
    correct: int
    total_points_awarded: int


class AdminPredictionItemResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    user_name: str
    user_email: str
    match_id: str
    match_name: str
    innings_number: int
    over_number: int
    predicted_bucket: str
    actual_runs: int | None = None
    points: int
    status: PredictionStatus
    created_at: datetime
    updated_at: datetime


class AdminPredictionsResponse(BaseModel):
    summary: AdminPredictionSummaryStats
    predictions: list[AdminPredictionItemResponse]
    total: int
    limit: int
    offset: int


class TrendPoint(BaseModel):
    date: str
    count: int
    points: int = 0


class MatchParticipationStat(BaseModel):
    match_id: str
    match_name: str
    status: MatchStatus
    total_predictions: int
    unique_users: int
    points_awarded: int


class UserAnalyticsStat(BaseModel):
    user_id: uuid.UUID
    display_name: str
    role: UserRole
    total_predictions: int
    correct_predictions: int
    total_points: int


class AdminAnalyticsResponse(BaseModel):
    days: int
    start_date: str
    end_date: str
    user_registration_trends: list[TrendPoint]
    prediction_activity_trends: list[TrendPoint]
    match_participation: list[MatchParticipationStat]
    most_active_users: list[UserAnalyticsStat]
    top_performing_users: list[UserAnalyticsStat]
