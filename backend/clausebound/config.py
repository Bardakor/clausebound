"""Settings, read once from the environment. See .env.example."""

from functools import cache
from typing import Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="CLAUSEBOUND_", env_file=".env", extra="ignore")

    database_url: str = Field(
        default="postgresql+psycopg://clausebound:clausebound@localhost:5433/clausebound",
        validation_alias="DATABASE_URL",
    )
    # Keys the hash of visitor addresses used for rate limiting. Addresses are never stored.
    secret: SecretStr = SecretStr("local-development-only")
    # Set on Vercel, where the platform sets the forwarding header itself.
    behind_proxy: bool = Field(default=False, validation_alias="VERCEL")

    provider: Literal["scripted", "live"] = "scripted"
    live_model: str = "anthropic/claude-haiku-5.5"
    live_api_key: SecretStr | None = None
    # A hard stop on paid calls, whatever the traffic.
    live_runs_per_day: int = Field(default=50, ge=0)

    @field_validator("database_url")
    @classmethod
    def use_psycopg(cls, value: str) -> str:
        """Hosting providers hand out postgres:// URLs, which SQLAlchemy maps to another driver."""
        for prefix in ("postgres://", "postgresql://"):
            if value.startswith(prefix):
                return "postgresql+psycopg://" + value.removeprefix(prefix)
        return value


@cache
def settings() -> Settings:
    return Settings()
