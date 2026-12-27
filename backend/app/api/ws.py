import asyncio
import json
import re
from contextlib import suppress
from typing import Any

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import get_logger
from app.database.session import SessionLocal
from app.models.match import Ball, Innings, Match
from app.websockets.events import ball_to_ws_event
from app.websockets.manager import utc_iso_now, ws_manager

logger = get_logger(__name__)

router = APIRouter()

_MATCH_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")

# Overridable session factory dependency so tests can inject isolated databases cleanly.
_ws_session_factory = SessionLocal


def set_ws_session_factory(factory) -> None:
    global _ws_session_factory
    _ws_session_factory = factory


def get_ws_session_factory():
    return _ws_session_factory


def _match_exists(match_id: str) -> bool:
    with _ws_session_factory() as db:
        return db.get(Match, match_id) is not None


def _load_replay_batch(match_id: str, after_seq: int, batch_size: int) -> list[dict[str, Any]]:
    """Load persisted balls with seq > after_seq in ascending seq order."""
    with _ws_session_factory() as db:
        stmt = (
            select(Ball, Innings)
            .join(Innings, Ball.innings_id == Innings.id)
            .where(Ball.match_id == match_id, Ball.seq > after_seq)
            .order_by(Ball.seq.asc())
            .limit(batch_size)
        )
        rows = db.execute(stmt).all()
        return [ball_to_ws_event(ball, innings) for ball, innings in rows]


@router.websocket("/ws")
async def match_websocket(
    websocket: WebSocket,
    matchId: str | None = Query(default=None),
    since: int = Query(default=0),
) -> None:
    """Real-time match streaming WebSocket: /ws?matchId=demo&since=<seq>."""
    await websocket.accept()

    if not matchId or not _MATCH_ID_RE.match(matchId):
        await websocket.send_json(
            {
                "type": "error",
                "code": "invalid_match_id",
                "message": "A valid matchId query parameter is required.",
            }
        )
        await websocket.close(code=4400, reason="Invalid matchId")
        return

    if since < 0:
        await websocket.send_json(
            {
                "type": "error",
                "code": "invalid_since",
                "message": "Query parameter 'since' must be zero or positive.",
            }
        )
        await websocket.close(code=4400, reason="Invalid since parameter")
        return

    exists = await asyncio.to_thread(_match_exists, matchId)
    if not exists:
        await websocket.send_json(
            {
                "type": "error",
                "code": "match_not_found",
                "message": f"Match '{matchId}' was not found.",
            }
        )
        await websocket.close(code=4404, reason="Match not found")
        return

    # 1. Register subscriber BEFORE reading history so live deliveries are buffered.
    sub = ws_manager.register(matchId, websocket, since=since)

    try:
        # 2. Replay persisted deliveries in ascending seq order in bounded batches.
        cursor = since
        batch_size = max(1, settings.ws_replay_batch_size)
        while not sub.closed and not sub.slow_dropped:
            batch = await asyncio.to_thread(_load_replay_batch, matchId, cursor, batch_size)
            if not batch:
                break
            for event in batch:
                if not ws_manager.enqueue_replay_event(sub, event):
                    break
                cursor = int(event["seq"])
            if len(batch) < batch_size:
                break

        # 3. Atomically drain buffered live events without gaps/duplicates & go live.
        ws_manager.finish_replay(sub)

        # 4. Keepalive & client message loop (no DB connection held open).
        while not sub.closed and not sub.slow_dropped:
            try:
                raw = await asyncio.wait_for(
                    websocket.receive_text(),
                    timeout=settings.ws_heartbeat_seconds,
                )
            except TimeoutError:
                ws_manager.enqueue_system_event(
                    sub,
                    {"type": "ping", "ts": utc_iso_now()},
                )
                continue

            if not raw:
                continue
            try:
                message = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if isinstance(message, dict) and message.get("type") == "ping":
                ws_manager.enqueue_system_event(
                    sub,
                    {"type": "pong", "ts": utc_iso_now()},
                )
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.warning(
            "ws_connection_error",
            match_id=matchId,
            error_type=type(exc).__name__,
        )
    finally:
        ws_manager.unregister(sub)
        logger.info(
            "ws_client_disconnected",
            match_id=matchId,
            active_clients=ws_manager.connection_count(matchId),
        )
