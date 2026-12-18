from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[3]
ENV_FILE = PROJECT_ROOT / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "Smart Campus Waste Reporting & Management System"
    app_env: str = "development"
    api_prefix: str = "/api/v1"

    secret_key: str = Field(
        default="dev-only-insecure-secret-change-me-please-32-chars",
        min_length=16,
    )
    access_token_expire_minutes: int = 60
    jwt_algorithm: str = "HS256"
    jwt_issuer: str = "smart-campus-waste"
    jwt_audience: str = "smart-campus-waste-web"

    database_url: str = (
        "postgresql+psycopg://smartcampus:smartcampus@localhost:5433/smart_campus"
    )
    test_database_url: str = (
        "postgresql+psycopg://smartcampus:smartcampus@localhost:5433/smart_campus_test"
    )

    cors_origins: str = "http://localhost:8000,http://127.0.0.1:8000"
    cookie_secure: bool = False
    cookie_domain: str | None = None

    upload_dir: str = "uploads"
    max_upload_mb: int = 5
    max_attachments: int = 3
    max_request_mb: int = 20

    max_active_assignments_per_staff: int = 0
    login_rate_limit_attempts: int = 5
    login_rate_limit_window_seconds: int = 300

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def upload_path(self) -> Path:
        path = Path(self.upload_dir)
        if not path.is_absolute():
            path = PROJECT_ROOT / path
        return path.resolve()

    @property
    def frontend_path(self) -> Path:
        return PROJECT_ROOT / "frontend"

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
