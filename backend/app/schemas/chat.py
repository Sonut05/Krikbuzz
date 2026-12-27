import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.chat import (
    ModerationAction,
    ModerationSource,
    ModerationStatus,
    ReportCategory,
    ReportStatus,
    RestrictionType,
)
from app.models.user import UserRole


class ModerationResult(BaseModel):
    """Structured result returned by deterministic, Gemini, or fallback moderation."""

    moderation_status: ModerationStatus
    category: str
    toxicity_score: float = Field(ge=0.0, le=1.0)
    confidence_score: float = Field(ge=0.0, le=1.0)
    reason: str
    recommended_action: ModerationAction
    source: ModerationSource = ModerationSource.RULE


class ChatAuthorResponse(BaseModel):
    id: uuid.UUID
    name: str
    role: UserRole


class ChatReplyPreview(BaseModel):
    id: uuid.UUID
    user_name: str
    content: str


class ChatReactionSummary(BaseModel):
    emoji: str
    count: int
    user_ids: list[str]


class ChatMessageResponse(BaseModel):
    id: uuid.UUID
    room_id: uuid.UUID
    match_id: str
    seq: int
    user: ChatAuthorResponse
    content: str
    reply_to_id: uuid.UUID | None = None
    reply_to: ChatReplyPreview | None = None
    client_msg_id: str | None = None
    moderation_status: ModerationStatus
    is_deleted: bool
    reactions: list[ChatReactionSummary] = []
    created_at: datetime


class ChatHistoryResponse(BaseModel):
    match_id: str
    room_id: uuid.UUID
    messages: list[ChatMessageResponse]
    has_more: bool
    oldest_seq: int | None = None
    newest_seq: int | None = None


class ChatSendMessageRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = Field(..., min_length=1, max_length=1000)
    reply_to_id: uuid.UUID | None = None
    client_msg_id: str | None = Field(default=None, max_length=64)

    @field_validator("content")
    @classmethod
    def strip_content(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message cannot be empty.")
        return cleaned


class ChatSendMessageResponse(BaseModel):
    status: Literal["approved", "flagged", "blocked"]
    message: ChatMessageResponse | None = None
    moderation: ModerationResult
    warning: str | None = None
    muted_until: datetime | None = None


class ChatReactionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    emoji: str = Field(..., min_length=1, max_length=16)


class ChatReportCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: ReportCategory
    details: str | None = Field(default=None, max_length=500)


class ChatReportResponse(BaseModel):
    id: uuid.UUID
    message_id: uuid.UUID
    reporter_id: uuid.UUID
    category: str
    details: str | None = None
    status: ReportStatus
    created_at: datetime


class AdminModerationSummary(BaseModel):
    total_messages: int
    total_reports: int
    pending_reports: int
    blocked_messages: int
    flagged_messages: int
    active_muted_users: int
    recent_actions_count: int


class AdminReportItem(BaseModel):
    id: uuid.UUID
    message_id: uuid.UUID
    match_id: str
    message_content: str
    message_deleted: bool
    message_moderation_status: ModerationStatus
    author_id: uuid.UUID
    author_name: str
    reporter_id: uuid.UUID
    reporter_name: str
    category: str
    details: str | None = None
    status: ReportStatus
    reviewed_by_id: uuid.UUID | None = None
    resolution_note: str | None = None
    created_at: datetime
    updated_at: datetime


class AdminReportReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal["APPROVE_MESSAGE", "DELETE_MESSAGE", "DISMISS", "MUTE_USER"]
    resolution_note: str | None = Field(default=None, max_length=500)
    mute_duration_minutes: int | None = Field(default=None, ge=1, le=10080)


class AdminMuteUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(..., min_length=2, max_length=500)
    duration_minutes: int = Field(default=15, ge=1, le=10080)
    restriction_type: RestrictionType = RestrictionType.MUTE


class AdminModerationLogItem(BaseModel):
    id: uuid.UUID
    message_id: uuid.UUID | None = None
    user_id: uuid.UUID
    user_name: str
    actor_id: uuid.UUID | None = None
    actor_name: str | None = None
    source: str
    moderation_status: str
    category: str
    toxicity_score: float
    confidence_score: float
    reason: str
    recommended_action: str
    created_at: datetime


class AdminRestrictionItem(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    user_name: str
    restriction_type: RestrictionType
    reason: str
    expires_at: datetime | None = None
    is_active: bool
    created_at: datetime


class AdminModerationOverviewResponse(BaseModel):
    summary: AdminModerationSummary
    reports: list[AdminReportItem]
    flagged_messages: list[ChatMessageResponse]
    active_restrictions: list[AdminRestrictionItem]
    recent_logs: list[AdminModerationLogItem]
