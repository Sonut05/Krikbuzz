import asyncio
from collections.abc import Callable
from contextlib import suppress
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.ai.gemini import generate_gemini_text
from app.core.config import settings
from app.core.logging import get_logger
from app.database.session import SessionLocal
from app.models.ai_models import AICommentary
from app.models.match import Ball, Innings
from app.schemas.ai import AICommentaryItem, AICommentaryListResponse
from app.services.match_context import build_match_context, invalidate_match_context_cache
from app.services.scoring import format_overs
from app.websockets.manager import ws_manager

logger = get_logger(__name__)

_IMPORTANT_EVENT_TYPES = {
    "four",
    "six",
    "wicket",
    "maiden_over",
    "half_century",
    "century",
    "bowling_milestone",
    "partnership_milestone",
    "powerplay",
    "innings_complete",
    "match_complete",
}


def classify_ball_event(
    ball: Ball,
    *,
    over_runs: int | None = None,
    over_completed: bool = False,
    innings_completed: bool = False,
    match_completed: bool = False,
    batter_runs_after: int | None = None,
    bowler_wickets_after: int | None = None,
) -> tuple[str, bool]:
    """Return (event_type, is_important) derived strictly from persisted ball facts."""
    if match_completed:
        return "match_complete", True
    if innings_completed:
        return "innings_complete", True
    if ball.wicket:
        if bowler_wickets_after and bowler_wickets_after in (3, 5):
            return "bowling_milestone", True
        return "wicket", True
    if batter_runs_after is not None:
        if batter_runs_after >= 100 and (batter_runs_after - ball.runs_batter) < 100:
            return "century", True
        if batter_runs_after >= 50 and (batter_runs_after - ball.runs_batter) < 50:
            return "half_century", True
    if over_completed and over_runs == 0:
        return "maiden_over", True
    if over_completed and ball.over_number == 5:
        return "powerplay", True
    if ball.runs_batter == 6:
        return "six", True
    if ball.runs_batter == 4:
        return "four", True
    if ball.extra_type == "wide":
        return "wide", False
    if ball.extra_type == "no_ball":
        return "no_ball", False
    if ball.extra_type in ("bye", "leg_bye"):
        return ball.extra_type, False
    if ball.runs_batter == 0:
        return "dot", False
    return "single" if ball.runs_batter == 1 else "runs", False


def build_fallback_commentary(
    *,
    event_type: str,
    batting_team: str,
    score: int,
    wickets: int,
    overs: str,
    batter: str,
    bowler: str,
    runs_batter: int,
    total_runs: int,
    extra_type: str | None,
    dismissal_type: str | None,
) -> str:
    """Deterministic, zero-hallucination broadcast commentary using exact match figures."""
    snap = f"{batting_team} {score}/{wickets} ({overs} ov)"
    if event_type == "match_complete":
        return f"That's the end of the match! Final line: {snap}."
    if event_type == "innings_complete":
        return f"Innings complete! {snap} after {bowler} finishes the delivery."
    if event_type == "bowling_milestone":
        return f"Huge breakthrough! {bowler} strikes again, dismissing {batter} ({dismissal_type or 'out'}). {snap}."
    if event_type == "wicket":
        return f"OUT! {bowler} gets {batter} ({dismissal_type or 'out'}). {snap}."
    if event_type == "century":
        return f"What a moment! {batter} brings up a brilliant century off {bowler}! {snap}."
    if event_type == "half_century":
        return f"Fifty up for {batter}! A composed knock taking {batting_team} to {score}/{wickets} ({overs} ov)."
    if event_type == "maiden_over":
        return f"Tidy maiden over completed by {bowler}! Pressure builds on {batting_team} ({score}/{wickets})."
    if event_type == "powerplay":
        return f"End of the Powerplay! {bowler} wraps up the 6th over with {snap}."
    if event_type == "six":
        return f"Massive hit! {batter} sends {bowler} sailing over the boundary for SIX. {snap}."
    if event_type == "four":
        return f"Cracking shot! {batter} pierces the field off {bowler} for FOUR. {snap}."
    if event_type == "wide":
        return f"Wide called from {bowler}, {total_runs} extra added. {snap}."
    if event_type == "no_ball":
        return f"No-ball from {bowler}! {total_runs} total run(s) added. {snap}."
    if event_type in ("bye", "leg_bye"):
        label = "Bye" if event_type == "bye" else "Leg-bye"
        return f"{label} taken — {total_runs} run(s) to the total. {snap}."
    if runs_batter == 0:
        return f"Dot ball. {bowler} keeps it tight against {batter}. {snap}."
    return f"{batter} picks up {runs_batter} run{'s' if runs_batter != 1 else ''} off {bowler}. {snap}."


