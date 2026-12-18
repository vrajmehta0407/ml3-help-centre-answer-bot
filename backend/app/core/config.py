from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    """Application configuration loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Hearth Fibre Help Centre Answer Bot"
    app_env: str = "development"
    debug: bool = True
    api_v1_prefix: str = "/api/v1"

    database_url: str = Field(
        default=f"sqlite:///{(BASE_DIR / 'data' / 'help_centre.db').as_posix()}"
    )
    articles_dir: Path = Field(default=BASE_DIR / "articles")
    questions_csv: Path = Field(default=BASE_DIR / "questions.csv")
    answers_csv: Path = Field(default=BASE_DIR / "answers.csv")

    jwt_secret: str = "dev-secret-change-me-in-production"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 480

    admin_email: str = "admin@hearthfibre.local"
    admin_password: str = "admin-demo-pass"
    customer_email: str = "customer@hearthfibre.local"
    customer_password: str = "customer-demo-pass"

    llm_provider: str = "grounded_local"
    llm_timeout_seconds: float = 20.0
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "llama3.1:8b"
    openai_base_url: str = "https://api.openai.com/v1"
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"

    retrieval_top_k: int = 6
    min_evidence_score: float = 0.22
    stale_age_days: int = 548
    prompt_version: str = "v1.0.0"
    dataset_version: str = "hearth-40-v1"
    rate_limit_per_minute: int = 120
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
        ]
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
