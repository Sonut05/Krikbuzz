from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models import User, UserRole
from app.services.scoring import DeliveryInput
from app.simulator.engine import ensure_demo_match_initialized, step_match_delivery
from app.simulator.generator import DEMO_MATCH_ID
from app.simulator.manager import demo_simulator


def _create_user_and_token(
    client: TestClient,
    db: Session,
    *,
    name: str,
    email: str,
    role: UserRole = UserRole.FAN,
    password: str = "StrongPass123",
) -> tuple[str, str]:
    user = User(
        name=name,
        email=email,
        hashed_password=hash_password(password),
        role=role,
        is_active=True,
    )
    db.add(user)
    db.commit()
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    return res.json()["token"], str(user.id)


def test_admin_endpoints_enforce_rbac(client: TestClient, db_session: Session) -> None:
    ensure_demo_match_initialized(db_session)
    fan_token, _ = _create_user_and_token(
        client, db_session, name="Fan One", email="fan1@krikbuzz.live", role=UserRole.FAN
    )
    fan_headers = {"Authorization": f"Bearer {fan_token}"}

    for path in (
        "/api/admin/dashboard",
        "/api/admin/matches",
        "/api/admin/users",
        "/api/admin/predictions",
        "/api/admin/analytics",
    ):
        assert client.get(path).status_code == 401
        assert client.get(path, headers=fan_headers).status_code == 403


def test_admin_match_crud_validation_and_safe_archive(
    client: TestClient, db_session: Session
) -> None:
    ensure_demo_match_initialized(db_session)
    admin_token, _ = _create_user_and_token(
        client, db_session, name="Admin", email="adm_crud@krikbuzz.live", role=UserRole.ADMIN
    )
    headers = {"Authorization": f"Bearer {admin_token}"}

    # Same team rejected -> 422
    bad = client.post(
        "/api/admin/matches",
        headers=headers,
        json={
            "team_a": {"name": "Same Team", "short_name": "SAM"},
            "team_b": {"name": "Same Team", "short_name": "SAM"},
            "venue": "Stadium",
            "match_format": "T20",
        },
    )
    assert bad.status_code == 422

    # Create valid ODI match
    created = client.post(
        "/api/admin/matches",
        headers=headers,
        json={
            "id": "odi-final",
            "name": "Grand ODI Final",
            "team_a": {"name": "Chennai Chargers", "short_name": "CHN", "logo_url": "https://example.com/chn.png"},
            "team_b": {"name": "Delhi Dragons", "short_name": "DEL"},
            "venue": "Eden Gardens",
            "match_format": "ODI",
            "status": "upcoming",
        },
    )
    assert created.status_code == 201
    match = created.json()
    assert match["id"] == "odi-final"
    assert match["match_format"] == "ODI"
    assert match["overs_limit"] == 50

    # Duplicate match ID rejected -> 409
    dup = client.post(
        "/api/admin/matches",
        headers=headers,
        json={
            "id": "odi-final",
            "team_a": {"name": "Team X", "short_name": "TMX"},
            "team_b": {"name": "Team Y", "short_name": "TMY"},
            "venue": "Venue",
        },
    )
    assert dup.status_code == 409

    # Search & status filter
    listed = client.get("/api/admin/matches?status=upcoming&search=Eden", headers=headers).json()
    assert listed["total"] == 1
    assert listed["matches"][0]["id"] == "odi-final"

    # Update match
    updated = client.put(
        "/api/admin/matches/odi-final",
        headers=headers,
        json={"venue": "Narendra Modi Stadium", "status": "cancelled"},
    )
    assert updated.status_code == 200
    assert updated.json()["venue"] == "Narendra Modi Stadium"
    assert updated.json()["status"] == "cancelled"

    # Cannot start a cancelled match -> 409
    cant_start = client.post("/api/admin/matches/odi-final/start", headers=headers)
    assert cant_start.status_code == 409

    # Cannot permanently delete 'demo' -> 409
    demo_del = client.delete("/api/admin/matches/demo?permanent=true", headers=headers)
    assert demo_del.status_code == 409

    # Archive odi-final safely
    archived = client.delete("/api/admin/matches/odi-final", headers=headers)
    assert archived.status_code == 200
    assert archived.json()["action"] == "archived"

    # Public matches list excludes archived match
    public_ids = [m["id"] for m in client.get("/api/matches").json()]
    assert "odi-final" not in public_ids


