import asyncio
import uuid
from collections import defaultdict
from contextlib import suppress
from dataclasses import dataclass
from typing import Any

from fastapi import WebSocket

from app.core.logging import get_logger

logger = get_logger(__name__)


@dataclass(eq=False)
class ChatClient:
    """Single authenticated user's WebSocket subscription inside a match chat room."""

    match_id: str
    user_id: uuid.UUID
    user_name: str
    user_role: str
    websocket: WebSocket
    queue: asyncio.Queue[dict[str, Any]]
    send_task: asyncio.Task[None] | None = None
    closed: bool = False


class ChatConnectionManager:
    """Tracks authenticated fan chat connections by match room with bounded queues."""

    def __init__(self, *, queue_size: int = 128, send_timeout_seconds: float = 2.0) -> None:
        self._queue_size = queue_size
        self._send_timeout_seconds = send_timeout_seconds
        self._rooms: dict[str, set[ChatClient]] = defaultdict(set)
        self._typing: dict[str, dict[str, str]] = defaultdict(dict)  # match_id -> {user_id: name}

    def online_users(self, match_id: str) -> list[dict[str, str]]:
        seen: dict[str, dict[str, str]] = {}
        for client in self._rooms.get(match_id, ()):
            uid = str(client.user_id)
            if uid not in seen:
                seen[uid] = {"id": uid, "name": client.user_name, "role": client.user_role}
        return list(seen.values())

    def online_count(self, match_id: str) -> int:
        return len({client.user_id for client in self._rooms.get(match_id, ())})

    def register(
        self,
        *,
        match_id: str,
        user_id: uuid.UUID,
        user_name: str,
        user_role: str,
        websocket: WebSocket,
    ) -> ChatClient:
        client = ChatClient(
            match_id=match_id,
            user_id=user_id,
            user_name=user_name,
            user_role=user_role,
            websocket=websocket,
            queue=asyncio.Queue(maxsize=self._queue_size),
        )
        self._rooms[match_id].add(client)
        client.send_task = asyncio.create_task(self._writer(client))
        return client

    def unregister(self, client: ChatClient) -> None:
        client.closed = True
        room = self._rooms.get(client.match_id)
        if room is not None:
            room.discard(client)
            if not room:
                self._rooms.pop(client.match_id, None)
        # Clear typing if user has no remaining connections in this room.
        if not any(c.user_id == client.user_id for c in self._rooms.get(client.match_id, ())):
            self._typing.get(client.match_id, {}).pop(str(client.user_id), None)
        task = client.send_task
        client.send_task = None
        if task is not None and not task.done():
            task.cancel()

    def send_to_client(self, client: ChatClient, event: dict[str, Any]) -> bool:
        if client.closed:
            return False
        try:
            client.queue.put_nowait(event)
            return True
        except asyncio.QueueFull:
            client.closed = True
            logger.warning("chat_slow_client_dropped", match_id=client.match_id)
            return False

    def broadcast_room(
        self,
        match_id: str,
        event: dict[str, Any],
        *,
        exclude: ChatClient | None = None,
    ) -> int:
        sent = 0
        for client in list(self._rooms.get(match_id, ())):
            if exclude is not None and client is exclude:
                continue
            if self.send_to_client(client, event):
                sent += 1
        return sent

    def set_typing(self, match_id: str, user_id: uuid.UUID, user_name: str, is_typing: bool) -> None:
        room_typing = self._typing[match_id]
        uid = str(user_id)
        if is_typing:
            room_typing[uid] = user_name
        else:
            room_typing.pop(uid, None)
        self.broadcast_room(
            match_id,
            {
                "type": "TYPING_UPDATE",
                "match_id": match_id,
                "users": [
                    {"id": k, "name": v} for k, v in room_typing.items()
                ],
            },
        )

    def broadcast_presence(self, match_id: str) -> None:
        self.broadcast_room(
            match_id,
            {
                "type": "ONLINE_COUNT",
                "match_id": match_id,
                "count": self.online_count(match_id),
                "users": self.online_users(match_id),
            },
        )

    async def _writer(self, client: ChatClient) -> None:
        try:
            while not client.closed:
                event = await client.queue.get()
                if client.closed:
                    break
                try:
                    await asyncio.wait_for(
                        client.websocket.send_json(event),
                        timeout=self._send_timeout_seconds,
                    )
                except Exception:
                    break
        except asyncio.CancelledError:
            raise
        finally:
            self.unregister(client)

    async def shutdown(self) -> None:
        all_clients = [c for room in self._rooms.values() for c in list(room)]
        for c in all_clients:
            c.closed = True
            if c.send_task is not None and not c.send_task.done():
                c.send_task.cancel()
            with suppress(Exception):
                await c.websocket.close(code=1001, reason="Server shutting down")
        self._rooms.clear()
        self._typing.clear()


chat_ws_manager = ChatConnectionManager()
