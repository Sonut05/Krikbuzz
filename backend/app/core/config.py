from functools import lru_cache
from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "Krikbuzz Live API"
    app_env: Literal["development", "staging", "production", "test"] = "development"
    debug: bool = False
    api_v1_prefix: str = "/api/v1"
    log_level: str = "INFO"

    database_url: str = (
        "postgresql+psycopg://krikbuzz:krikbuzz@localhost:5432/krikbuzz_live"
    )
    db_echo: bool = False
    db_pool_size: int = 5
    db_max_overflow: int = 10

    jwt_secret: str = "dev-only-change-me-krikbuzz-live-jwt-secret-key-min32"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60
    jwt_issuer: str = "krikbuzz-live"

    login_rate_limit_attempts: int = 5
    login_rate_limit_window_seconds: int = 60

    demo_simulator_enabled: bool = True
    demo_simulator_interval_seconds: float = 3.0

    ws_client_queue_size: int = 128
    ws_send_timeout_seconds: float = 2.0
    ws_heartbeat_seconds: float = 25.0
    ws_replay_batch_size: int = 200

    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.1-flash-lite"
    gemini_timeout_seconds: float = 5.0

    ai_commentary_enabled: bool = True
    ai_ask_rate_limit_per_min: int = 12
    ai_context_cache_ttl_seconds: float = 3.0

    bigball_enabled: bool = False
    bigball_api_key: str = ""
    bigball_api_base_url: str = "https://api.bigballsdata.com"
    bigball_timeout_seconds: float = 8.0
    bigball_cache_ttl_seconds: float = 15.0

    chat_max_message_length: int = 500
    chat_rate_limit_messages: int = 8
    chat_rate_limit_window_seconds: int = 10
    chat_mute_duration_minutes: int = 15
    chat_warnings_before_mute: int = 2
    moderation_block_confidence: float = 0.75
    moderation_flag_threshold: float = 0.45

    redis_url: str = "redis://localhost:6379/0"

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    @field_validator("database_url")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        url = value.strip()
        if url.startswith("postgres://"):
            return "postgresql+psycopg://" + url[len("postgres://"):]
        if url.startswith("postgresql://"):
            return "postgresql+psycopg://" + url[len("postgresql://"):]
        return url

    @field_validator("log_level")
    @classmethod
    def normalize_log_level(cls, value: str) -> str:
        return value.upper().strip()

    @field_validator("jwt_expire_minutes")
    @classmethod
    def validate_jwt_expire_minutes(cls, value: int) -> int:
        if value < 1 or value > 43_200:
            raise ValueError("JWT_EXPIRE_MINUTES must be between 1 and 43200.")
        return value

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [item.strip() for item in self.cors_origins.split(",") if item.strip()]
        return origins or ["http://localhost:5173"]

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()


settings = get_settings()