async def generate_and_persist_commentary(
    db: Session,
    *,
    match_id: str,
    ball_seq: int,
    over_completed: bool = False,
    innings_completed: bool = False,
    match_completed: bool = False,
) -> AICommentary | None:
    """Idempotently generate and store commentary for a single committed ball event."""
    existing = db.scalar(
        select(AICommentary).where(
            AICommentary.match_id == match_id,
            AICommentary.ball_sequence == ball_seq,
        )
    )
    if existing is not None:
        return existing

    ball = db.scalar(
        select(Ball).where(Ball.match_id == match_id, Ball.seq == ball_seq)
    )
    if ball is None:
        return None
    innings = db.get(Innings, ball.innings_id)
    if innings is None:
        return None

    invalidate_match_context_cache(match_id)
    ctx = build_match_context(db, match_id, use_cache=False)
    batting_team = ctx["batting_team"] if ctx else innings.batting_team.upper()
    overs_str = format_overs(innings.legal_balls)
    score_snapshot = f"{innings.runs}/{innings.wickets} ({overs_str})"

    batter_runs_after = None
    bowler_wickets_after = None
    over_runs = None
    if ctx:
        for bstat in ctx["top_batters"]:
            if bstat["name"] == ball.batter:
                batter_runs_after = bstat["runs"]
                break
        for bwstat in ctx["best_bowlers"]:
            if bwstat["name"] == ball.bowler:
                bowler_wickets_after = bwstat["wickets"]
                break
        for ov in ctx["last_five_overs"]:
            if ov["over"] == ball.over_number + 1:
                over_runs = ov["runs"]
                break

    event_type, is_important = classify_ball_event(
        ball,
        over_runs=over_runs,
        over_completed=over_completed,
        innings_completed=innings_completed,
        match_completed=match_completed,
        batter_runs_after=batter_runs_after,
        bowler_wickets_after=bowler_wickets_after,
    )

    commentary_text: str | None = None
    source = "FALLBACK"
    commentary_type = "fallback"

    # Optimize Gemini spend: invoke Gemini for important events when key is configured.
    if is_important and settings.gemini_api_key.strip():
        prompt = (
            "Write ONE vivid, factual cricket commentary sentence (max 30 words). "
            "Do NOT invent any runs, wickets, or names outside the provided data.\n"
            f"Team: {batting_team} {score_snapshot}\n"
            f"Event: {event_type}\n"
            f"Delivery: {ball.bowler} to {ball.batter}, runs_batter={ball.runs_batter}, "
            f"extras={ball.extras} ({ball.extra_type}), total={ball.total_runs}, "
            f"wicket={ball.wicket} ({ball.dismissal_type})."
        )
        ai_text = await generate_gemini_text(prompt, temperature=0.5, max_output_tokens=90)
        if ai_text:
            commentary_text = ai_text
            source = "GEMINI"
            commentary_type = "ai"

    if commentary_text is None:
        commentary_text = build_fallback_commentary(
            event_type=event_type,
            batting_team=batting_team,
            score=innings.runs,
            wickets=innings.wickets,
            overs=overs_str,
            batter=ball.batter,
            bowler=ball.bowler,
            runs_batter=ball.runs_batter,
            total_runs=ball.total_runs,
            extra_type=ball.extra_type,
            dismissal_type=ball.dismissal_type,
        )

    record = AICommentary(
        match_id=match_id,
        innings_id=innings.id,
        ball_sequence=ball.seq,
        commentary_text=commentary_text,
        commentary_type=commentary_type,
        event_type=event_type,
        source=source,
        over_number=ball.over_number,
        ball_number=ball.ball_number,
        batter=ball.batter,
        bowler=ball.bowler,
        score_snapshot=score_snapshot,
        is_important=is_important,
    )
    db.add(record)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return db.scalar(
            select(AICommentary).where(
                AICommentary.match_id == match_id,
                AICommentary.ball_sequence == ball_seq,
            )
        )
    db.refresh(record)

    # Publish non-blockingly over existing WebSocket hub without altering 'ball' seq tracking.
    try:
        payload = AICommentaryItem.model_validate(record).model_dump(mode="json")
        ws_manager.publish_threadsafe(
            {
                "type": "AI_COMMENTARY_UPDATE",
                "match_id": match_id,
                "commentary": payload,
            }
        )
    except Exception as exc:
        logger.warning("ai_commentary_broadcast_failed", seq=ball_seq, error=str(exc))

    return record


