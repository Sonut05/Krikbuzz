import asyncio
import random

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models import Ball, Innings, Match, Player, Team, User, UserRole
from app.services.scoring import DeliveryInput, DismissalType, ExtraType
from app.simulator.engine import ensure_demo_match_initialized, step_match_delivery
from app.simulator.generator import DEMO_MATCH_ID
from app.simulator.manager import DemoSimulatorManager
from app.tests.conftest import TestingSessionLocal


def test_demo_match_initialization_and_restart_recovery(db_session: Session) -> None:
    match = ensure_demo_match_initialized(db_session)
    assert match.id == DEMO_MATCH_ID
    assert db_session.query(Team).count() == 2
    assert db_session.query(Player).count() == 22
    assert db_session.query(Innings).filter(Innings.match_id == DEMO_MATCH_ID).count() == 1

    # Simulate 3 deterministic deliveries.
    for runs in (4, 1, 6):
        step_match_delivery(
            db_session,
            DEMO_MATCH_ID,
            delivery=DeliveryInput(batter="Rohan Deshmukh", bowler="Kabir Khanna", runs_batter=runs),
        )

    # Simulate backend restart calling initialize again: state must NOT reset.
    recovered = ensure_demo_match_initialized(db_session)
    assert recovered.id == DEMO_MATCH_ID
    inn = db_session.query(Innings).filter(Innings.match_id == DEMO_MATCH_ID).one()
    assert inn.runs == 11
    assert inn.legal_balls == 3

    # Next delivery must resume at seq = 4.
    fourth = step_match_delivery(
        db_session,
        DEMO_MATCH_ID,
        delivery=DeliveryInput(batter="Ishaan Kulkarni", bowler="Kabir Khanna", runs_batter=2),
    )
    assert fourth.ball.seq == 4
    assert fourth.scored.new_runs == 13


def test_unique_ball_sequence_constraint_enforced(db_session: Session) -> None:
    ensure_demo_match_initialized(db_session)
    inn = db_session.query(Innings).filter(Innings.match_id == DEMO_MATCH_ID).one()

    db_session.add(
        Ball(
            match_id=DEMO_MATCH_ID,
            innings_id=inn.id,
            seq=1,
            over_number=0,
            ball_number=1,
            batter="A",
            bowler="B",
            runs_batter=4,
            extras=0,
            total_runs=4,
            is_legal=True,
            wicket=False,
        )
    )
    db_session.commit()

    db_session.add(
        Ball(
            match_id=DEMO_MATCH_ID,
            innings_id=inn.id,
            seq=1,
            over_number=0,
            ball_number=2,
            batter="A",
            bowler="B",
            runs_batter=1,
            extras=0,
            total_runs=1,
            is_legal=True,
            wicket=False,
        )
    )
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_simulator_manager_generates_balls_and_prevents_duplicates(
    db_session: Session,
) -> None:
    async def _run() -> None:
        manager = DemoSimulatorManager(
            session_factory=TestingSessionLocal,
            interval_seconds=0.05,
        )
        started_first = await manager.start()
        started_second = await manager.start()
        try:
            assert started_first is True
            assert started_second is False
            await asyncio.sleep(0.18)
        finally:
            await manager.stop()
        assert manager.is_running is False

    asyncio.run(_run())

    balls = (
        db_session.query(Ball)
        .filter(Ball.match_id == DEMO_MATCH_ID)
        .order_by(Ball.seq.asc())
        .all()
    )
    assert len(balls) >= 2
    seqs = [b.seq for b in balls]
    assert seqs == list(range(1, len(balls) + 1))


