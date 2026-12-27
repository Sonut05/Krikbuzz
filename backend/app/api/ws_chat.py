import asyncio
import json
import uuid
from typing import Any

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.core.errors import AppError
from app.core.logging import get_logger
from app.core.security import decode_access_token
from app.database.session import SessionLocal
from app.models.chat import ReportCategory
from app.models.match import Match
from app.repositories.user_repository import UserRepository
from app.services.chat_service import (
    get_or_create_room,
    report_message,
    send_chat_message,
    toggle_reaction,
)
from app.websockets.chat_manager import chat_ws_manager

logger = get_logger(__name__)
router = APIRouter()

_chat_session_factory = SessionLocal


def set_chat_ws_session_factory(factory) -> None:
    global _chat_session_factory
    _chat_session_factory = factory


def _authenticate_ws_token(token: str) -> dict[str, Any]:
    claims = decode_access_token(token)
    with _chat_session_factory() as db:
        repo = UserRepository(db)
        if repo.is_token_revoked(str(claims["jti"])):
            raise AppError("Token revoked", status_code=401, code="token_revoked")
        user_id = uuid.UUID(str(claims["sub"]))
        user = repo.get_by_id(user_id)
        if user is None or not user.is_active:
            raise AppError("Account inactive", status_code=401, code="inactive_user")
        return {"id": user.id, "name": user.name, "role": user.role.value}


