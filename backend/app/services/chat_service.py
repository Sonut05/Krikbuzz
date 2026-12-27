import uuid
from collections import defaultdict
from datetime import UTC, datetime, timedelta

from fastapi import status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.core.rate_limit import SlidingWindowRateLimiter
from app.models.chat import (
    ChatMessage,
    ChatMessageReaction,
    ChatModerationLog,
    ChatReport,
    ChatRoom,
    ChatUserRestriction,
    ModerationAction,
    ModerationSource,
    ModerationStatus,
    ReportCategory,
    ReportStatus,
    RestrictionType,
)
from app.models.match import Match
from app.models.user import User
from app.schemas.chat import (
    AdminModerationLogItem,
    AdminModerationOverviewResponse,
    AdminModerationSummary,
    AdminMuteUserRequest,
    AdminReportItem,
    AdminReportReviewRequest,
    AdminRestrictionItem,
    ChatAuthorResponse,
    ChatHistoryResponse,
    ChatMessageResponse,
    ChatReactionSummary,
    ChatReplyPreview,
    ChatSendMessageResponse,
    ModerationResult,
)
from app.services.moderation import moderate_message

chat_rate_limiter = SlidingWindowRateLimiter()


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt


def get_or_create_room(db: Session, match_id: str) -> ChatRoom:
    match = db.get(Match, match_id)
    if match is None:
        raise AppError(
            message=f"Match '{match_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="match_not_found",
        )
    room = db.scalar(select(ChatRoom).where(ChatRoom.match_id == match_id))
    if room is not None:
        return room
    room = ChatRoom(match_id=match_id, is_active=True)
    db.add(room)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        room = db.scalar(select(ChatRoom).where(ChatRoom.match_id == match_id))
        if room is None:
            raise
    db.refresh(room)
    return room


def get_active_chat_restriction(db: Session, user_id: uuid.UUID) -> ChatUserRestriction | None:
    """Return active MUTE or SUSPENDED restriction for user (expiring stale ones cleanly)."""
    now = _utc_now()
    rows = list(
        db.scalars(
            select(ChatUserRestriction)
            .where(
                ChatUserRestriction.user_id == user_id,
                ChatUserRestriction.is_active.is_(True),
                ChatUserRestriction.restriction_type.in_(
                    [RestrictionType.MUTE, RestrictionType.SUSPENDED]
                ),
            )
            .order_by(ChatUserRestriction.created_at.desc())
        ).all()
    )
    dirty = False
    active: ChatUserRestriction | None = None
    for row in rows:
        exp = _as_utc(row.expires_at)
        if exp is not None and exp <= now:
            row.is_active = False
            dirty = True
            continue
        if active is None:
            active = row
    if dirty:
        db.commit()
    return active


def _recent_user_contents(db: Session, room_id: uuid.UUID, user_id: uuid.UUID) -> list[str]:
    stmt = (
        select(ChatMessage.content)
        .where(ChatMessage.room_id == room_id, ChatMessage.user_id == user_id)
        .order_by(ChatMessage.seq.desc())
        .limit(5)
    )
    return list(db.scalars(stmt).all())


