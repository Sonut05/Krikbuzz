import asyncio
import time
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models import User, UserRole
from app.services.scoring import DeliveryInput
from app.simulator.engine import ensure_demo_match_initialized, step_match_delivery
from app.simulator.generator import DEMO_MATCH_ID
from app.simulator.manager import DemoSimulatorManager
from app.tests.conftest import TestingSessionLocal
from app.websockets.events import ball_to_ws_event
from app.websockets.manager import ConnectionManager, ws_manager

REQUIRED_EVENT_KEYS = {
    "type",
    "seq",
    "match_id",
    "innings_id",
    "over_number",
    "ball_number",
    "batter",
    "bowler",
    "runs_batter",
    "extras",
    "total_runs",
    "extra_type",
    "is_legal",
    "wicket",
    "dismissal_type",
    "created_at",
}


class _FakeWebSocket:
    """Minimal async WebSocket fake for deterministic manager/concurrency tests."""

    def __init__(self, *, delay_seconds: float = 0.0) -> None:
        self.delay_seconds = delay_seconds
        self.sent: list[dict[str, Any]] = []
        self.closed = False
        self.close_code: int | None = None

    async def send_json(self, data: dict[str, Any]) -> None:
        if self.delay_seconds > 0:
            await asyncio.sleep(self.delay_seconds)
        self.sent.append(data)

    async def close(self, code: int = 1000, reason: str = "") -> None:
        self.closed = True
        self.close_code = code


def test_ws_rejects_invalid_and_missing_match_id(client: TestClient, db_session: Session) -> None:
    ensure_demo_match_initialized(db_session)

    with client.websocket_connect("/ws?matchId=nonexistent&since=0") as ws:
        err = ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == "match_not_found"

    with client.websocket_connect("/ws?matchId=bad!id&since=0") as ws:
        err = ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == "invalid_match_id"

    with client.websocket_connect("/ws?matchId=demo&since=-5") as ws:
        err = ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == "invalid_since"


def test_ws_historical_replay_order_and_schema(client: TestClient, db_session: Session) -> None:
    ensure_demo_match_initialized(db_session)
    for runs in (4, 1, 6, 0, 2):
        step_match_delivery(
            db_session,
            DEMO_MATCH_ID,
            delivery=DeliveryInput(batter="Rohan", bowler="Kabir", runs_batter=runs),
        )

    with client.websocket_connect("/ws?matchId=demo&since=0") as ws:
        received = [ws.receive_json() for _ in range(5)]

    assert [e["seq"] for e in received] == [1, 2, 3, 4, 5]
    assert [e["runs_batter"] for e in received] == [4, 1, 6, 0, 2]
    assert all(e["type"] == "ball" for e in received)
    assert REQUIRED_EVENT_KEYS.issubset(received[0].keys())

    # Reconnect from seq=3 -> should receive only 4 and 5.
    with client.websocket_connect("/ws?matchId=demo&since=3") as ws:
        replayed = [ws.receive_json() for _ in range(2)]
    assert [e["seq"] for e in replayed] == [4, 5]


def test_ws_live_event_arrives_after_replay_and_ping_pong(
    client: TestClient, db_session: Session
) -> None:
    ensure_demo_match_initialized(db_session)
    step_match_delivery(
        db_session,
        DEMO_MATCH_ID,
        delivery=DeliveryInput(batter="Rohan", bowler="Kabir", runs_batter=1),
    )

    admin = User(
        name="Admin WS",
        email="admin_ws@krikbuzz.live",
        hashed_password=hash_password("AdminStrongPass123"),
        role=UserRole.ADMIN,
        is_active=True,
    )
    db_session.add(admin)
    db_session.commit()
    token = client.post(
        "/api/auth/login",
        json={"email": "admin_ws@krikbuzz.live", "password": "AdminStrongPass123"},
    ).json()["token"]

    with client.websocket_connect("/ws?matchId=demo&since=0") as ws:
        first = ws.receive_json()
        assert first["seq"] == 1

        # Trigger live delivery via admin endpoint while WS stays connected.
        sim = client.post(
            "/api/matches/demo/simulate",
            headers={"Authorization": f"Bearer {token}"},
            json={"runs_batter": 4},
        )
        assert sim.status_code == 200

        second = ws.receive_json()
        assert second["type"] == "ball"
        assert second["seq"] == 2
        assert second["runs_batter"] == 4

        # Heartbeat ping/pong and malformed message safety.
        ws.send_text("not-valid-json{{{")
        ws.send_json({"type": "ping"})
        pong = ws.receive_json()
        assert pong["type"] == "pong"


