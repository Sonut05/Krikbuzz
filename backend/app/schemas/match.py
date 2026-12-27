from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.match import InningsStatus, MatchStatus
from app.services.scoring import DismissalType, ExtraType


class TeamSummary(BaseModel):
    """Public team metadata."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    short_name: str
    logo_url: str | None = None


class InningsSummary(BaseModel):
    """Scoreboard summary for a single innings."""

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


class MatchSummaryResponse(BaseModel):
    """List item returned by GET /api/matches."""

    id: str
    name: str
    venue: str
    status: MatchStatus
    team_a: TeamSummary
    team_b: TeamSummary
    current_innings: int
    score: int
    wickets: int
    legal_balls: int
    overs: str
    extras: int
    run_rate: float
    overs_limit: int
    last_seq: int
    updated_at: datetime


class MatchDetailResponse(MatchSummaryResponse):
    """Full match detail returned by GET /api/matches/{match_id}."""

    target: int | None = None
    innings: list[InningsSummary]
    current_innings_summary: InningsSummary | None = None


class BallItemResponse(BaseModel):
    """Ball event shape matching the Step 3 required contract."""

    seq: int
    innings: int
    over: int
    ball: int
    runs: int
    totalRuns: int
    extras: int
    extraType: str | None = None
    wicket: bool
    dismissalType: str | None = None
    isLegal: bool
    batter: str
    bowler: str
    createdAt: datetime


class BallsListResponse(BaseModel):
    """Response envelope for GET /api/matches/{match_id}/balls."""

    balls: list[BallItemResponse]


class SimulateBallRequest(BaseModel):
    """Optional admin override for deterministic ball simulation."""

    model_config = ConfigDict(extra="forbid")

    runs_batter: int = Field(default=0, ge=0, le=6)
    extra_type: ExtraType | None = None
    extra_runs: int = Field(default=0, ge=0, le=6)
    wicket: bool = False
    dismissal_type: DismissalType | None = None
    batter: str | None = Field(default=None, max_length=120)
    bowler: str | None = Field(default=None, max_length=120)


class SimulateBallResponse(BaseModel):
    """Result returned by admin-only POST /api/matches/{match_id}/simulate."""

    matchId: str
    ball: BallItemResponse
    score: int
    wickets: int
    overs: str
    runRate: float


class ScorecardBatterRow(BaseModel):
    """Aggregated batting scorecard row derived from persisted deliveries."""

    name: str
    runs: int
    balls: int
    fours: int
    sixes: int
    strike_rate: float
    is_out: bool = False
    dismissal: str | None = None


class ScorecardBowlerRow(BaseModel):
    """Aggregated bowling scorecard row derived from persisted deliveries."""

    name: str
    overs: str
    legal_balls: int
    maidens: int
    runs: int
    wickets: int
    economy: float


class ScorecardExtrasBreakdown(BaseModel):
    wides: int = 0
    no_balls: int = 0
    byes: int = 0
    leg_byes: int = 0
    total: int = 0


class FallOfWicketItem(BaseModel):
    wicket_number: int
    batter: str
    score: int
    overs: str


class InningsScorecard(BaseModel):
    innings_number: int
    batting_team: str
    bowling_team: str
    runs: int
    wickets: int
    overs: str
    run_rate: float
    status: InningsStatus
    extras: ScorecardExtrasBreakdown
    batting: list[ScorecardBatterRow]
    bowling: list[ScorecardBowlerRow]
    fall_of_wickets: list[FallOfWicketItem]


class MatchScorecardResponse(BaseModel):
    match_id: str
    innings: list[InningsScorecard]