def _serialize_messages(
    db: Session,
    messages: list[ChatMessage],
    match_id_by_room: dict[uuid.UUID, str] | None = None,
) -> list[ChatMessageResponse]:
    if not messages:
        return []

    user_ids = {m.user_id for m in messages}
    reply_ids = {m.reply_to_id for m in messages if m.reply_to_id is not None}
    msg_ids = [m.id for m in messages]

    reply_rows: dict[uuid.UUID, ChatMessage] = {}
    if reply_ids:
        for rm in db.scalars(select(ChatMessage).where(ChatMessage.id.in_(reply_ids))).all():
            reply_rows[rm.id] = rm
            user_ids.add(rm.user_id)

    users_map = {
        u.id: u for u in db.scalars(select(User).where(User.id.in_(user_ids))).all()
    }

    reactions_by_msg: dict[uuid.UUID, dict[str, list[str]]] = defaultdict(lambda: defaultdict(list))
    for rx in db.scalars(
        select(ChatMessageReaction).where(ChatMessageReaction.message_id.in_(msg_ids))
    ).all():
        reactions_by_msg[rx.message_id][rx.emoji].append(str(rx.user_id))

    rooms_map = match_id_by_room or {}
    missing_rooms = {m.room_id for m in messages if m.room_id not in rooms_map}
    if missing_rooms:
        for room in db.scalars(select(ChatRoom).where(ChatRoom.id.in_(missing_rooms))).all():
            rooms_map[room.id] = room.match_id

    output: list[ChatMessageResponse] = []
    for m in messages:
        author = users_map.get(m.user_id)
        reply_preview: ChatReplyPreview | None = None
        if m.reply_to_id and m.reply_to_id in reply_rows:
            rm = reply_rows[m.reply_to_id]
            ru = users_map.get(rm.user_id)
            reply_preview = ChatReplyPreview(
                id=rm.id,
                user_name=ru.name if ru else "Fan",
                content="[Message deleted]" if rm.is_deleted else rm.content[:120],
            )

        rx_list = [
            ChatReactionSummary(emoji=emoji, count=len(uids), user_ids=uids)
            for emoji, uids in reactions_by_msg.get(m.id, {}).items()
        ]
        output.append(
            ChatMessageResponse(
                id=m.id,
                room_id=m.room_id,
                match_id=rooms_map.get(m.room_id, ""),
                seq=m.seq,
                user=ChatAuthorResponse(
                    id=m.user_id,
                    name=author.name if author else "Fan",
                    role=author.role if author else "fan",  # type: ignore[arg-type]
                ),
                content="[Message removed by moderator]" if m.is_deleted else m.content,
                reply_to_id=m.reply_to_id,
                reply_to=reply_preview,
                client_msg_id=m.client_msg_id,
                moderation_status=m.moderation_status,
                is_deleted=m.is_deleted,
                reactions=rx_list,
                created_at=m.created_at,
            )
        )
    return output


def get_chat_history(
    db: Session,
    match_id: str,
    *,
    before_seq: int | None = None,
    after_seq: int | None = None,
    limit: int = 40,
) -> ChatHistoryResponse:
    room = get_or_create_room(db, match_id)
    stmt = select(ChatMessage).where(
        ChatMessage.room_id == room.id,
        ChatMessage.moderation_status != ModerationStatus.BLOCKED,
        ChatMessage.is_deleted.is_(False),
    )

    if after_seq is not None:
        stmt = stmt.where(ChatMessage.seq > after_seq).order_by(ChatMessage.seq.asc()).limit(limit + 1)
        rows = list(db.scalars(stmt).all())
        has_more = len(rows) > limit
        rows = rows[:limit]
    else:
        if before_seq is not None:
            stmt = stmt.where(ChatMessage.seq < before_seq)
        stmt = stmt.order_by(ChatMessage.seq.desc()).limit(limit + 1)
        rows = list(db.scalars(stmt).all())
        has_more = len(rows) > limit
        rows = list(reversed(rows[:limit]))

    serialized = _serialize_messages(db, rows, {room.id: match_id})
    return ChatHistoryResponse(
        match_id=match_id,
        room_id=room.id,
        messages=serialized,
        has_more=has_more,
        oldest_seq=serialized[0].seq if serialized else None,
        newest_seq=serialized[-1].seq if serialized else None,
    )


