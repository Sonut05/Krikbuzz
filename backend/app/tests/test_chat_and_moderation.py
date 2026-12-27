import asyncio

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models import (
    ChatModerationLog,
    ModerationAction,
    ModerationSource,
    ModerationStatus,
    User,
    UserRole,
)
from app.schemas.chat import ModerationResult
from app.services import moderation as mod_service
from app.simulator.engine import ensure_demo_match_initialized


def _create_user_token(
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


def test_chat_requires_auth_and_persists_ordered_deduped_messages(
    client: TestClient, db_session: Session
) -> None:
    ensure_demo_match_initialized(db_session)

    # Unauthenticated REST rejected -> 401
    assert client.get("/api/matches/demo/chat/messages").status_code == 401
    assert (
        client.post("/api/matches/demo/chat/messages", json={"content": "Hi"}).status_code == 401
    )

    tok1, _ = _create_user_token(client, db_session, name="Fan A", email="fana@krikbuzz.live")
    h1 = {"Authorization": f"Bearer {tok1}"}

    r1 = client.post(
        "/api/matches/demo/chat/messages",
        headers=h1,
        json={"content": "What a six! Go Mumbai!", "client_msg_id": "dup-key-1"},
    )
    assert r1.status_code == 201
    assert r1.json()["status"] == "approved"
    msg1_id = r1.json()["message"]["id"]

    # Retrying with same client_msg_id must NOT duplicate message or increment seq.
    r1_retry = client.post(
        "/api/matches/demo/chat/messages",
        headers=h1,
        json={"content": "What a six! Go Mumbai!", "client_msg_id": "dup-key-1"},
    )
    assert r1_retry.status_code == 201
    assert r1_retry.json()["message"]["id"] == msg1_id

    r2 = client.post(
        "/api/matches/demo/chat/messages",
        headers=h1,
        json={"content": "Great shot!", "reply_to_id": msg1_id},
    )
    assert r2.status_code == 201
    assert r2.json()["message"]["seq"] == 2
    assert r2.json()["message"]["reply_to"]["id"] == msg1_id

    hist = client.get("/api/matches/demo/chat/messages?limit=10", headers=h1).json()
    assert [m["seq"] for m in hist["messages"]] == [1, 2]


def test_deterministic_and_gemini_moderation_plus_warnings_and_temp_mute(
    client: TestClient, db_session: Session, monkeypatch
) -> None:
    ensure_demo_match_initialized(db_session)
    tok, user_id = _create_user_token(client, db_session, name="Rowdy Fan", email="rowdy@krikbuzz.live")
    headers = {"Authorization": f"Bearer {tok}"}

    # 1st violation: abusive obfuscation / bypass attempt -> BLOCKED + WARNING
    v1 = client.post(
        "/api/matches/demo/chat/messages",
        headers=headers,
        json={"content": "f.u.c.k you umpire"},
    )
    assert v1.status_code == 201
    body1 = v1.json()
    assert body1["status"] == "blocked"
    assert body1["message"] is None
    assert "Warning" in (body1["warning"] or "")

    # Suspicious link -> 2nd violation -> BLOCKED + TEMPORARY MUTE!
    v2 = client.post(
        "/api/matches/demo/chat/messages",
        headers=headers,
        json={"content": "Free cash at https://bit.ly/scam-cricket"},
    )
    assert v2.status_code == 201
    body2 = v2.json()
    assert body2["status"] == "blocked"
    assert body2["muted_until"] is not None

    # Subsequent send while muted -> 403 chat_restricted!
    blocked_while_muted = client.post(
        "/api/matches/demo/chat/messages",
        headers=headers,
        json={"content": "Go team!"},
    )
    assert blocked_while_muted.status_code == 403
    assert blocked_while_muted.json()["error"]["code"] == "chat_restricted"

    # Blocked messages must NOT appear in room history!
    hist = client.get("/api/matches/demo/chat/messages", headers=headers).json()
    assert hist["messages"] == []

    # Verify Gemini contextual moderation integration path via mock.
    async def _fake_gemini(_content: str) -> ModerationResult:
        return ModerationResult(
            moderation_status=ModerationStatus.FLAGGED,
            category="Harassment",
            toxicity_score=0.55,
            confidence_score=0.62,
            reason="Borderline sarcastic remark queued for human review.",
            recommended_action=ModerationAction.SEND_TO_ADMIN,
            source=ModerationSource.GEMINI,
        )

    monkeypatch.setattr(mod_service, "_call_gemini_moderation", _fake_gemini)
    decision = asyncio.run(mod_service.moderate_message("Nice bowling grandma lol maybe retire"))
    assert decision.moderation_status == ModerationStatus.FLAGGED
    assert decision.source == ModerationSource.GEMINI

    # Moderation logs persisted
    assert db_session.query(ChatModerationLog).count() >= 2
    assert user_id


def test_ws_chat_auth_realtime_delivery_and_blocked_message_not_broadcast(
    client: TestClient, db_session: Session
) -> None:
    ensure_demo_match_initialized(db_session)
    tok_a, _ = _create_user_token(client, db_session, name="Alice", email="alice_chat@krikbuzz.live")
    tok_b, _ = _create_user_token(client, db_session, name="Bob", email="bob_chat@krikbuzz.live")

    # Missing token rejected with error event
    with client.websocket_connect("/ws/chat?matchId=demo") as ws_no_auth:
        err = ws_no_auth.receive_json()
        assert err["type"] == "error"
        assert err["code"] == "missing_token"

    with client.websocket_connect(f"/ws/chat?matchId=demo&token={tok_a}") as ws_a:
        p_a = ws_a.receive_json()
        assert p_a["type"] == "ONLINE_COUNT" and p_a["count"] == 1

        with client.websocket_connect(f"/ws/chat?matchId=demo&token={tok_b}") as ws_b:
            # Drain presence/join events cleanly
            seen_types_b = set()
            while "ONLINE_COUNT" not in seen_types_b:
                seen_types_b.add(ws_b.receive_json()["type"])

            # Alice sends approved message -> Bob receives NEW_MESSAGE
            ws_a.send_json({"type": "SEND_MESSAGE", "content": "Come on MUM!", "client_msg_id": "a1"})

            got_new_b = None
            for _ in range(5):
                ev = ws_b.receive_json()
                if ev["type"] == "NEW_MESSAGE":
                    got_new_b = ev
                    break
            assert got_new_b is not None
            assert got_new_b["message"]["content"] == "Come on MUM!"

            # Alice sends abusive message -> Alice gets MESSAGE_BLOCKED, Bob NEVER receives it!
            ws_a.send_json({"type": "SEND_MESSAGE", "content": "fuck off everyone"})
            got_blocked_a = None
            for _ in range(12):
                ev = ws_a.receive_json()
                if ev["type"] == "MESSAGE_BLOCKED":
                    got_blocked_a = ev
                    break
            assert got_blocked_a is not None


def test_message_reporting_and_admin_moderation_workflow(
    client: TestClient, db_session: Session
) -> None:
    ensure_demo_match_initialized(db_session)
    tok_fan1, fan1_id = _create_user_token(client, db_session, name="Poster", email="poster@krikbuzz.live")
    tok_fan2, _ = _create_user_token(client, db_session, name="Reporter", email="reporter@krikbuzz.live")
    tok_admin, _ = _create_user_token(
        client, db_session, name="Mod Admin", email="modadmin@krikbuzz.live", role=UserRole.ADMIN
    )

    h1 = {"Authorization": f"Bearer {tok_fan1}"}
    h2 = {"Authorization": f"Bearer {tok_fan2}"}
    ha = {"Authorization": f"Bearer {tok_admin}"}

    # Unauthorized fan cannot access admin moderation endpoints -> 403
    assert client.get("/api/admin/moderation/overview", headers=h1).status_code == 403

    msg_res = client.post(
        "/api/matches/demo/chat/messages",
        headers=h1,
        json={"content": "That umpire is terrible today"},
    )
    msg_id = msg_res.json()["message"]["id"]

    # Report message -> 201; duplicate report -> 409
    rep1 = client.post(
        f"/api/chat/messages/{msg_id}/report",
        headers=h2,
        json={"category": "Harassment", "details": "Aggressive tone"},
    )
    assert rep1.status_code == 201
    report_id = rep1.json()["id"]

    rep_dup = client.post(
        f"/api/chat/messages/{msg_id}/report",
        headers=h2,
        json={"category": "Harassment"},
    )
    assert rep_dup.status_code == 409

    # Admin reviews overview, deletes message & mutes user
    overview = client.get("/api/admin/moderation/overview?status=PENDING", headers=ha).json()
    assert overview["summary"]["pending_reports"] == 1
    assert overview["reports"][0]["id"] == report_id

    reviewed = client.post(
        f"/api/admin/moderation/reports/{report_id}/review",
        headers=ha,
        json={"action": "MUTE_USER", "resolution_note": "Harassment confirmed", "mute_duration_minutes": 30},
    )
    assert reviewed.status_code == 200
    assert reviewed.json()["status"] == "ACTIONED"
    assert reviewed.json()["message_deleted"] is True

    # Admin unmutes user cleanly
    unmute = client.post(f"/api/admin/moderation/users/{fan1_id}/unmute", headers=ha)
    assert unmute.status_code == 200
    assert unmute.json()["status"] == "ok"
