from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.errors import AppError
from app.database.base import Base
from app.main import create_application


def test_health_endpoint_returns_ok(client: TestClient) -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert "x-request-id" in response.headers


def test_versioned_health_endpoint_returns_ok(client: TestClient) -> None:
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_unknown_route_uses_centralized_error_format(client: TestClient) -> None:
    response = client.get("/api/does-not-exist")

    assert response.status_code == 404
    body = response.json()
    assert body["error"]["code"] == "http_404"
    assert "message" in body["error"]
    assert "request_id" in body["error"]


def test_app_error_handler_returns_structured_payload() -> None:
    test_app = create_application()

    @test_app.get("/api/_test-app-error")
    async def trigger_error() -> None:
        raise AppError(
            message="Simulated domain error",
            status_code=418,
            code="teapot_error",
        )

    with TestClient(test_app) as test_client:
        response = test_client.get("/api/_test-app-error")

    assert response.status_code == 418
    body = response.json()
    assert body["error"]["code"] == "teapot_error"
    assert body["error"]["message"] == "Simulated domain error"


def test_cors_origins_parsing() -> None:
    cfg = Settings(cors_origins="https://krikbuzz.live, http://localhost:5173 , ")
    assert cfg.cors_origin_list == ["https://krikbuzz.live", "http://localhost:5173"]


def test_declarative_base_metadata_initialized() -> None:
    assert Base.metadata is not None
    assert "pk" in Base.metadata.naming_convention