def _record_violation(
    db: Session,
    *,
    user_id: uuid.UUID,
    decision: ModerationResult,
) -> tuple[str | None, datetime | None]:
    """Escalate violations safely: 1st -> warning, repeated -> temporary mute. Never auto-ban."""
    now = _utc_now()
    recent_window = now - timedelta(hours=24)
    prior_warnings = int(
        db.scalar(
            select(func.count(ChatUserRestriction.id)).where(
                ChatUserRestriction.user_id == user_id,
                ChatUserRestriction.restriction_type == RestrictionType.WARNING,
                ChatUserRestriction.created_at >= recent_window,
            )
        )
        or 0
    )

    if prior_warnings + 1 >= settings.chat_warnings_before_mute:
        expires = now + timedelta(minutes=settings.chat_mute_duration_minutes)
        db.add(
            ChatUserRestriction(
                user_id=user_id,
                restriction_type=RestrictionType.MUTE,
                reason=f"Repeated chat violations: {decision.reason}",
                expires_at=expires,
                is_active=True,
            )
        )
        return (
            f"You have been temporarily muted for {settings.chat_mute_duration_minutes} minutes due to repeated violations.",
            expires,
        )

    db.add(
        ChatUserRestriction(
            user_id=user_id,
            restriction_type=RestrictionType.WARNING,
            reason=decision.reason,
            expires_at=now + timedelta(hours=24),
            is_active=True,
        )
    )
    return (
        f"Warning: {decision.reason} Further violations will trigger a temporary mute.",
        None,
    )


async def send_chat_message(
    db: Session,
    *,
    match_id: str,
    user: User,
    content: str,
    reply_to_id: uuid.UUID | None = None,
    client_msg_id: str | None = None,
) -> ChatSendMessageResponse:
    # Enforce max message length.
    if len(content) > settings.chat_max_message_length:
        raise AppError(
            message=f"Message must not exceed {settings.chat_max_message_length} characters.",
            status_code=status.HTTP_400_BAD_REQUEST,
            code="message_too_long",
        )

    # Enforce per-user chat rate limit.
    chat_rate_limiter.check(
        f"chat:{user.id}:{match_id}",
        max_attempts=settings.chat_rate_limit_messages,
        window_seconds=settings.chat_rate_limit_window_seconds,
    )

    room = get_or_create_room(db, match_id)

    # Idempotency check for client_msg_id (prevents duplicates on reconnect/retry).
    if client_msg_id:
        existing = db.scalar(
            select(ChatMessage).where(
                ChatMessage.room_id == room.id,
                ChatMessage.user_id == user.id,
                ChatMessage.client_msg_id == client_msg_id,
            )
        )
        if existing is not None:
            serialized = _serialize_messages(db, [existing], {room.id: match_id})[0]
            return ChatSendMessageResponse(
                status=existing.moderation_status.value.lower(),  # type: ignore[arg-type]
                message=serialized if existing.moderation_status != ModerationStatus.BLOCKED else None,
                moderation=ModerationResult(
                    moderation_status=existing.moderation_status,
                    category="clean",
                    toxicity_score=0.0,
                    confidence_score=1.0,
                    reason="Duplicate retry returned existing message.",
                    recommended_action=ModerationAction.ALLOW,
                    source=ModerationSource.RULE,
                ),
            )

    # Check active mute or suspension.
    restriction = get_active_chat_restriction(db, user.id)
    if restriction is not None:
        exp = _as_utc(restriction.expires_at)
        label = (
            "Your chat access is suspended."
            if restriction.restriction_type == RestrictionType.SUSPENDED
            else f"You are muted until {exp.isoformat() if exp else 'further notice'}."
        )
        raise AppError(
            message=f"{label} Reason: {restriction.reason}",
            status_code=status.HTTP_403_FORBIDDEN,
            code="chat_restricted",
        )

    # Validate reply target belongs to same room if provided.
    if reply_to_id is not None:
        target = db.get(ChatMessage, reply_to_id)
        if target is None or target.room_id != room.id or target.is_deleted:
            reply_to_id = None

    recent = _recent_user_contents(db, room.id, user.id)
    decision = await moderate_message(content, recent)

    max_seq = int(
        db.scalar(select(func.max(ChatMessage.seq)).where(ChatMessage.room_id == room.id)) or 0
    )
    msg = ChatMessage(
        room_id=room.id,
        user_id=user.id,
        reply_to_id=reply_to_id,
        client_msg_id=client_msg_id,
        seq=max_seq + 1,
        content=content,
        moderation_status=decision.moderation_status,
        is_deleted=(decision.moderation_status == ModerationStatus.BLOCKED),
    )
    db.add(msg)
    db.flush()

    db.add(
        ChatModerationLog(
            message_id=msg.id,
            user_id=user.id,
            actor_id=None,
            source=decision.source.value,
            moderation_status=decision.moderation_status.value,
            category=decision.category,
            toxicity_score=decision.toxicity_score,
            confidence_score=decision.confidence_score,
            reason=decision.reason,
            recommended_action=decision.recommended_action.value,
        )
    )

    warning_msg: str | None = None
    muted_until: datetime | None = None
    if decision.moderation_status == ModerationStatus.BLOCKED:
        warning_msg, muted_until = _record_violation(db, user_id=user.id, decision=decision)

    db.commit()
    db.refresh(msg)

    if decision.moderation_status == ModerationStatus.BLOCKED:
        return ChatSendMessageResponse(
            status="blocked",
            message=None,
            moderation=decision,
            warning=warning_msg,
            muted_until=muted_until,
        )

    serialized = _serialize_messages(db, [msg], {room.id: match_id})[0]
    return ChatSendMessageResponse(
        status="flagged" if decision.moderation_status == ModerationStatus.FLAGGED else "approved",
        message=serialized,
        moderation=decision,
    )


