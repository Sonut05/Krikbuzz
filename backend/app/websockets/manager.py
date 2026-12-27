import asyncio
from collections import defaultdict
from collections.abc import Callable
from contextlib import suppress
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from fastapi import WebSocket

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)

# Extensible hook type for future Redis Pub/Sub distribution.
EventPublisher = Callable[[dict[str, Any]], None]


@dataclass(eq=False)
class ClientSubscription:
    """Per-client WebSocket streaming state with bounded queue and replay buffer."""

    match_id: str
    websocket: WebSocket
    queue: asyncio.Queue[dict[str, Any]]
    last_sent_seq: int
    replaying: bool = True
    replay_buffer: list[dict[str, Any]] = field(default_factory=list)
    send_task: asyncio.Task[None] | None = None
    slow_dropped: bool = False
    closed: bool = False
    max_buffer_size: int = 512


class ConnectionManager:
    """Match-scoped WebSocket connection manager with race-safe replay and backpressure.

    Guarantees:
    - Slow clients never block broadcast or other clients (bounded per-client queue +
      dedicated writer task per subscriber).
    - Replay synchronization: clients register with `replaying=True` *before* historical
      rows are loaded from the database. Live broadcasts arriving mid-replay accumulate in
      `replay_buffer`; `finish_replay()` atomically drains only `seq > last_sent_seq` in
      ascending order and flips `replaying=False` with no `await` in between.
    - Thread-safe publish: simulator running in `asyncio.to_thread()` can safely publish
      committed events back onto the main ASGI event loop.
    """

    def __init__(
        self,
        *,
        queue_size: int | None = None,
        send_timeout_seconds: float | None = None,
    ) -> None:
        self._queue_size = (
            queue_size if queue_size is not None else settings.ws_client_queue_size
        )
        self._send_timeout_seconds = (
            send_timeout_seconds
            if send_timeout_seconds is not None
            else settings.ws_send_timeout_seconds
        )
        self._rooms: dict[str, set[ClientSubscription]] = defaultdict(set)
        self._loop: asyncio.AbstractEventLoop | None = None
        self._external_publisher: EventPublisher | None = None

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        """Bind the main ASGI event loop for thread-safe publishing."""
        self._loop = loop

    def set_external_publisher(self, publisher: EventPublisher | None) -> None:
        """Optional hook for plugging in Redis Pub/Sub in a future phase."""
        self._external_publisher = publisher

    def connection_count(self, match_id: str | None = None) -> int:
        if match_id is not None:
            return len(self._rooms.get(match_id, ()))
        return sum(len(subs) for subs in self._rooms.values())

    def register(
        self,
        match_id: str,
        websocket: WebSocket,
        *,
        since: int = 0,
    ) -> ClientSubscription:
        """Register a subscriber in replay mode BEFORE querying historical balls."""
        try:
            self._loop = asyncio.get_running_loop()
        except RuntimeError:
            pass

        sub = ClientSubscription(
            match_id=match_id,
            websocket=websocket,
            queue=asyncio.Queue(maxsize=self._queue_size),
            last_sent_seq=max(0, since),
            replaying=True,
            max_buffer_size=max(self._queue_size * 4, 256),
        )
        self._rooms[match_id].add(sub)
        sub.send_task = asyncio.create_task(
            self._writer_loop(sub),
            name=f"ws-writer-{match_id}-{id(sub)}",
        )
        logger.info(
            "ws_client_connected",
            match_id=match_id,
            since=sub.last_sent_seq,
            active_clients=len(self._rooms[match_id]),
        )
        return sub

    def unregister(self, sub: ClientSubscription) -> None:
        """Remove a subscriber and cancel its writer task cleanly."""
        sub.closed = True
        room = self._rooms.get(sub.match_id)
        if room is not None:
            room.discard(sub)
            if not room:
                self._rooms.pop(sub.match_id, None)

        task = sub.send_task
        sub.send_task = None
        if task is not None and not task.done():
            task.cancel()

    def _enqueue_for_client(self, sub: ClientSubscription, event: dict[str, Any]) -> bool:
        """Non-blocking enqueue into a client's bounded queue.

        Returns False if the client is closed or overflowed (slow consumer).
        """
        if sub.closed or sub.slow_dropped:
            return False

        try:
            sub.queue.put_nowait(event)
            return True
        except asyncio.QueueFull:
            sub.slow_dropped = True
            logger.warning(
                "ws_slow_client_dropped",
                match_id=sub.match_id,
                last_sent_seq=sub.last_sent_seq,
                queue_size=self._queue_size,
            )
            asyncio.create_task(
                self._close_websocket(
                    sub,
                    code=1013,
                    reason="Client too slow; reconnect to replay missed balls.",
                )
            )
            return False

    def enqueue_system_event(self, sub: ClientSubscription, event: dict[str, Any]) -> bool:
        """Send non-ball control events (e.g. pong, ping) without touching seq tracking."""
        return self._enqueue_for_client(sub, event)

    def enqueue_replay_event(self, sub: ClientSubscription, event: dict[str, Any]) -> bool:
        """Enqueue a historical ball event if its seq advances the client cursor."""
        seq = int(event["seq"])
        if seq <= sub.last_sent_seq:
            return True
        if self._enqueue_for_client(sub, event):
            sub.last_sent_seq = seq
            return True
        return False

    def finish_replay(self, sub: ClientSubscription) -> None:
        """Atomically drain buffered live events and switch subscriber to live mode.

        Executes synchronously with zero awaits so live broadcasts cannot slip between
        draining `replay_buffer` and clearing `replaying`.
        """
        if sub.closed or sub.slow_dropped:
            sub.replay_buffer.clear()
            sub.replaying = False
            return

        if sub.replay_buffer:
            sub.replay_buffer.sort(key=lambda item: int(item["seq"]))
            for event in sub.replay_buffer:
                seq = int(event["seq"])
                if seq <= sub.last_sent_seq:
                    continue
                if not self._enqueue_for_client(sub, event):
                    break
                sub.last_sent_seq = seq
            sub.replay_buffer.clear()

        sub.replaying = False

    def publish(self, event: dict[str, Any]) -> int:
        """Broadcast a committed match event to all subscribers of its match.

        Ball events (`type == "ball"`) enforce monotonic `seq` ordering and replay buffering.
        Notification events (e.g. `type == "prediction_scored"`) bypass `seq` tracking and
        are dispatched non-blockingly to connected live subscribers.
        """
        match_id = str(event["match_id"])
        is_ball = event.get("type") == "ball" and "seq" in event
        seq = int(event["seq"]) if is_ball else None
        room = list(self._rooms.get(match_id, ()))
        delivered = 0

        for sub in room:
            if sub.closed or sub.slow_dropped:
                continue
            if not is_ball:
                if self._enqueue_for_client(sub, event):
                    delivered += 1
                continue
            if sub.replaying:
                if len(sub.replay_buffer) >= sub.max_buffer_size:
                    sub.slow_dropped = True
                    logger.warning(
                        "ws_replay_buffer_overflow_client_dropped",
                        match_id=match_id,
                        last_sent_seq=sub.last_sent_seq,
                    )
                    asyncio.create_task(
                        self._close_websocket(
                            sub,
                            code=1013,
                            reason="Replay buffer exceeded; reconnect with latest seq.",
                        )
                    )
                    continue
                sub.replay_buffer.append(event)
                delivered += 1
            else:
                if seq is not None and seq <= sub.last_sent_seq:
                    continue
                if self._enqueue_for_client(sub, event):
                    if seq is not None:
                        sub.last_sent_seq = seq
                    delivered += 1

        if self._external_publisher is not None:
            try:
                self._external_publisher(event)
            except Exception as exc:
                logger.warning("ws_external_publisher_failed", error=str(exc))

        return delivered

    def publish_threadsafe(self, event: dict[str, Any]) -> None:
        """Safely publish an event from either a worker thread or the ASGI event loop."""
        try:
            running_loop = asyncio.get_running_loop()
            if self._loop is None or running_loop is self._loop:
                self.publish(event)
                return
        except RuntimeError:
            pass

        loop = self._loop
        if loop is not None and loop.is_running():
            try:
                loop.call_soon_threadsafe(self.publish, event)
            except RuntimeError as exc:
                logger.warning("ws_threadsafe_publish_skipped", error=str(exc))

    async def _close_websocket(
        self,
        sub: ClientSubscription,
        *,
        code: int = 1000,
        reason: str = "",
    ) -> None:
        if sub.closed:
            return
        self.unregister(sub)
        with suppress(Exception):
            await sub.websocket.close(code=code, reason=reason)

    async def _writer_loop(self, sub: ClientSubscription) -> None:
        try:
            while not sub.closed:
                event = await sub.queue.get()
                if sub.closed:
                    break
                try:
                    await asyncio.wait_for(
                        sub.websocket.send_json(event),
                        timeout=self._send_timeout_seconds,
                    )
                except TimeoutError:
                    sub.slow_dropped = True
                    logger.warning(
                        "ws_send_timeout_client_dropped",
                        match_id=sub.match_id,
                        last_sent_seq=sub.last_sent_seq,
                    )
                    with suppress(Exception):
                        await sub.websocket.close(
                            code=1013,
                            reason="Send timeout; reconnect to resume.",
                        )
                    break
                except Exception:
                    break
        except asyncio.CancelledError:
            raise
        finally:
            self.unregister(sub)

    async def shutdown(self) -> None:
        """Gracefully close all active WebSocket connections on server shutdown."""
        all_subs = [sub for room in self._rooms.values() for sub in list(room)]
        for sub in all_subs:
            sub.closed = True
            if sub.send_task is not None and not sub.send_task.done():
                sub.send_task.cancel()
            with suppress(Exception):
                await sub.websocket.close(code=1001, reason="Server shutting down")
        self._rooms.clear()
        logger.info("ws_manager_shutdown", closed_clients=len(all_subs))


def utc_iso_now() -> str:
    return datetime.now(UTC).isoformat()


ws_manager = ConnectionManager()