def list_commentary(
    db: Session,
    match_id: str,
    *,
    filter_mode: str = "all",
    before_seq: int | None = None,
    limit: int = 40,
) -> AICommentaryListResponse:
    stmt = select(AICommentary).where(AICommentary.match_id == match_id)
    if filter_mode == "ai":
        stmt = stmt.where(AICommentary.commentary_type == "ai")
    elif filter_mode == "important":
        stmt = stmt.where(AICommentary.is_important.is_(True))
    if before_seq is not None:
        stmt = stmt.where(AICommentary.ball_sequence < before_seq)

    stmt = stmt.order_by(AICommentary.ball_sequence.desc()).limit(limit + 1)
    rows = list(db.scalars(stmt).all())
    has_more = len(rows) > limit
    ordered = list(reversed(rows[:limit]))
    return AICommentaryListResponse(
        match_id=match_id,
        items=[AICommentaryItem.model_validate(r) for r in ordered],
        has_more=has_more,
    )


class CommentaryBackgroundWorker:
    """Async queue worker that generates AI commentary without blocking live scoring."""

    def __init__(self, *, session_factory: Callable[[], Session] = SessionLocal) -> None:
        self._session_factory = session_factory
        self._queue: asyncio.Queue[dict[str, Any]] | None = None
        self._task: asyncio.Task[None] | None = None
        self._loop: asyncio.AbstractEventLoop | None = None

    def start(self, loop: asyncio.AbstractEventLoop) -> None:
        if self._task is not None and not self._task.done():
            return
        self._loop = loop
        self._queue = asyncio.Queue(maxsize=256)
        self._task = asyncio.create_task(self._run(), name="krikbuzz-ai-commentary-worker")

    def enqueue_threadsafe(
        self,
        *,
        match_id: str,
        ball_seq: int,
        over_completed: bool = False,
        innings_completed: bool = False,
        match_completed: bool = False,
    ) -> None:
        if not settings.ai_commentary_enabled:
            return
        loop = self._loop
        queue = self._queue
        if loop is None or queue is None or not loop.is_running():
            return
        job = {
            "match_id": match_id,
            "ball_seq": ball_seq,
            "over_completed": over_completed,
            "innings_completed": innings_completed,
            "match_completed": match_completed,
        }

        def _put() -> None:
            with suppress(asyncio.QueueFull):
                queue.put_nowait(job)

        with suppress(RuntimeError):
            loop.call_soon_threadsafe(_put)

    async def _run(self) -> None:
        assert self._queue is not None
        while True:
            job = await self._queue.get()
            try:
                with self._session_factory() as db:
                    await generate_and_persist_commentary(db, **job)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("commentary_worker_failed", error_type=type(exc).__name__)

    async def stop(self) -> None:
        task = self._task
        self._task = None
        if task is not None:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task


commentary_worker = CommentaryBackgroundWorker()
