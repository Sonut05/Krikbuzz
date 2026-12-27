from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models import Prediction, PredictionStatus, User, UserRole
from app.services.predictions import (
    bucket_for_runs,
    calculate_prediction_points,
    score_completed_over,
)
from app.services.scoring import DeliveryInput, ExtraType
from app.simulator.engine import ensure_demo_match_initialized, step_match_delivery
from app.simulator.generator import DEMO_MATCH_ID
from app.tests.conftest import TestingSessionLocal


def _register_user(client: TestClient, name: str, email: str) -> tuple[str, str]:
    res = client.post(
        "/api/auth/signup",
        json={"name": name, "email": email, "password": "SecurePassword123"},
    )
    assert res.status_code == 201
    data = res.json()
    return data["token"], data["user"]["id"]


def test_bucket_and_points_scoring_matrix() -> None:
    assert bucket_for_runs(0).value == "0-5"
    assert bucket_for_runs(5).value == "0-5"
    assert bucket_for_runs(6).value == "6-10"
    assert bucket_for_runs(10).value == "6-10"
    assert bucket_for_runs(11).value == "11+"

    # Exact matches -> 10 pts
    assert calculate_prediction_points("0-5", 4) == 10
    assert calculate_prediction_points("6-10", 8) == 10
    assert calculate_prediction_points("11+", 14) == 10

    # Adjacent matches -> 3 pts
    assert calculate_prediction_points("0-5", 6) == 3
    assert calculate_prediction_points("6-10", 5) == 3
    assert calculate_prediction_points("6-10", 12) == 3
    assert calculate_prediction_points("11+", 10) == 3

    # Non-adjacent -> 0 pts
    assert calculate_prediction_points("0-5", 11) == 0
    assert calculate_prediction_points("11+", 3) == 0


def test_prediction_submission_validation_and_permissions(
    client: TestClient, db_session: Session
) -> None:
    ensure_demo_match_initialized(db_session)

    # Unauthenticated -> 401
    unauth = client.post(
        "/api/matches/demo/predictions",
        json={"innings": 1, "over": 0, "bucket": "6-10"},
    )
    assert unauth.status_code == 401

    fan_token, fan_id = _register_user(client, "Aarav", "aarav@example.com")
    fan_headers = {"Authorization": f"Bearer {fan_token}"}

    # Invalid bucket -> 422
    bad_bucket = client.post(
        "/api/matches/demo/predictions",
        headers=fan_headers,
        json={"innings": 1, "over": 0, "bucket": "100+"},
    )
    assert bad_bucket.status_code == 422

    # Valid submission -> 201
    ok = client.post(
        "/api/matches/demo/predictions",
        headers=fan_headers,
        json={"innings": 1, "over": 0, "bucket": "6-10"},
    )
    assert ok.status_code == 201
    pred = ok.json()
    assert pred["user_id"] == fan_id
    assert pred["predicted_bucket"] == "6-10"
    assert pred["status"] == "pending"
    assert pred["points"] == 0

    # Duplicate submission -> 409
    dup = client.post(
        "/api/matches/demo/predictions",
        headers=fan_headers,
        json={"innings": 1, "over": 0, "bucket": "0-5"},
    )
    assert dup.status_code == 409
    assert dup.json()["error"]["code"] == "duplicate_prediction"

    # Admin cannot impersonate another fan (extra="forbid" rejects user_id)
    admin = User(
        name="Admin Pred",
        email="admin_pred@krikbuzz.live",
        hashed_password=hash_password("AdminStrongPass123"),
        role=UserRole.ADMIN,
        is_active=True,
    )
    db_session.add(admin)
    db_session.commit()
    admin_token = client.post(
        "/api/auth/login",
        json={"email": "admin_pred@krikbuzz.live", "password": "AdminStrongPass123"},
    ).json()["token"]
    spoof = client.post(
        "/api/matches/demo/predictions",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"innings": 1, "over": 1, "bucket": "6-10", "user_id": fan_id},
    )
    assert spoof.status_code == 422


