import uuid
from typing import Literal

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import require_fan
from app.core.errors import AppError
from app.database.session import get_db
from app.models.user import User
from app.repositories.match_repository import MatchRepository
from app.schemas.ai import (
    AICommentaryItem,
    AICommentaryListResponse,
    AIConversationDetailResponse,
    AIConversationSummary,
    AskMatchRequest,
    AskMatchResponse,
    MatchInsightsResponse,
    MatchSummaryResponse,
)
from app.services.ai_commentary import list_commentary
from app.services.ask_match import (
    ask_match_question,
    delete_user_conversation,
    generate_match_insights,
    generate_match_summary,
    get_user_conversation,
    list_user_conversations,
)

router = APIRouter(prefix="/matches/{match_id}", tags=["ai"])


def _ensure_match_exists(db: Session, match_id: str) -> None:
    if MatchRepository(db).get_match(match_id) is None:
        raise AppError(
            message=f"Match '{match_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="match_not_found",
        )


@router.get(
    "/commentary",
    response_model=AICommentaryListResponse,
    summary="List chronological commentary for a match",
)
def get_match_commentary(
    match_id: str,
    filter_mode: Literal["all", "ai", "important"] = Query(default="all", alias="filter"),
    before_seq: int | None = Query(default=None, ge=1),
    limit: int = Query(default=40, ge=1, le=100),
    db: Session = Depends(get_db),
) -> AICommentaryListResponse:
    _ensure_match_exists(db, match_id)
    return list_commentary(
        db,
        match_id,
        filter_mode=filter_mode,
        before_seq=before_seq,
        limit=limit,
    )


@router.get(
    "/commentary/latest",
    response_model=AICommentaryItem | None,
    summary="Get the latest commentary item for a match",
)
def get_latest_commentary(
    match_id: str,
    db: Session = Depends(get_db),
) -> AICommentaryItem | None:
    _ensure_match_exists(db, match_id)
    resp = list_commentary(db, match_id, filter_mode="all", limit=1)
    return resp.items[-1] if resp.items else None


@router.get(
    "/ai/summary",
    response_model=MatchSummaryResponse,
    summary="Generate short or detailed AI match summary from verified statistics",
)
async def get_match_summary(
    match_id: str,
    mode: Literal["short", "detailed"] = Query(default="short"),
    db: Session = Depends(get_db),
) -> MatchSummaryResponse:
    return await generate_match_summary(db, match_id, mode=mode)


@router.get(
    "/ai/insights",
    response_model=MatchInsightsResponse,
    summary="Get contextual live match insights and estimated probability",
)
def get_match_insights(
    match_id: str,
    db: Session = Depends(get_db),
) -> MatchInsightsResponse:
    return generate_match_insights(db, match_id)


@router.post(
    "/ai/ask",
    response_model=AskMatchResponse,
    summary="Ask a natural-language question about the match (authenticated)",
)
async def ask_the_match(
    match_id: str,
    payload: AskMatchRequest,
    current_user: User = Depends(require_fan),
    db: Session = Depends(get_db),
) -> AskMatchResponse:
    return await ask_match_question(
        db,
        match_id=match_id,
        user_id=current_user.id,
        question=payload.question,
        conversation_id=payload.conversation_id,
    )


@router.get(
    "/ai/conversations",
    response_model=list[AIConversationSummary],
    summary="List the current user's Ask the Match conversations",
)
def list_conversations(
    match_id: str,
    current_user: User = Depends(require_fan),
    db: Session = Depends(get_db),
) -> list[AIConversationSummary]:
    _ensure_match_exists(db, match_id)
    return list_user_conversations(db, match_id=match_id, user_id=current_user.id)


@router.get(
    "/ai/conversations/{conversation_id}",
    response_model=AIConversationDetailResponse,
    summary="Get a single conversation owned by the current user",
)
def get_conversation(
    match_id: str,
    conversation_id: uuid.UUID,
    current_user: User = Depends(require_fan),
    db: Session = Depends(get_db),
) -> AIConversationDetailResponse:
    return get_user_conversation(
        db,
        match_id=match_id,
        conversation_id=conversation_id,
        user_id=current_user.id,
    )


@router.delete(
    "/ai/conversations/{conversation_id}",
    summary="Delete a conversation owned by the current user",
)
def delete_conversation(
    match_id: str,
    conversation_id: uuid.UUID,
    current_user: User = Depends(require_fan),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    return delete_user_conversation(
        db,
        match_id=match_id,
        conversation_id=conversation_id,
        user_id=current_user.id,
    )