def toggle_reaction(
    db: Session,
    *,
    message_id: uuid.UUID,
    user_id: uuid.UUID,
    emoji: str,
) -> tuple[str, list[ChatReactionSummary]]:
    msg = db.get(ChatMessage, message_id)
    if msg is None or msg.is_deleted or msg.moderation_status == ModerationStatus.BLOCKED:
        raise AppError(
            message="Message not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="message_not_found",
        )
    room = db.get(ChatRoom, msg.room_id)
    match_id = room.match_id if room else ""

    existing = db.scalar(
        select(ChatMessageReaction).where(
            ChatMessageReaction.message_id == message_id,
            ChatMessageReaction.user_id == user_id,
            ChatMessageReaction.emoji == emoji,
        )
    )
    if existing is not None:
        db.delete(existing)
    else:
        db.add(ChatMessageReaction(message_id=message_id, user_id=user_id, emoji=emoji))
    db.commit()

    grouped: dict[str, list[str]] = defaultdict(list)
    for rx in db.scalars(
        select(ChatMessageReaction).where(ChatMessageReaction.message_id == message_id)
    ).all():
        grouped[rx.emoji].append(str(rx.user_id))

    return match_id, [
        ChatReactionSummary(emoji=em, count=len(uids), user_ids=uids)
        for em, uids in grouped.items()
    ]


def report_message(
    db: Session,
    *,
    message_id: uuid.UUID,
    reporter_id: uuid.UUID,
    category: ReportCategory,
    details: str | None = None,
) -> ChatReport:
    msg = db.get(ChatMessage, message_id)
    if msg is None:
        raise AppError(
            message="Message not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="message_not_found",
        )
    existing = db.scalar(
        select(ChatReport.id).where(
            ChatReport.message_id == message_id,
            ChatReport.reporter_id == reporter_id,
        )
    )
    if existing is not None:
        raise AppError(
            message="You have already reported this message.",
            status_code=status.HTTP_409_CONFLICT,
            code="duplicate_report",
        )

    report = ChatReport(
        message_id=message_id,
        reporter_id=reporter_id,
        category=category.value,
        details=details.strip() if details else None,
        status=ReportStatus.PENDING,
    )
    db.add(report)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            message="You have already reported this message.",
            status_code=status.HTTP_409_CONFLICT,
            code="duplicate_report",
        ) from exc
    db.refresh(report)
    return report


