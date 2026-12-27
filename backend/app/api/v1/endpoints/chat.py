import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import require_admin, require_fan
from app.database.session import get_db
from app.models.chat import ReportStatus
from app.models.user import User
from app.schemas.chat import (
    AdminModerationOverviewResponse,
    AdminMuteUserRequest,
    AdminReportItem,
    AdminReportReviewRequest,
    ChatHistoryResponse,
    ChatMessageResponse,
    ChatReactionRequest,
    ChatReportCreateRequest,
    ChatReportResponse,
    ChatSendMessageRequest,
    ChatSendMessageResponse,
)
from app.services.chat_service import (
    admin_approve_message,
    admin_delete_message,
    admin_mute_user,
    admin_review_report,
    admin_unmute_user,
    get_admin_moderation_overview,
    get_chat_history,
    report_message,
    send_chat_message,
    toggle_reaction,
)
from app.websockets.chat_manager import chat_ws_manager

router = APIRouter(tags=["chat"])


@router.get(
    "/matches/{match_id}/chat/messages",
    response_model=ChatHistoryResponse,
    summary="Fetch paginated chat history for a match",
)
def list_chat_messages(
    match_id: str,
    before_seq: int | None = Query(default=None, ge=1),
    after_seq: int | None = Query(default=None, ge=0),
    limit: int = Query(default=40, ge=1, le=100),
    _: User = Depends(require_fan),
    db: Session = Depends(get_db),
) -> ChatHistoryResponse:
    return get_chat_history(
        db,
        match_id,
        before_seq=before_seq,
        after_seq=after_seq,
        limit=limit,
    )


@router.post(
    "/matches/{match_id}/chat/messages",
    response_model=ChatSendMessageResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Send a moderated chat message via REST",
)
async def post_chat_message(
    match_id: str,
    payload: ChatSendMessageRequest,
    current_user: User = Depends(require_fan),
    db: Session = Depends(get_db),
) -> ChatSendMessageResponse:
    result = await send_chat_message(
        db,
        match_id=match_id,
        user=current_user,
        content=payload.content,
        reply_to_id=payload.reply_to_id,
        client_msg_id=payload.client_msg_id,
    )
    if result.status != "blocked" and result.message is not None:
        chat_ws_manager.broadcast_room(
            match_id,
            {
                "type": "NEW_MESSAGE",
                "match_id": match_id,
                "message": result.message.model_dump(mode="json"),
            },
        )
    return result


@router.post(
    "/chat/messages/{message_id}/reactions",
    summary="Toggle an emoji reaction on a chat message",
)
def react_to_message(
    message_id: uuid.UUID,
    payload: ChatReactionRequest,
    current_user: User = Depends(require_fan),
    db: Session = Depends(get_db),
) -> dict:
    match_id, reactions = toggle_reaction(
        db,
        message_id=message_id,
        user_id=current_user.id,
        emoji=payload.emoji,
    )
    rx_payload = [r.model_dump(mode="json") for r in reactions]
    if match_id:
        chat_ws_manager.broadcast_room(
            match_id,
            {
                "type": "MESSAGE_REACTION",
                "match_id": match_id,
                "message_id": str(message_id),
                "reactions": rx_payload,
            },
        )
    return {"message_id": str(message_id), "reactions": rx_payload}


@router.post(
    "/chat/messages/{message_id}/report",
    response_model=ChatReportResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Report an inappropriate chat message",
)
def create_message_report(
    message_id: uuid.UUID,
    payload: ChatReportCreateRequest,
    current_user: User = Depends(require_fan),
    db: Session = Depends(get_db),
) -> ChatReportResponse:
    report = report_message(
        db,
        message_id=message_id,
        reporter_id=current_user.id,
        category=payload.category,
        details=payload.details,
    )
    return ChatReportResponse.model_validate(report, from_attributes=True)


# --- Admin Moderation Dashboard APIs ---

admin_mod_router = APIRouter(
    prefix="/admin/moderation",
    tags=["admin-moderation"],
    dependencies=[Depends(require_admin)],
)


@admin_mod_router.get(
    "/overview",
    response_model=AdminModerationOverviewResponse,
    summary="Moderation dashboard metrics, reports, flagged messages, and audit logs",
)
def moderation_overview(
    category: str | None = Query(default=None),
    status_filter: ReportStatus | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> AdminModerationOverviewResponse:
    return get_admin_moderation_overview(
        db,
        category=category,
        status_filter=status_filter,
        search=search,
    )


@admin_mod_router.post(
    "/reports/{report_id}/review",
    response_model=AdminReportItem,
    summary="Review a reported message (approve, delete, dismiss, or mute author)",
)
def review_report(
    report_id: uuid.UUID,
    payload: AdminReportReviewRequest,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminReportItem:
    return admin_review_report(db, report_id=report_id, payload=payload, actor=actor)


@admin_mod_router.delete(
    "/messages/{message_id}",
    summary="Delete a chat message as admin",
)
def delete_message(
    message_id: uuid.UUID,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    return admin_delete_message(db, message_id=message_id, actor=actor)


@admin_mod_router.post(
    "/messages/{message_id}/approve",
    response_model=ChatMessageResponse,
    summary="Manually approve a flagged chat message",
)
def approve_message(
    message_id: uuid.UUID,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ChatMessageResponse:
    return admin_approve_message(db, message_id=message_id, actor=actor)


@admin_mod_router.post(
    "/users/{user_id}/mute",
    summary="Mute or suspend a user's chat access",
)
def mute_user(
    user_id: uuid.UUID,
    payload: AdminMuteUserRequest,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    r = admin_mute_user(db, target_user_id=user_id, payload=payload, actor=actor)
    return {
        "status": "ok",
        "restriction_id": str(r.id),
        "user_id": str(r.user_id),
        "restriction_type": r.restriction_type.value,
        "expires_at": r.expires_at.isoformat() if r.expires_at else None,
    }


@admin_mod_router.post(
    "/users/{user_id}/unmute",
    summary="Clear active chat restrictions for a user",
)
def unmute_user(
    user_id: uuid.UUID,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    return admin_unmute_user(db, target_user_id=user_id, actor=actor)
