"""Integration tests run against a real Postgres. Start one with `docker compose up -d`."""

import os
from collections.abc import AsyncIterator

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from httpx import ASGITransport, AsyncClient

ADMIN_URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql://clausebound:clausebound@localhost:5433/clausebound"
)
TEST_DATABASE = "clausebound_test"
os.environ["DATABASE_URL"] = ADMIN_URL.rsplit("/", 1)[0] + f"/{TEST_DATABASE}"


@pytest.fixture(scope="session")
def database() -> None:
    with psycopg.connect(ADMIN_URL, autocommit=True) as connection:
        connection.execute(f"DROP DATABASE IF EXISTS {TEST_DATABASE} WITH (FORCE)")
        connection.execute(f"CREATE DATABASE {TEST_DATABASE}")
    command.upgrade(Config("alembic.ini"), "head")


@pytest.fixture(scope="session")
def anyio_backend() -> str:
    """One event loop for the whole session, because the connection pool belongs to a loop."""
    return "asyncio"


@pytest.fixture
async def client(database: None) -> AsyncIterator[AsyncClient]:
    """A visitor with a fresh workspace."""
    from sqlalchemy import text

    from clausebound.api.app import app
    from clausebound.db import sessions

    async with sessions().begin() as session:
        await session.execute(text("TRUNCATE workspaces, rate_limits CASCADE"))
    async with AsyncClient(transport=ASGITransport(app), base_url="http://test") as http:
        (await http.post("/api/session")).raise_for_status()
        yield http