def get_admin_moderation_overview(
    db: Session,
    *,
    category: str | None = None,
    status_filter: ReportStatus | None = None,
    search: str | None = None,
) -> AdminModerationOverviewResponse:
    now = _utc_now()
    total_messages = int(db.scalar(select(func.count(ChatMessage.id))) or 0)
    total_reports = int(db.scalar(select(func.count(ChatReport.id))) or 0)
    pending_reports = int(
        db.scalar(
            select(func.count(ChatReport.id)).where(ChatReport.status == ReportStatus.PENDING)
        )
        or 0
    )
    blocked_messages = int(
        db.scalar(
            select(func.count(ChatMessage.id)).where(
                ChatMessage.moderation_status == ModerationStatus.BLOCKED
            )
        )
        or 0
    )
    flagged_messages_count = int(
        db.scalar(
            select(func.count(ChatMessage.id)).where(
                ChatMessage.moderation_status == ModerationStatus.FLAGGED,
                ChatMessage.is_deleted.is_(False),
            )
        )
        or 0
    )

    active_restrictions_rows = list(
        db.scalars(
            select(ChatUserRestriction)
            .where(
                ChatUserRestriction.is_active.is_(True),
                ChatUserRestriction.restriction_type.in_(
                    [RestrictionType.MUTE, RestrictionType.SUSPENDED]
                ),
            )
            .order_by(ChatUserRestriction.created_at.desc())
        ).all()
    )
    valid_restrictions: list[ChatUserRestriction] = []
    for r in active_restrictions_rows:
        exp = _as_utc(r.expires_at)
        if exp is None or exp > now:
            valid_restrictions.append(r)

    report_stmt = (
        select(ChatReport, ChatMessage, ChatRoom.match_id)
        .join(ChatMessage, ChatReport.message_id == ChatMessage.id)
        .join(ChatRoom, ChatMessage.room_id == ChatRoom.id)
        .order_by(ChatReport.created_at.desc())
    )
    if status_filter is not None:
        report_stmt = report_stmt.where(ChatReport.status == status_filter)
    if category:
        report_stmt = report_stmt.where(ChatReport.category == category)

    raw_reports = db.execute(report_stmt).all()
    user_ids: set[uuid.UUID] = set()
    for rep, msg, _ in raw_reports:
        user_ids.add(rep.reporter_id)
        user_ids.add(msg.user_id)
    for r in valid_restrictions:
        user_ids.add(r.user_id)

    flagged_rows = list(
        db.scalars(
            select(ChatMessage)
            .where(
                ChatMessage.moderation_status == ModerationStatus.FLAGGED,
                ChatMessage.is_deleted.is_(False),
            )
            .order_by(ChatMessage.created_at.desc())
            .limit(30)
        ).all()
    )
    log_rows = list(
        db.scalars(
            select(ChatModerationLog).order_by(ChatModerationLog.created_at.desc()).limit(30)
        ).all()
    )
    for lr in log_rows:
        user_ids.add(lr.user_id)
        if lr.actor_id:
            user_ids.add(lr.actor_id)

    users_map = (
        {u.id: u for u in db.scalars(select(User).where(User.id.in_(user_ids))).all()}
        if user_ids
        else {}
    )

    q = search.strip().lower() if search and search.strip() else None
    report_items: list[AdminReportItem] = []
    for rep, msg, match_id in raw_reports:
        author = users_map.get(msg.user_id)
        reporter = users_map.get(rep.reporter_id)
        aname = author.name if author else "Fan"
        rname = reporter.name if reporter else "Fan"
        if q and q not in aname.lower() and q not in rname.lower() and q not in msg.content.lower():
            continue
        report_items.append(
            AdminReportItem(
                id=rep.id,
                message_id=msg.id,
                match_id=match_id,
                message_content=msg.content,
                message_deleted=msg.is_deleted,
                message_moderation_status=msg.moderation_status,
                author_id=msg.user_id,
                author_name=aname,
                reporter_id=rep.reporter_id,
                reporter_name=rname,
                category=rep.category,
                details=rep.details,
                status=rep.status,
                reviewed_by_id=rep.reviewed_by_id,
                resolution_note=rep.resolution_note,
                created_at=rep.created_at,
                updated_at=rep.updated_at,
            )
        )

    flagged_serialized = _serialize_messages(db, flagged_rows)

    restriction_items = [
        AdminRestrictionItem(
            id=r.id,
            user_id=r.user_id,
            user_name=users_map[r.user_id].name if r.user_id in users_map else "Fan",
            restriction_type=r.restriction_type,
            reason=r.reason,
            expires_at=r.expires_at,
            is_active=r.is_active,
            created_at=r.created_at,
        )
        for r in valid_restrictions
    ]

    log_items = [
        AdminModerationLogItem(
            id=lr.id,
            message_id=lr.message_id,
            user_id=lr.user_id,
            user_name=users_map[lr.user_id].name if lr.user_id in users_map else "Fan",
            actor_id=lr.actor_id,
            actor_name=users_map[lr.actor_id].name if lr.actor_id and lr.actor_id in users_map else None,
            source=lr.source,
            moderation_status=lr.moderation_status,
            category=lr.category,
            toxicity_score=lr.toxicity_score,
            confidence_score=lr.confidence_score,
            reason=lr.reason,
            recommended_action=lr.recommended_action,
            created_at=lr.created_at,
        )
        for lr in log_rows
    ]

    return AdminModerationOverviewResponse(
        summary=AdminModerationSummary(
            total_messages=total_messages,
            total_reports=total_reports,
            pending_reports=pending_reports,
            blocked_messages=blocked_messages,
            flagged_messages=flagged_messages_count,
            active_muted_users=len({r.user_id for r in valid_restrictions}),
            recent_actions_count=len(log_items),
        ),
        reports=report_items,
        flagged_messages=flagged_serialized,
        active_restrictions=restriction_items,
        recent_logs=log_items,
    )