def test_admin_simulator_lifecycle_controls(client: TestClient, db_session: Session) -> None:
    ensure_demo_match_initialized(db_session)
    admin_token, _ = _create_user_and_token(
        client, db_session, name="Sim Admin", email="adm_sim@krikbuzz.live", role=UserRole.ADMIN
    )
    headers = {"Authorization": f"Bearer {admin_token}"}

    created = client.post(
        "/api/admin/matches",
        headers=headers,
        json={
            "id": "ctrl-match",
            "team_a": {"name": "Alpha XI", "short_name": "ALP"},
            "team_b": {"name": "Beta XI", "short_name": "BET"},
            "venue": "Test Arena",
            "match_format": "T20",
        },
    )
    assert created.status_code == 201

    # Pause/resume/stop cleanly manage simulator state.
    import app.simulator.manager as sim_mod

    orig_sf = demo_simulator._session_factory
    orig_interval = demo_simulator._interval_seconds
    from app.tests.conftest import TestingSessionLocal

    demo_simulator._session_factory = TestingSessionLocal
    demo_simulator._interval_seconds = 10.0
    try:
        start_res = client.post("/api/admin/matches/ctrl-match/start", headers=headers)
        assert start_res.status_code == 200
        assert start_res.json()["simulator_state"] == "running"

        pause_res = client.post("/api/admin/matches/ctrl-match/pause", headers=headers)
        assert pause_res.status_code == 200
        assert pause_res.json()["simulator_state"] == "paused"

        resume_res = client.post("/api/admin/matches/ctrl-match/resume", headers=headers)
        assert resume_res.status_code == 200
        assert resume_res.json()["simulator_state"] == "running"

        stop_res = client.post("/api/admin/matches/ctrl-match/stop", headers=headers)
        assert stop_res.status_code == 200
        assert stop_res.json()["simulator_state"] == "stopped"
    finally:
        demo_simulator._session_factory = orig_sf
        demo_simulator._interval_seconds = orig_interval
        _ = sim_mod


def test_admin_users_predictions_dashboard_and_analytics(
    client: TestClient, db_session: Session
) -> None:
    ensure_demo_match_initialized(db_session)
    admin_token, admin_id = _create_user_and_token(
        client, db_session, name="Boss Admin", email="boss@krikbuzz.live", role=UserRole.ADMIN
    )
    fan_token, fan_id = _create_user_and_token(
        client, db_session, name="Riya Sharma", email="riya@krikbuzz.live", role=UserRole.FAN
    )
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    fan_headers = {"Authorization": f"Bearer {fan_token}"}

    # Submit and score a prediction for over 0 (6 runs total -> 6-10 exact = 10 pts).
    assert (
        client.post(
            "/api/matches/demo/predictions",
            headers=fan_headers,
            json={"innings": 1, "over": 0, "bucket": "6-10"},
        ).status_code
        == 201
    )
    for _ in range(6):
        step_match_delivery(
            db_session,
            DEMO_MATCH_ID,
            delivery=DeliveryInput(batter="R", bowler="K", runs_batter=1),
        )

    # Dashboard
    dash = client.get("/api/admin/dashboard", headers=admin_headers).json()
    assert dash["total_users"] == 2
    assert dash["total_matches"] == 1
    assert dash["total_predictions"] == 1
    assert dash["scored_predictions"] == 1
    assert dash["total_prediction_points"] == 10

    # Users search/filter & no password hash leakage
    users = client.get("/api/admin/users?search=riya&role=fan", headers=admin_headers).json()
    assert users["total"] == 1
    assert users["users"][0]["total_points"] == 10
    assert "hashed_password" not in users["users"][0]

    # Self-deactivate / self-demote rejected -> 400
    assert (
        client.patch(
            f"/api/admin/users/{admin_id}/status",
            headers=admin_headers,
            json={"is_active": False},
        ).status_code
        == 400
    )
    assert (
        client.patch(
            f"/api/admin/users/{admin_id}/role",
            headers=admin_headers,
            json={"role": "fan"},
        ).status_code
        == 400
    )

    # Deactivate fan and promote/demote
    deact = client.patch(
        f"/api/admin/users/{fan_id}/status",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert deact.status_code == 200 and deact.json()["is_active"] is False

    # Prediction monitoring
    preds = client.get(
        f"/api/admin/predictions?match_id=demo&user_id={fan_id}&status=scored",
        headers=admin_headers,
    ).json()
    assert preds["summary"]["total"] == 1
    assert preds["summary"]["total_points_awarded"] == 10
    assert len(preds["predictions"]) == 1

    # Analytics + invalid date range check
    analytics = client.get("/api/admin/analytics?days=7", headers=admin_headers).json()
    assert analytics["days"] == 7
    assert len(analytics["user_registration_trends"]) == 7
    assert analytics["top_performing_users"][0]["display_name"] == "Riya Sharma"

    bad_range = client.get(
        "/api/admin/analytics?start_date=2026-12-30&end_date=2026-12-01",
        headers=admin_headers,
    )
    assert bad_range.status_code == 400