def test_race_safe_replay_deduplicates_and_orders_buffered_events() -> None:
    async def _run() -> None:
        mgr = ConnectionManager(queue_size=32, send_timeout_seconds=1.0)
        fake_ws = _FakeWebSocket()
        sub = mgr.register("demo", fake_ws, since=0)  # type: ignore[arg-type]

        # Simulate live events #2 and #3 arriving WHILE replay is loading #1 and #2.
        mgr.publish({"type": "ball", "match_id": "demo", "seq": 3})
        mgr.enqueue_replay_event(sub, {"type": "ball", "match_id": "demo", "seq": 1})
        mgr.publish({"type": "ball", "match_id": "demo", "seq": 2})
        mgr.enqueue_replay_event(sub, {"type": "ball", "match_id": "demo", "seq": 2})

        mgr.finish_replay(sub)
        # Live event #4 arrives after switching out of replay mode.
        mgr.publish({"type": "ball", "match_id": "demo", "seq": 4})

        await asyncio.sleep(0.05)
        mgr.unregister(sub)

        seqs = [e["seq"] for e in fake_ws.sent]
        assert seqs == [1, 2, 3, 4]

    asyncio.run(_run())


def test_multiple_clients_and_slow_client_isolation() -> None:
    async def _run() -> None:
        mgr = ConnectionManager(queue_size=2, send_timeout_seconds=0.1)
        fast_a = _FakeWebSocket()
        fast_b = _FakeWebSocket()
        slow = _FakeWebSocket(delay_seconds=0.5)

        sub_a = mgr.register("demo", fast_a, since=0)  # type: ignore[arg-type]
        sub_b = mgr.register("demo", fast_b, since=0)  # type: ignore[arg-type]
        sub_s = mgr.register("demo", slow, since=0)  # type: ignore[arg-type]

        mgr.finish_replay(sub_a)
        mgr.finish_replay(sub_b)
        mgr.finish_replay(sub_s)

        for seq in range(1, 6):
            mgr.publish({"type": "ball", "match_id": "demo", "seq": seq})
            await asyncio.sleep(0.01)

        await asyncio.sleep(0.25)

        assert [e["seq"] for e in fast_a.sent] == [1, 2, 3, 4, 5]
        assert [e["seq"] for e in fast_b.sent] == [1, 2, 3, 4, 5]
        assert slow.closed is True
        assert mgr.connection_count("demo") == 2

        mgr.unregister(sub_a)
        mgr.unregister(sub_b)
        assert mgr.connection_count("demo") == 0

    asyncio.run(_run())


def test_simulator_continues_after_disconnect_and_broadcast_failure(
    db_session: Session, monkeypatch
) -> None:
    def _boom(_event: dict[str, Any]) -> None:
        raise RuntimeError("Simulated broadcast failure")

    monkeypatch.setattr(ws_manager, "publish_threadsafe", _boom)

    async def _run() -> None:
        mgr = DemoSimulatorManager(
            session_factory=TestingSessionLocal,
            interval_seconds=0.05,
        )
        await mgr.start()
        try:
            await asyncio.sleep(0.18)
        finally:
            await mgr.stop()

    asyncio.run(_run())

    ensure_demo_match_initialized(db_session)
    from app.models import Ball

    count = db_session.query(Ball).filter(Ball.match_id == DEMO_MATCH_ID).count()
    assert count >= 2


def test_fifty_concurrent_clients_receive_exact_sequence_under_1s() -> None:
    """Benchmark 50 concurrent WebSocket subscribers on ConnectionManager."""
    async def _run() -> tuple[int, float, float]:
        client_count = 50
        events_count = 10
        mgr = ConnectionManager(queue_size=64, send_timeout_seconds=1.0)
        sockets = [_FakeWebSocket() for _ in range(client_count)]
        subs = [mgr.register("demo", ws, since=0) for ws in sockets]  # type: ignore[arg-type]
        for sub in subs:
            mgr.finish_replay(sub)

        start = time.perf_counter()
        for seq in range(1, events_count + 1):
            mgr.publish({"type": "ball", "match_id": "demo", "seq": seq})

        # Wait until all 50 clients receive all 10 events.
        while any(len(ws.sent) < events_count for ws in sockets):
            await asyncio.sleep(0.002)
            if time.perf_counter() - start > 5.0:
                break
        elapsed_ms = (time.perf_counter() - start) * 1000.0

        expected = list(range(1, events_count + 1))
        for ws in sockets:
            assert [e["seq"] for e in ws.sent] == expected

        for sub in subs:
            mgr.unregister(sub)
        assert mgr.connection_count("demo") == 0

        return client_count, elapsed_ms, elapsed_ms / events_count

    clients, total_ms, avg_per_broadcast_ms = asyncio.run(_run())
    assert clients == 50
    assert avg_per_broadcast_ms < 1000.0
    print(
        f"\n[Manager 50-client benchmark] clients={clients} total_ms={total_ms:.2f} "
        f"avg_per_broadcast_ms={avg_per_broadcast_ms:.2f}"
    )


def test_ball_to_ws_event_contains_all_required_fields(db_session: Session) -> None:
    ensure_demo_match_initialized(db_session)
    res = step_match_delivery(
        db_session,
        DEMO_MATCH_ID,
        delivery=DeliveryInput(batter="Rohan", bowler="Kabir", runs_batter=6),
    )
    event = ball_to_ws_event(res.ball, res.innings)
    assert REQUIRED_EVENT_KEYS.issubset(event.keys())
    assert event["type"] == "ball"
    assert event["score"] == 6
    assert event["overs"] == "0.1"