def admin_review_report(
    db: Session,
    *,
    report_id: uuid.UUID,
    payload: AdminReportReviewRequest,
    actor: User,
) -> AdminReportItem:
    report = db.get(ChatReport, report_id)
    if report is None:
        raise AppError(
            message="Report not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="report_not_found",
        )
    msg = db.get(ChatMessage, report.message_id)
    if msg is None:
        raise AppError(
            message="Reported message not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="message_not_found",
        )

    now = _utc_now()
    note = payload.resolution_note or f"Reviewed with action {payload.action}."

    if payload.action == "DELETE_MESSAGE":
        msg.is_deleted = True
        msg.deleted_by_id = actor.id
        msg.moderation_status = ModerationStatus.BLOCKED
        report.status = ReportStatus.ACTIONED
        rec_action = ModerationAction.DELETE.value
        mod_status = ModerationStatus.BLOCKED.value
    elif payload.action == "MUTE_USER":
        duration = payload.mute_duration_minutes or settings.chat_mute_duration_minutes
        msg.is_deleted = True
        msg.deleted_by_id = actor.id
        msg.moderation_status = ModerationStatus.BLOCKED
        report.status = ReportStatus.ACTIONED
        db.add(
            ChatUserRestriction(
                user_id=msg.user_id,
                restriction_type=RestrictionType.MUTE,
                reason=note,
                issued_by_id=actor.id,
                expires_at=now + timedelta(minutes=duration),
                is_active=True,
            )
        )
        rec_action = ModerationAction.TEMPORARY_MUTE.value
        mod_status = ModerationStatus.BLOCKED.value
    elif payload.action == "APPROVE_MESSAGE":
        msg.is_deleted = False
        msg.moderation_status = ModerationStatus.APPROVED
        report.status = ReportStatus.APPROVED
        rec_action = ModerationAction.ALLOW.value
        mod_status = ModerationStatus.APPROVED.value
    else:
        report.status = ReportStatus.DISMISSED
        rec_action = ModerationAction.ALLOW.value
        mod_status = msg.moderation_status.value

    report.reviewed_by_id = actor.id
    report.resolution_note = note
    report.updated_at = now

    db.add(
        ChatModerationLog(
            message_id=msg.id,
            user_id=msg.user_id,
            actor_id=actor.id,
            source=ModerationSource.ADMIN.value,
            moderation_status=mod_status,
            category=report.category,
            toxicity_score=0.0,
            confidence_score=1.0,
            reason=note,
            recommended_action=rec_action,
        )
    )
    db.commit()

    overview = get_admin_moderation_overview(db)
    for item in overview.reports:
        if item.id == report.id:
            return item
    raise AppError(message="Report updated.", status_code=200, code="ok")