@router.websocket("/ws/chat")
async def chat_websocket(
    websocket: WebSocket,
    matchId: str | None = Query(default=None),
    token: str | None = Query(default=None),
) -> None:
    """Authenticated match fan-chat WebSocket endpoint."""
    await websocket.accept()

    if not token:
        await websocket.send_json(
            {"type": "error", "code": "missing_token", "message": "Authentication required for fan chat."}
        )
        await websocket.close(code=4401, reason="Authentication required")
        return

    try:
        user_info = await asyncio.to_thread(_authenticate_ws_token, token)
    except AppError as exc:
        await websocket.send_json(
            {"type": "error", "code": exc.code, "message": exc.message}
        )
        await websocket.close(code=4401, reason="Invalid token")
        return

    if not matchId:
        await websocket.send_json(
            {"type": "error", "code": "invalid_match_id", "message": "matchId is required."}
        )
        await websocket.close(code=4400, reason="Invalid matchId")
        return

    def _check_and_room() -> bool:
        with _chat_session_factory() as db:
            if db.get(Match, matchId) is None:
                return False
            get_or_create_room(db, matchId)
            return True

    if not await asyncio.to_thread(_check_and_room):
        await websocket.send_json(
            {"type": "error", "code": "match_not_found", "message": f"Match '{matchId}' not found."}
        )
        await websocket.close(code=4404, reason="Match not found")
        return

    client = chat_ws_manager.register(
        match_id=matchId,
        user_id=user_info["id"],
        user_name=user_info["name"],
        user_role=user_info["role"],
        websocket=websocket,
    )

    chat_ws_manager.broadcast_room(
        matchId,
        {
            "type": "USER_JOINED",
            "match_id": matchId,
            "user": {
                "id": str(user_info["id"]),
                "name": user_info["name"],
                "role": user_info["role"],
            },
        },
        exclude=client,
    )
    chat_ws_manager.broadcast_presence(matchId)

    try:
        while not client.closed:
            raw = await websocket.receive_text()
            if not raw:
                continue
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                chat_ws_manager.send_to_client(
                    client,
                    {"type": "error", "code": "invalid_json", "message": "Malformed JSON payload."},
                )
                continue

            if not isinstance(msg, dict):
                continue
            event_type = str(msg.get("type", "")).upper()

            if event_type == "PING":
                chat_ws_manager.send_to_client(client, {"type": "PONG"})
            elif event_type == "JOIN_ROOM":
                chat_ws_manager.broadcast_presence(matchId)
            elif event_type == "LEAVE_ROOM":
                break
            elif event_type == "TYPING_START":
                chat_ws_manager.set_typing(matchId, user_info["id"], user_info["name"], True)
            elif event_type == "TYPING_STOP":
                chat_ws_manager.set_typing(matchId, user_info["id"], user_info["name"], False)
            elif event_type == "SEND_MESSAGE":
                content = str(msg.get("content", "")).strip()
                reply_to_raw = msg.get("reply_to_id")
                client_msg_id = str(msg["client_msg_id"])[:64] if msg.get("client_msg_id") else None
                reply_to_id: uuid.UUID | None = None
                if reply_to_raw:
                    try:
                        reply_to_id = uuid.UUID(str(reply_to_raw))
                    except ValueError:
                        reply_to_id = None

                if not content:
                    chat_ws_manager.send_to_client(
                        client,
                        {"type": "error", "code": "empty_message", "message": "Message cannot be empty."},
                    )
                    continue

                chat_ws_manager.set_typing(matchId, user_info["id"], user_info["name"], False)

                with _chat_session_factory() as db:
                    user_obj = UserRepository(db).get_by_id(user_info["id"])
                    if user_obj is None or not user_obj.is_active:
                        break
                    try:
                        result = await send_chat_message(
                            db,
                            match_id=matchId,
                            user=user_obj,
                            content=content,
                            reply_to_id=reply_to_id,
                            client_msg_id=client_msg_id,
                        )
                    except AppError as exc:
                        chat_ws_manager.send_to_client(
                            client,
                            {
                                "type": "USER_MUTED" if exc.code == "chat_restricted" else "error",
                                "code": exc.code,
                                "message": exc.message,
                            },
                        )
                        continue

                if result.status == "blocked":
                    chat_ws_manager.send_to_client(
                        client,
                        {
                            "type": "MESSAGE_BLOCKED",
                            "match_id": matchId,
                            "client_msg_id": client_msg_id,
                            "moderation": result.moderation.model_dump(mode="json"),
                            "warning": result.warning,
                            "muted_until": result.muted_until.isoformat() if result.muted_until else None,
                        },
                    )
                    if result.muted_until is not None:
                        chat_ws_manager.send_to_client(
                            client,
                            {
                                "type": "USER_MUTED",
                                "match_id": matchId,
                                "message": result.warning or "You have been temporarily muted.",
                                "muted_until": result.muted_until.isoformat(),
                            },
                        )
                    elif result.warning:
                        chat_ws_manager.send_to_client(
                            client,
                            {
                                "type": "MODERATION_WARNING",
                                "match_id": matchId,
                                "message": result.warning,
                            },
                        )
                elif result.message is not None:
                    serialized = result.message.model_dump(mode="json")
                    chat_ws_manager.send_to_client(
                        client,
                        {
                            "type": "MESSAGE_APPROVED",
                            "match_id": matchId,
                            "client_msg_id": client_msg_id,
                            "message": serialized,
                        },
                    )
                    chat_ws_manager.broadcast_room(
                        matchId,
                        {
                            "type": "NEW_MESSAGE",
                            "match_id": matchId,
                            "message": serialized,
                        },
                    )
            elif event_type == "REACT_MESSAGE":
                msg_id_raw = msg.get("message_id")
                emoji = str(msg.get("emoji", "")).strip()[:16]
                if not msg_id_raw or not emoji:
                    continue
                try:
                    msg_uuid = uuid.UUID(str(msg_id_raw))
                except ValueError:
                    continue
                with _chat_session_factory() as db:
                    try:
                        _, reactions = toggle_reaction(
                            db, message_id=msg_uuid, user_id=user_info["id"], emoji=emoji
                        )
                    except AppError:
                        continue
                chat_ws_manager.broadcast_room(
                    matchId,
                    {
                        "type": "MESSAGE_REACTION",
                        "match_id": matchId,
                        "message_id": str(msg_uuid),
                        "reactions": [r.model_dump(mode="json") for r in reactions],
                    },
                )
            elif event_type == "REPORT_MESSAGE":
                msg_id_raw = msg.get("message_id")
                cat_raw = str(msg.get("category", "Other"))
                details = str(msg.get("details", ""))[:500] or None
                try:
                    msg_uuid = uuid.UUID(str(msg_id_raw))
                    category = ReportCategory(cat_raw)
                except ValueError:
                    continue
                with _chat_session_factory() as db:
                    try:
                        report = report_message(
                            db,
                            message_id=msg_uuid,
                            reporter_id=user_info["id"],
                            category=category,
                            details=details,
                        )
                        chat_ws_manager.send_to_client(
                            client,
                            {
                                "type": "REPORT_SUBMITTED",
                                "report_id": str(report.id),
                                "message_id": str(msg_uuid),
                            },
                        )
                    except AppError as exc:
                        chat_ws_manager.send_to_client(
                            client,
                            {"type": "error", "code": exc.code, "message": exc.message},
                        )
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.warning("chat_ws_error", match_id=matchId, error_type=type(exc).__name__)
    finally:
        chat_ws_manager.unregister(client)
        chat_ws_manager.broadcast_room(
            matchId,
            {
                "type": "USER_LEFT",
                "match_id": matchId,
                "user": {
                    "id": str(user_info["id"]),
                    "name": user_info["name"],
                },
            },
        )
        chat_ws_manager.broadcast_presence(matchId)
