import asyncio
from collections.abc import Callable
from contextlib import suppress

from sqlalchemy import text
from sqlalchemy.engine import Connection
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import get_logger
from app.database.session import SessionLocal, engine
from app.models.match import Match, MatchStatus
from app.services.ai_commentary import commentary_worker
from app.simulator.engine import ensure_demo_match_initialized, step_match_delivery
from app.simulator.generator import DEMO_MATCH_ID
from app.websockets.events import ball_to_ws_event
from app.websockets.manager import ws_manager

logger = get_logger(__name__)

# Stable numeric key derived from 'krikbuzz_demo_simulator' for pg_try_advisory_lock.
_ADVISORY_LOCK_KEY = 71020263


class DemoSimulatorManager:
    """Manages background cricket match simulation tasks without duplicating scoring logic.

    - Primary demo match (`id="demo"`) starts automatically on server boot.
    - Admin controls allow start / pause / resume / stop for `demo` and any other match ID.
    - In-process safety: guarded by `asyncio.Lock` so duplicate tasks are never created.
    - Multi-worker PostgreSQL safety: acquires a non-blocking session advisory lock for `demo`.
    """

    def __init__(
        self,
        *,
        session_factory: Callable[[], Session] = SessionLocal,
        interval_seconds: float | None = None,
    ) -> None:
        self._session_factory = session_factory
        self._interval_seconds = (
            interval_seconds
            if interval_seconds is not None
            else settings.demo_simulator_interval_seconds
        )
        self._lock = asyncio.Lock()
        self._task: asyncio.Task[None] | None = None
        self._stop_event = asyncio.Event()
        self._pg_lock_conn: Connection | None = None

        # Per-match runtime state for admin live match operations (reuses _step_match_sync).
        self._match_tasks: dict[str, asyncio.Task[None]] = {}
        self._match_stops: dict[str, asyncio.Event] = {}
        self._match_paused: dict[str, bool] = {}
        self._match_states: dict[str, str] = {}

    @property
    def is_running(self) -> bool:
        return self._task is not None and not self._task.done()

    def get_match_state(self, match_id: str) -> str:
        """Return 'running', 'paused', or 'stopped' for the specified match."""
        if match_id == DEMO_MATCH_ID:
            if not self.is_running:
                return "stopped"
            return "paused" if self._match_paused.get(DEMO_MATCH_ID, False) else "running"

        task = self._match_tasks.get(match_id)
        if task is None or task.done():
            return "stopped"
        return "paused" if self._match_paused.get(match_id, False) else "running"

    def _try_acquire_distributed_lock(self) -> bool:
        """Acquire a PostgreSQL session advisory lock when connected to Postgres."""
        if engine.dialect.name != "postgresql":
            return True

        try:
            conn = engine.connect()
            acquired = bool(
                conn.execute(
                    text("SELECT pg_try_advisory_lock(:key)"),
                    {"key": _ADVISORY_LOCK_KEY},
                ).scalar()
            )
            if acquired:
                self._pg_lock_conn = conn
                return True
            conn.close()
            return False
        except Exception as exc:
            logger.warning("simulator_lock_unavailable", error=str(exc))
            return False

    def _release_distributed_lock(self) -> None:
        if self._pg_lock_conn is None:
            return
        try:
            self._pg_lock_conn.execute(
                text("SELECT pg_advisory_unlock(:key)"),
                {"key": _ADVISORY_LOCK_KEY},
            )
        except Exception as exc:
            logger.warning("simulator_unlock_failed", error=str(exc))
        finally:
            with suppress(Exception):
                self._pg_lock_conn.close()
            self._pg_lock_conn = None

    def _initialize_sync(self) -> None:
        with self._session_factory() as db:
            ensure_demo_match_initialized(db)

    def _step_match_sync(self, match_id: str) -> None:
        with self._session_factory() as db:
            result = step_match_delivery(
                db,
                match_id,
                continuous_demo=(match_id == DEMO_MATCH_ID),
            )
            event = ball_to_ws_event(result.ball, result.innings)
            prediction_event = None
            if result.scored_over_number is not None:
                prediction_event = {
                    "type": "prediction_scored",
                    "match_id": result.match_id,
                    "innings_number": result.innings_number,
                    "over_number": result.scored_over_number,
                }
            match_row = db.get(Match, result.match_id)
            match_completed = bool(match_row is not None and match_row.status == MatchStatus.COMPLETED)
            over_completed = bool(result.scored.over_completed)
            innings_completed = bool(result.scored.innings_completed)
            logger.info(
                "match_ball_simulated",
                match_id=result.match_id,
                seq=result.ball.seq,
                innings=result.innings_number,
                over=result.ball.over_number,
                ball=result.ball.ball_number,
                total_runs=result.ball.total_runs,
                is_legal=result.ball.is_legal,
                wicket=result.ball.wicket,
                scored_over=result.scored_over_number,
                predictions_scored=result.scored_predictions_count,
            )

        # Publish strictly AFTER database commit succeeds; failures never stop simulation.
        try:
            ws_manager.publish_threadsafe(event)
            if prediction_event is not None:
                ws_manager.publish_threadsafe(prediction_event)
            commentary_worker.enqueue_threadsafe(
                match_id=result.match_id,
                ball_seq=result.ball.seq,
                over_completed=over_completed,
                innings_completed=innings_completed,
                match_completed=match_completed,
            )
        except Exception as exc:
            logger.warning(
                "match_ball_broadcast_failed",
                match_id=match_id,
                seq=event["seq"],
                error=str(exc),
            )

    def _step_sync(self) -> None:
        self._step_match_sync(DEMO_MATCH_ID)

    async def _run_match_loop(self, match_id: str, stop_event: asyncio.Event) -> None:
        logger.info(
            "simulator_loop_started",
            match_id=match_id,
            interval_seconds=self._interval_seconds,
        )
        while not stop_event.is_set():
            if not self._match_paused.get(match_id, False):
                try:
                    await asyncio.to_thread(self._step_match_sync, match_id)
                except asyncio.CancelledError:
                    raise
                except Exception as exc:
                    logger.exception(
                        "simulator_step_failed",
                        match_id=match_id,
                        error=str(exc),
                    )

            with suppress(TimeoutError):
                await asyncio.wait_for(stop_event.wait(), timeout=self._interval_seconds)

    async def start(self) -> bool:
        """Idempotently initialize match 'demo' and launch its background simulator."""
        async with self._lock:
            if self.is_running:
                return False

            if not self._try_acquire_distributed_lock():
                logger.info(
                    "demo_simulator_skipped_another_worker_holds_lock",
                    match_id=DEMO_MATCH_ID,
                )
                return False

            try:
                await asyncio.to_thread(self._initialize_sync)
            except Exception as exc:
                logger.error("demo_match_init_failed", error=str(exc))
                self._release_distributed_lock()
                return False

            self._stop_event.clear()
            self._match_paused[DEMO_MATCH_ID] = False
            self._match_states[DEMO_MATCH_ID] = "running"
            self._task = asyncio.create_task(
                self._run_match_loop(DEMO_MATCH_ID, self._stop_event),
                name="krikbuzz-demo-simulator",
            )
            return True

    async def start_match(self, match_id: str) -> str:
        """Start (or resume if paused) simulation for any match ID."""
        if match_id == DEMO_MATCH_ID:
            if self.is_running:
                self._match_paused[DEMO_MATCH_ID] = False
                self._match_states[DEMO_MATCH_ID] = "running"
                return "running"
            await self.start()
            return self.get_match_state(DEMO_MATCH_ID)

        async with self._lock:
            existing = self._match_tasks.get(match_id)
            if existing is not None and not existing.done():
                self._match_paused[match_id] = False
                self._match_states[match_id] = "running"
                return "running"

            stop_event = asyncio.Event()
            self._match_stops[match_id] = stop_event
            self._match_paused[match_id] = False
            self._match_states[match_id] = "running"
            self._match_tasks[match_id] = asyncio.create_task(
                self._run_match_loop(match_id, stop_event),
                name=f"krikbuzz-sim-{match_id}",
            )
            return "running"

    def pause_match(self, match_id: str) -> str:
        """Pause simulation for a match without losing sequence or task state."""
        state = self.get_match_state(match_id)
        if state == "stopped":
            return "stopped"
        self._match_paused[match_id] = True
        self._match_states[match_id] = "paused"
        logger.info("simulator_paused", match_id=match_id)
        return "paused"

    def resume_match(self, match_id: str) -> str:
        """Resume a paused simulation loop."""
        state = self.get_match_state(match_id)
        if state == "stopped":
            return "stopped"
        self._match_paused[match_id] = False
        self._match_states[match_id] = "running"
        logger.info("simulator_resumed", match_id=match_id)
        return "running"

    async def stop_match(self, match_id: str) -> str:
        """Gracefully stop simulation for a single match."""
        if match_id == DEMO_MATCH_ID:
            await self.stop()
            self._match_states[DEMO_MATCH_ID] = "stopped"
            return "stopped"

        async with self._lock:
            stop_event = self._match_stops.pop(match_id, None)
            task = self._match_tasks.pop(match_id, None)
            self._match_paused.pop(match_id, None)
            self._match_states[match_id] = "stopped"

            if stop_event is not None:
                stop_event.set()
            if task is not None and not task.done():
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task
            logger.info("simulator_stopped", match_id=match_id)
            return "stopped"

    async def stop(self) -> None:
        """Gracefully stop all simulator tasks and release distributed locks."""
        async with self._lock:
            self._stop_event.set()
            task = self._task
            self._task = None
            self._match_paused.pop(DEMO_MATCH_ID, None)
            self._match_states[DEMO_MATCH_ID] = "stopped"

            if task is not None:
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task

            for mid in list(self._match_tasks.keys()):
                ev = self._match_stops.pop(mid, None)
                mt = self._match_tasks.pop(mid, None)
                self._match_paused.pop(mid, None)
                self._match_states[mid] = "stopped"
                if ev is not None:
                    ev.set()
                if mt is not None and not mt.done():
                    mt.cancel()
                    with suppress(asyncio.CancelledError):
                        await mt

            self._release_distributed_lock()
            logger.info("demo_simulator_stopped", match_id=DEMO_MATCH_ID)


demo_simulator = DemoSimulatorManager()