def test_match_list_detail_and_ball_since_apis(
    client: TestClient, db_session: Session
) -> None:
    ensure_demo_match_initialized(db_session)
    rng = random.Random(42)
    for _ in range(5):
        step_match_delivery(db_session, DEMO_MATCH_ID, rng=rng)

    list_res = client.get("/api/matches")
    assert list_res.status_code == 200
    matches = list_res.json()
    assert len(matches) == 1
    assert matches[0]["id"] == DEMO_MATCH_ID
    assert matches[0]["last_seq"] == 5

    detail_res = client.get("/api/matches/demo")
    assert detail_res.status_code == 200
    detail = detail_res.json()
    assert detail["id"] == "demo"
    assert detail["status"] == "live"
    assert detail["current_innings"] == 1
    assert "overs" in detail and "run_rate" in detail
    assert detail["team_a"]["short_name"] == "MUM"
    assert detail["team_b"]["short_name"] == "BLR"

    all_balls_res = client.get("/api/matches/demo/balls?since=0")
    assert all_balls_res.status_code == 200
    all_balls = all_balls_res.json()["balls"]
    assert len(all_balls) == 5
    assert [b["seq"] for b in all_balls] == [1, 2, 3, 4, 5]
    sample = all_balls[0]
    for key in ("seq", "innings", "over", "ball", "runs", "totalRuns", "wicket", "isLegal"):
        assert key in sample

    since_res = client.get("/api/matches/demo/balls?since=3")
    assert since_res.status_code == 200
    filtered = since_res.json()["balls"]
    assert [b["seq"] for b in filtered] == [4, 5]


def test_simulate_endpoint_rbac(client: TestClient, db_session: Session) -> None:
    ensure_demo_match_initialized(db_session)

    # Unauthenticated -> 401
    unauth = client.post("/api/matches/demo/simulate")
    assert unauth.status_code == 401

    # Fan -> 403
    fan_signup = client.post(
        "/api/auth/signup",
        json={"name": "Fan", "email": "fan_sim@example.com", "password": "SecurePassword123"},
    )
    fan_token = fan_signup.json()["token"]
    fan_res = client.post(
        "/api/matches/demo/simulate",
        headers={"Authorization": f"Bearer {fan_token}"},
    )
    assert fan_res.status_code == 403

    # Admin -> 200
    admin = User(
        name="Admin",
        email="admin_sim@krikbuzz.live",
        hashed_password=hash_password("AdminStrongPass123"),
        role=UserRole.ADMIN,
        is_active=True,
    )
    db_session.add(admin)
    db_session.commit()

    admin_login = client.post(
        "/api/auth/login",
        json={"email": "admin_sim@krikbuzz.live", "password": "AdminStrongPass123"},
    )
    admin_token = admin_login.json()["token"]

    sim_res = client.post(
        "/api/matches/demo/simulate",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"runs_batter": 6},
    )
    assert sim_res.status_code == 200
    body = sim_res.json()
    assert body["matchId"] == "demo"
    assert body["score"] == 6
    assert body["ball"]["seq"] == 1
    assert body["ball"]["runs"] == 6
    assert body["overs"] == "0.1"


def test_match_scorecard_endpoint(client: TestClient, db_session: Session) -> None:
    ensure_demo_match_initialized(db_session)

    # Bowler bowls a 6-ball maiden over with a wicket on ball 6.
    for idx in range(5):
        step_match_delivery(
            db_session,
            "demo",
            delivery=DeliveryInput(batter="Rohan", bowler="Deepak", runs_batter=0),
        )
    step_match_delivery(
        db_session,
        "demo",
        delivery=DeliveryInput(
            batter="Rohan",
            bowler="Deepak",
            runs_batter=0,
            wicket=True,
            dismissal_type=DismissalType.BOWLED,
        ),
    )

    # Next over: a four + a wide
    step_match_delivery(
        db_session,
        "demo",
        delivery=DeliveryInput(batter="Surya", bowler="Siraj", runs_batter=4),
    )
    step_match_delivery(
        db_session,
        "demo",
        delivery=DeliveryInput(batter="Surya", bowler="Siraj", runs_batter=0, extra_type=ExtraType.WIDE, extra_runs=1),
    )

    res = client.get("/api/matches/demo/scorecard")
    assert res.status_code == 200
    inn = res.json()["innings"][0]
    assert inn["runs"] == 5
    assert inn["wickets"] == 1
    assert inn["extras"]["wides"] == 1
    assert inn["extras"]["total"] == 1
    assert inn["fall_of_wickets"][0]["batter"] == "Rohan"

    bowlers = {b["name"]: b for b in inn["bowling"]}
    assert bowlers["Deepak"]["maidens"] == 1
    assert bowlers["Deepak"]["wickets"] == 1
    assert bowlers["Siraj"]["runs"] == 5

    batters = {b["name"]: b for b in inn["batting"]}
    assert batters["Rohan"]["is_out"] is True
    assert batters["Surya"]["runs"] == 4
    assert batters["Surya"]["balls"] == 1

    assert client.get("/api/matches/unknown-id/scorecard").status_code == 404
