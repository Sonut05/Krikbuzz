import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class AICommentaryItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    match_id: str
    innings_id: int | None = None
    ball_sequence: int
    commentary_text: str
    commentary_type: str
    event_type: str
    source: str
    over_number: int
    ball_number: int
    batter: str | None = None
    bowler: str | None = None
    score_snapshot: str | None = None
    is_important: bool
    created_at: datetime


class AICommentaryListResponse(BaseModel):
    match_id: str
    items: list[AICommentaryItem]
    has_more: bool


class AskMatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(..., min_length=2, max_length=600)
    conversation_id: uuid.UUID | None = None

    @field_validator("question")
    @classmethod
    def strip_question(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Question must be at least 2 characters.")
        return cleaned


class AIMessageItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    role: Literal["user", "assistant"]
    message: str
    created_at: datetime


class AIConversationSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    match_id: str
    created_at: datetime
    updated_at: datetime
    message_count: int = 0
    preview: str | None = None


class AIConversationDetailResponse(BaseModel):
    id: uuid.UUID
    match_id: str
    created_at: datetime
    updated_at: datetime
    messages: list[AIMessageItem]


class AskMatchResponse(BaseModel):
    conversation_id: uuid.UUID
    match_id: str
    answer: str
    source: Literal["GEMINI", "FALLBACK"]
    is_estimate: bool = False
    messages: list[AIMessageItem]


class MatchInsightsResponse(BaseModel):
    match_id: str
    score_line: str
    batting_momentum: str
    bowling_pressure: str
    required_rate_analysis: str
    partnership_impact: str
    recent_trend: str
    estimated_win_probability: dict
    factors: list[str]
    disclaimer: str = "Estimated from live match statistics only — not official betting odds."
    source: Literal["GEMINI", "FALLBACK"] = "FALLBACK"
    updated_at: datetime


class MatchSummaryResponse(BaseModel):
    match_id: str
    mode: Literal["short", "detailed"]
    title: str
    summary: str
    score_line: str
    top_batters: list[dict]
    best_bowlers: list[dict]
    turning_points: list[str]
    source: Literal["GEMINI", "FALLBACK"] = "FALLBACK"
    updated_at: datetime
