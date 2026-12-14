"""Settings, read once from the environment. See .env.example."""

from functools import cache
from typing import Literal, Self

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_LOCAL_SECRET = SecretStr("local-development-only")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="CLAUSEBOUND_", env_file=".env", extra="ignore")

    database_url: str = Field(
        default="postgresql+psycopg://clausebound:clausebound@localhost:5433/clausebound",
        validation_alias="DATABASE_URL",
    )
    # Keys the hash of visitor addresses used for rate limiting. Addresses are never stored.
    secret: SecretStr = _LOCAL_SECRET
    # Set on Vercel, where the platform sets the forwarding header itself.
    behind_proxy: bool = Field(default=False, validation_alias="VERCEL")

    sessions_per_hour: int = Field(default=20, ge=1)

    provider: Literal["scripted", "live"] = "scripted"
    live_model: str = "anthropic/claude-haiku-5.5"
    live_api_key: SecretStr | None = None
    # A hard stop on paid calls, whatever the traffic.
    live_runs_per_day: int = Field(default=50, ge=0)

    @model_validator(mode="after")
    def refuse_the_local_secret_in_production(self) -> Self:
        if self.behind_proxy and self.secret == _LOCAL_SECRET:
            raise ValueError("Set CLAUSEBOUND_SECRET before deploying.")
        return self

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