def admin_delete_message(db: Session, *, message_id: uuid.UUID, actor: User) -> dict[str, str]:
    msg = db.get(ChatMessage, message_id)
    if msg is None:
        raise AppError(
            message="Message not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="message_not_found",
        )
    msg.is_deleted = True
    msg.deleted_by_id = actor.id
    msg.moderation_status = ModerationStatus.BLOCKED
    db.add(
        ChatModerationLog(
            message_id=msg.id,
            user_id=msg.user_id,
            actor_id=actor.id,
            source=ModerationSource.ADMIN.value,
            moderation_status=ModerationStatus.BLOCKED.value,
            category="Admin Delete",
            toxicity_score=0.0,
            confidence_score=1.0,
            reason="Deleted manually by administrator.",
            recommended_action=ModerationAction.DELETE.value,
        )
    )
    db.commit()
    return {"status": "ok", "message_id": str(message_id)}


def admin_approve_message(db: Session, *, message_id: uuid.UUID, actor: User) -> ChatMessageResponse:
    msg = db.get(ChatMessage, message_id)
    if msg is None:
        raise AppError(
            message="Message not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="message_not_found",
        )
    msg.is_deleted = False
    msg.moderation_status = ModerationStatus.APPROVED
    db.add(
        ChatModerationLog(
            message_id=msg.id,
            user_id=msg.user_id,
            actor_id=actor.id,
            source=ModerationSource.ADMIN.value,
            moderation_status=ModerationStatus.APPROVED.value,
            category="Admin Approve",
            toxicity_score=0.0,
            confidence_score=1.0,
            reason="Manually approved by administrator.",
            recommended_action=ModerationAction.ALLOW.value,
        )
    )
    db.commit()
    db.refresh(msg)
    return _serialize_messages(db, [msg])[0]


def admin_mute_user(
    db: Session,
    *,
    target_user_id: uuid.UUID,
    payload: AdminMuteUserRequest,
    actor: User,
) -> ChatUserRestriction:
    if target_user_id == actor.id:
        raise AppError(
            message="Administrators cannot mute themselves.",
            status_code=status.HTTP_400_BAD_REQUEST,
            code="cannot_mute_self",
        )
    target = db.get(User, target_user_id)
    if target is None:
        raise AppError(
            message="User not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="user_not_found",
        )
    expires_at = (
        None
        if payload.restriction_type == RestrictionType.SUSPENDED
        else _utc_now() + timedelta(minutes=payload.duration_minutes)
    )
    restriction = ChatUserRestriction(
        user_id=target_user_id,
        restriction_type=payload.restriction_type,
        reason=payload.reason,
        issued_by_id=actor.id,
        expires_at=expires_at,
        is_active=True,
    )
    db.add(restriction)
    db.add(
        ChatModerationLog(
            message_id=None,
            user_id=target_user_id,
            actor_id=actor.id,
            source=ModerationSource.ADMIN.value,
            moderation_status=ModerationStatus.BLOCKED.value,
            category=payload.restriction_type.value,
            toxicity_score=0.0,
            confidence_score=1.0,
            reason=payload.reason,
            recommended_action=ModerationAction.TEMPORARY_MUTE.value,
        )
    )
    db.commit()
    db.refresh(restriction)
    return restriction


def admin_unmute_user(db: Session, *, target_user_id: uuid.UUID, actor: User) -> dict[str, str]:
    rows = list(
        db.scalars(
            select(ChatUserRestriction).where(
                ChatUserRestriction.user_id == target_user_id,
                ChatUserRestriction.is_active.is_(True),
            )
        ).all()
    )
    for r in rows:
        r.is_active = False
    db.add(
        ChatModerationLog(
            message_id=None,
            user_id=target_user_id,
            actor_id=actor.id,
            source=ModerationSource.ADMIN.value,
            moderation_status=ModerationStatus.APPROVED.value,
            category="Unmute",
            toxicity_score=0.0,
            confidence_score=1.0,
            reason="Chat restrictions lifted by administrator.",
            recommended_action=ModerationAction.ALLOW.value,
        )
    )
    db.commit()
    return {"status": "ok", "user_id": str(target_user_id), "cleared": str(len(rows))}
