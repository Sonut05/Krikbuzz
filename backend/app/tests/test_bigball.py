from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_password
from app.models import Match, User, UserRole
from app.services import bigball_service


def test_bigball_status_and_unconfigured_guard(client: TestClient, monkeypatch) -> None:
    monkeypatch.setattr(settings, "bigball_api_key", "")
    monkeypatch.setattr(settings, "bigball_enabled", False)
    bigball_service.clear_bigball_cache()

    status_res = client.get("/api/bigball/status")
    assert status_res.status_code == 200
    assert status_res.json()["configured"] is False
    assert status_res.json()["active"] is False

    matches_res = client.get("/api/bigball/matches")
    assert matches_res.status_code == 503
    assert "BIGBALL_API_KEY" in str(matches_res.json())


def test_bigball_matches_normalization_and_admin_import(
    client: TestClient, db_session: Session, monkeypatch
) -> None:
    monkeypatch.setattr(settings, "bigball_api_key", "bbs_test_key")
    monkeypatch.setattr(settings, "bigball_enabled", True)
    bigball_service.clear_bigball_cache()

    async def fake_request(path: str, *, params=None, cache_key=None):
        if path == "/v1/cricket/matches":
            return {
                "matches": [
                    {
                        "id": "ind-aus-101",
                        "title": "India vs Australia, 1st T20I",
                        "venue": "MCG, Melbourne",
                        "status": "live",
                        "format": "T20",
                        "home_team": {"id": "ind", "name": "India", "short_name": "IND"},
                        "away_team": {"id": "aus", "name": "Australia", "short_name": "AUS"},
                        "score": {"runs": 142, "wickets": 3, "overs": "15.2", "run_rate": 9.26},
                    }
                ]
            }
        if path == "/v1/cricket/matches/ind-aus-101":
            return {
                "id": "ind-aus-101",
                "title": "India vs Australia, 1st T20I",
                "venue": "MCG, Melbourne",
                "status": "live",
                "format": "T20",
                "home_team": {"id": "ind", "name": "India", "short_name": "IND"},
                "away_team": {"id": "aus", "name": "Australia", "short_name": "AUS"},
                "score": {"runs": 142, "wickets": 3, "overs": "15.2", "run_rate": 9.26},
            }
        return {"scorecard": {}}

    monkeypatch.setattr(bigball_service, "_request_bigball", fake_request)

    res = client.get("/api/bigball/matches?status=live")
    assert res.status_code == 200
    assert res.json()["date"] is not None
    items = res.json()["matches"]
    assert len(items) == 1
    assert items[0]["id"] == "ind-aus-101"
    assert items[0]["team_a"]["short_name"] == "IND"
    assert items[0]["score"] == 142
    assert items[0]["source"] == "bigball"

    # Unauthenticated import rejected -> 401
    assert client.post("/api/bigball/matches/ind-aus-101/import").status_code == 401

    # Admin import persists into local matches table
    admin = User(
        name="Admin",
        email="admin_bb@krikbuzz.live",
        hashed_password=hash_password("AdminPass123!"),
        role=UserRole.ADMIN,
        is_active=True,
    )
    db_session.add(admin)
    db_session.commit()
    token = client.post(
        "/api/auth/login",
        json={"email": "admin_bb@krikbuzz.live", "password": "AdminPass123!"},
    ).json()["token"]

    imp = client.post(
        "/api/bigball/matches/ind-aus-101/import",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert imp.status_code == 200
    assert imp.json()["local_match_id"] == "bb_ind-aus-101"
    assert db_session.get(Match, "bb_ind-aus-101") is not None
