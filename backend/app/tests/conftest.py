import os
from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("DATABASE_URL", "sqlite+pysqlite:///:memory:")
os.environ.setdefault("JWT_SECRET", "test-only-krikbuzz-live-secret-key-at-least-32-chars")
os.environ["GEMINI_API_KEY"] = ""
os.environ["BIGBALL_API_KEY"] = ""
os.environ["BIGBALL_ENABLED"] = "false"

from app.api.ws import set_ws_session_factory  # noqa: E402
from app.api.ws_chat import set_chat_ws_session_factory  # noqa: E402
from app.core.config import settings  # noqa: E402
from app.core.rate_limit import login_rate_limiter  # noqa: E402

# Prevent automated tests from hitting live Gemini or BigBall keys loaded from backend/.env.
settings.gemini_api_key = ""
settings.bigball_api_key = ""
settings.bigball_enabled = False
from app.database.session import SessionLocal, get_db  # noqa: E402
from app.main import create_application  # noqa: E402
from app.models import Base  # noqa: E402
from app.services.ask_match import ask_rate_limiter  # noqa: E402
from app.services.chat_service import chat_rate_limiter  # noqa: E402
from app.services.match_context import invalidate_match_context_cache  # noqa: E402

TEST_ENGINE = create_engine(
    "sqlite+pysqlite:///:memory:",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(
    bind=TEST_ENGINE,
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
    class_=Session,
)


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    Base.metadata.create_all(bind=TEST_ENGINE)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=TEST_ENGINE)


@pytest.fixture
def client(db_session: Session) -> Generator[TestClient, None, None]:
    login_rate_limiter.reset()
    application = create_application()

    def override_get_db() -> Generator[Session, None, None]:
        try:
            yield db_session
        finally:
            pass

    application.dependency_overrides[get_db] = override_get_db
    set_ws_session_factory(TestingSessionLocal)
    set_chat_ws_session_factory(TestingSessionLocal)
    chat_rate_limiter.reset()
    ask_rate_limiter.reset()
    invalidate_match_context_cache()
    try:
        with TestClient(application) as test_client:
            yield test_client
    finally:
        set_ws_session_factory(SessionLocal)
        set_chat_ws_session_factory(SessionLocal)
        chat_rate_limiter.reset()
        ask_rate_limiter.reset()
        invalidate_match_context_cache()
        application.dependency_overrides.clear()
        login_rate_limiter.reset()