def test_prediction_locks_after_first_illegal_delivery_and_scores_with_extras(
    client: TestClient, db_session: Session
) -> None:
    ensure_demo_match_initialized(db_session)
    token_exact, _ = _register_user(client, "ExactFan", "exact@example.com")
    token_adj, _ = _register_user(client, "AdjFan", "adj@example.com")
    token_miss, _ = _register_user(client, "MissFan", "miss@example.com")
    token_late, _ = _register_user(client, "LateFan", "late@example.com")

    # Over 0 predictions before first delivery (expected total = 11+ with extras!)
    assert (
        client.post(
            "/api/matches/demo/predictions",
            headers={"Authorization": f"Bearer {token_exact}"},
            json={"innings": 1, "over": 0, "bucket": "11+"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/matches/demo/predictions",
            headers={"Authorization": f"Bearer {token_adj}"},
            json={"innings": 1, "over": 0, "bucket": "6-10"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/matches/demo/predictions",
            headers={"Authorization": f"Bearer {token_miss}"},
            json={"innings": 1, "over": 0, "bucket": "0-5"},
        ).status_code
        == 201
    )

    # First delivery of over 0 is a WIDE (illegal, +1 extra). Over MUST lock immediately!
    step_match_delivery(
        db_session,
        DEMO_MATCH_ID,
        delivery=DeliveryInput(
            batter="Rohan", bowler="Kabir", extra_type=ExtraType.WIDE, extra_runs=1
        ),
    )

    late = client.post(
        "/api/matches/demo/predictions",
        headers={"Authorization": f"Bearer {token_late}"},
        json={"innings": 1, "over": 0, "bucket": "11+"},
    )
    assert late.status_code == 409
    assert late.json()["error"]["code"] == "over_locked"

    # Existing pending predictions must now be 'locked' and NOT scored yet.
    my_res = client.get(
        "/api/matches/demo/predictions/me",
        headers={"Authorization": f"Bearer {token_exact}"},
    ).json()["predictions"]
    assert my_res[0]["status"] == "locked"
    assert my_res[0]["actual_runs"] is None

    # Bowl a no-ball (+1 extra + 1 batter = 2) and 5 legal deliveries (4+1+1+1+2 = 9).
    # Total over runs = 1 (wide) + 2 (no-ball) + 4 + 1 + 1 + 1 + 2 = 12 (bucket: 11+)!
    deliveries = [
        DeliveryInput(batter="Rohan", bowler="Kabir", extra_type=ExtraType.NO_BALL, extra_runs=1, runs_batter=1),
        DeliveryInput(batter="Rohan", bowler="Kabir", runs_batter=4),
        DeliveryInput(batter="Rohan", bowler="Kabir", runs_batter=1),
        DeliveryInput(batter="Rohan", bowler="Kabir", runs_batter=1),
        DeliveryInput(batter="Rohan", bowler="Kabir", runs_batter=1),
        DeliveryInput(batter="Rohan", bowler="Kabir", extra_type=ExtraType.BYE, extra_runs=1),
    ]
    # Note: after 5th legal delivery, still incomplete -> NOT scored yet!
    for d in deliveries:
        step_match_delivery(db_session, DEMO_MATCH_ID, delivery=d)

    still_locked = (
        db_session.query(Prediction)
        .filter(Prediction.over_number == 0, Prediction.status == PredictionStatus.LOCKED)
        .count()
    )
    assert still_locked == 3

    # 6th legal delivery completes over 0: +1 run -> total = 1 (wd) + 2 (nb) + 8 + 1 = 12!
    final_res = step_match_delivery(
        db_session,
        DEMO_MATCH_ID,
        delivery=DeliveryInput(batter="Rohan", bowler="Kabir", runs_batter=1),
    )
    assert final_res.scored_over_number == 0
    assert final_res.scored_predictions_count == 3

    # Verify exact/adjacent/miss points and actual runs include ALL extras.
    exact_p = client.get(
        "/api/matches/demo/predictions/me",
        headers={"Authorization": f"Bearer {token_exact}"},
    ).json()["predictions"][0]
    adj_p = client.get(
        "/api/matches/demo/predictions/me",
        headers={"Authorization": f"Bearer {token_adj}"},
    ).json()["predictions"][0]
    miss_p = client.get(
        "/api/matches/demo/predictions/me",
        headers={"Authorization": f"Bearer {token_miss}"},
    ).json()["predictions"][0]

    assert exact_p["status"] == "scored" and exact_p["actual_runs"] == 12 and exact_p["points"] == 10
    assert adj_p["status"] == "scored" and adj_p["actual_runs"] == 12 and adj_p["points"] == 3
    assert miss_p["status"] == "scored" and miss_p["actual_runs"] == 12 and miss_p["points"] == 0

    # Calling score_completed_over again must be a strict no-op (no duplicate scoring).
    again = score_completed_over(
        db_session,
        match_id=DEMO_MATCH_ID,
        innings_id=final_res.innings.id,
        innings_number=1,
        over_number=0,
    )
    assert again == 0


def test_leaderboard_empty_tiebreakers_pagination_and_no_pii(
    client: TestClient, db_session: Session
) -> None:
    ensure_demo_match_initialized(db_session)

    # Empty leaderboard initially.
    empty = client.get("/api/matches/demo/leaderboard")
    assert empty.status_code == 200
    assert empty.json() == {"entries": [], "total": 0, "limit": 20, "offset": 0}

    tok_zara, _ = _register_user(client, "Zara", "zara@example.com")
    tok_amy, _ = _register_user(client, "Amy", "amy@example.com")
    tok_bob, _ = _register_user(client, "Bob", "bob@example.com")

    # Over 0 will score 4 runs (0-5): Zara & Amy get 10 pts exact, Bob gets 3 pts adjacent.
    for tok, bucket in ((tok_zara, "0-5"), (tok_amy, "0-5"), (tok_bob, "6-10")):
        assert (
            client.post(
                "/api/matches/demo/predictions",
                headers={"Authorization": f"Bearer {tok}"},
                json={"innings": 1, "over": 0, "bucket": bucket},
            ).status_code
            == 201
        )

    for runs in (1, 0, 1, 1, 0, 1):
        step_match_delivery(
            db_session,
            DEMO_MATCH_ID,
            delivery=DeliveryInput(batter="R", bowler="K", runs_batter=runs),
        )

    lb = client.get("/api/matches/demo/leaderboard?limit=2&offset=0").json()
    assert lb["total"] == 3
    assert len(lb["entries"]) == 2
    # Deterministic tie-breaker: Amy before Zara on equal points & correct count.
    assert [e["display_name"] for e in lb["entries"]] == ["Amy", "Zara"]
    assert [e["rank"] for e in lb["entries"]] == [1, 2]
    assert "email" not in lb["entries"][0]
    assert "hashed_password" not in lb["entries"][0]

    page2 = client.get("/api/matches/demo/leaderboard?limit=2&offset=2").json()
    assert len(page2["entries"]) == 1
    assert page2["entries"][0]["display_name"] == "Bob"
    assert page2["entries"][0]["rank"] == 3
    assert page2["entries"][0]["total_points"] == 3


def test_ws_broadcasts_prediction_scored_on_over_completion(
    client: TestClient, db_session: Session
) -> None:
    ensure_demo_match_initialized(db_session)
    admin = User(
        name="Admin Score",
        email="admin_score@krikbuzz.live",
        hashed_password=hash_password("AdminStrongPass123"),
        role=UserRole.ADMIN,
        is_active=True,
    )
    db_session.add(admin)
    db_session.commit()
    admin_token = client.post(
        "/api/auth/login",
        json={"email": "admin_score@krikbuzz.live", "password": "AdminStrongPass123"},
    ).json()["token"]
    headers = {"Authorization": f"Bearer {admin_token}"}

    # Bowl 5 legal deliveries first.
    for _ in range(5):
        step_match_delivery(
            db_session,
            DEMO_MATCH_ID,
            delivery=DeliveryInput(batter="R", bowler="K", runs_batter=1),
        )

    with client.websocket_connect("/ws?matchId=demo&since=5") as ws:
        sim = client.post(
            "/api/matches/demo/simulate",
            headers=headers,
            json={"runs_batter": 4},
        )
        assert sim.status_code == 200

        first = ws.receive_json()
        second = ws.receive_json()

        types = {first["type"], second["type"]}
        assert types == {"ball", "prediction_scored"}
        scored_evt = first if first["type"] == "prediction_scored" else second
        assert scored_evt["match_id"] == "demo"
        assert scored_evt["innings_number"] == 1
        assert scored_evt["over_number"] == 0


def test_concurrent_prediction_submission_allows_only_one(db_session: Session) -> None:
    from app.schemas.prediction import PredictionCreateRequest
    from app.services.predictions import submit_prediction

    ensure_demo_match_initialized(db_session)
    user = User(
        name="Race Fan",
        email="race@example.com",
        hashed_password=hash_password("SecurePassword123"),
        role=UserRole.FAN,
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    user_id = user.id

    def _attempt(_: int) -> str:
        with TestingSessionLocal() as session:
            try:
                submit_prediction(
                    session,
                    user_id=user_id,
                    match_id=DEMO_MATCH_ID,
                    payload=PredictionCreateRequest(innings=1, over=2, bucket="6-10"),
                )
                return "ok"
            except Exception:
                return "conflict"

    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(pool.map(_attempt, range(2)))

    assert outcomes.count("ok") == 1
    assert outcomes.count("conflict") == 1
