import pytest
from pydantic import ValidationError

from clausebound.config import Settings


def test_a_deployment_needs_its_own_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.delenv("CLAUSEBOUND_SECRET", raising=False)
    with pytest.raises(ValidationError, match="CLAUSEBOUND_SECRET"):
        Settings(_env_file=None)
    monkeypatch.setenv("CLAUSEBOUND_SECRET", "a-real-one")
    assert Settings(_env_file=None).behind_proxy


@pytest.mark.parametrize("scheme", ["postgres", "postgresql"])
def test_hosted_database_addresses_use_the_async_driver(
    monkeypatch: pytest.MonkeyPatch, scheme: str
) -> None:
    monkeypatch.setenv("DATABASE_URL", f"{scheme}://user:pass@host/db")
    assert Settings(_env_file=None).database_url == "postgresql+psycopg://user:pass@host/db"
