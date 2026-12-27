from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, hash_password
from app.models import Base, User, UserRole


def _signup_fan(
    client: TestClient,
    *,
    name: str = "Sonu",
    email: str = "sonu@example.com",
    password: str = "SecurePassword123",
):
    return client.post(
        "/api/auth/signup",
        json={"name": name, "email": email, "password": password},
    )


def test_metadata_registers_auth_tables() -> None:
    assert "users" in Base.metadata.tables
    assert "revoked_tokens" in Base.metadata.tables


def test_successful_signup_normalizes_email_and_hashes_password(
    client: TestClient, db_session: Session
) -> None:
    response = _signup_fan(client, email="  SONU@Example.COM  ")

    assert response.status_code == 201
    body = response.json()
    assert "token" in body and isinstance(body["token"], str)
    assert body["user"]["name"] == "Sonu"
    assert body["user"]["email"] == "sonu@example.com"
    assert body["user"]["role"] == "fan"
    assert "hashed_password" not in body["user"]
    assert "password" not in body["user"]

    stored = db_session.query(User).filter(User.email == "sonu@example.com").one()
    assert stored.hashed_password != "SecurePassword123"
    assert stored.hashed_password.startswith("$argon2id$")
    assert stored.role == UserRole.FAN
    assert stored.is_active is True


def test_successful_login_returns_exact_contract(client: TestClient) -> None:
    signup_res = _signup_fan(client)
    assert signup_res.status_code == 201

    login_res = client.post(
        "/api/auth/login",
        json={"email": "SONU@example.com", "password": "SecurePassword123"},
    )

    assert login_res.status_code == 200
    body = login_res.json()
    assert set(body.keys()) == {"token", "user"}
    assert set(body["user"].keys()) == {"id", "name", "email", "role"}
    assert body["user"]["email"] == "sonu@example.com"
    assert body["user"]["role"] == "fan"


def test_duplicate_email_signup_rejected(client: TestClient) -> None:
    first = _signup_fan(client, email="sonu@example.com")
    assert first.status_code == 201

    duplicate = _signup_fan(client, email="Sonu@Example.com")
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "email_already_registered"


def test_incorrect_password_and_unknown_email_return_generic_401(client: TestClient) -> None:
    _signup_fan(client)

    wrong_pw = client.post(
        "/api/auth/login",
        json={"email": "sonu@example.com", "password": "WrongPassword99"},
    )
    unknown_user = client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "WrongPassword99"},
    )

    assert wrong_pw.status_code == 401
    assert unknown_user.status_code == 401
    assert wrong_pw.json()["error"]["message"] == unknown_user.json()["error"]["message"]


def test_invalid_email_rejected(client: TestClient) -> None:
    res = _signup_fan(client, email="not-an-email")
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "validation_error"


def test_weak_password_rejected(client: TestClient) -> None:
    for weak in ("short1A", "alllowercase123", "ALLUPPERCASE123", "NoDigitsHere"):
        res = _signup_fan(client, email="weak@example.com", password=weak)
        assert res.status_code == 422, f"Expected 422 for weak password {weak!r}"


def test_public_admin_registration_rejected(client: TestClient) -> None:
    res = client.post(
        "/api/auth/signup",
        json={
            "name": "Sneaky User",
            "email": "sneaky@example.com",
            "password": "SecurePassword123",
            "role": "admin",
        },
    )
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "validation_error"


def test_me_endpoint_and_logout_revocation(client: TestClient) -> None:
    signup_res = _signup_fan(client)
    token = signup_res.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    me_res = client.get("/api/auth/me", headers=headers)
    assert me_res.status_code == 200
    profile = me_res.json()
    assert profile["email"] == "sonu@example.com"
    assert profile["role"] == "fan"
    assert profile["is_active"] is True
    assert "hashed_password" not in profile

    logout_res = client.post("/api/auth/logout", headers=headers)
    assert logout_res.status_code == 200
    assert logout_res.json()["status"] == "ok"

    after_logout = client.get("/api/auth/me", headers=headers)
    assert after_logout.status_code == 401
    assert after_logout.json()["error"]["code"] == "token_revoked"


def test_expired_jwt_rejected(client: TestClient) -> None:
    user_id = _signup_fan(client).json()["user"]["id"]
    import uuid

    expired_token, _, _ = create_access_token(
        user_id=uuid.UUID(user_id),
        role=UserRole.FAN.value,
        expires_delta=timedelta(seconds=-10),
    )

    res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired_token}"})
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "token_expired"


def test_invalid_jwt_rejected(client: TestClient) -> None:
    res = client.get(
        "/api/auth/me",
        headers={"Authorization": "Bearer totally.invalid.token"},
    )
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "invalid_token"


def test_fan_and_admin_rbac_enforcement(client: TestClient, db_session: Session) -> None:
    fan_token = _signup_fan(client).json()["token"]
    fan_headers = {"Authorization": f"Bearer {fan_token}"}

    assert client.get("/api/fan/access", headers=fan_headers).status_code == 200
    assert client.get("/api/admin/status", headers=fan_headers).status_code == 403
    assert client.get("/api/admin/status").status_code == 401

    admin_user = User(
        name="Stadium Admin",
        email="admin@krikbuzz.live",
        hashed_password=hash_password("AdminStrongPass123"),
        role=UserRole.ADMIN,
        is_active=True,
    )
    db_session.add(admin_user)
    db_session.commit()

    admin_login = client.post(
        "/api/auth/login",
        json={"email": "admin@krikbuzz.live", "password": "AdminStrongPass123"},
    )
    assert admin_login.status_code == 200
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['token']}"}

    assert client.get("/api/fan/access", headers=admin_headers).status_code == 200
    admin_res = client.get("/api/admin/status", headers=admin_headers)
    assert admin_res.status_code == 200
    assert admin_res.json()["role"] == "admin"


def test_login_rate_limiting_triggers_429(client: TestClient) -> None:
    _signup_fan(client)
    limit = settings.login_rate_limit_attempts

    for _ in range(limit):
        res = client.post(
            "/api/auth/login",
            json={"email": "sonu@example.com", "password": "WrongPassword1"},
        )
        assert res.status_code == 401

    blocked = client.post(
        "/api/auth/login",
        json={"email": "sonu@example.com", "password": "WrongPassword1"},
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "rate_limit_exceeded"
