"""What another site, a huge body or a crowd can do to the API. Runs against a real Postgres."""

import asyncio
import io
import logging
from uuid import uuid4

import pytest
from fastapi.routing import APIRoute
from httpx import ASGITransport, AsyncClient
from sqlalchemy.exc import IntegrityError

from clausebound.api.app import app
from clausebound.logs import JsonFormatter
from clausebound.services.limits import visitor_key

POSTS = [r.path for r in app.routes if isinstance(r, APIRoute) and r.methods and "POST" in r.methods]


@pytest.fixture
async def stranger() -> AsyncClient:
    return AsyncClient(transport=ASGITransport(app), base_url="http://demo.test")


@pytest.mark.parametrize("path", POSTS)
class TestEveryWrite:
    async def test_another_site_cannot_send_it(self, stranger: AsyncClient, path: str) -> None:
        url = path.replace("{reference}", "CLM-2041")
        for headers in (
            {"Sec-Fetch-Site": "cross-site"},
            {"Sec-Fetch-Site": "same-site"},
            {"Origin": "https://elsewhere.test"},
            {"Origin": "null"},
        ):
            response = await stranger.post(url, headers=headers)
            assert (response.status_code, response.json()["error"]["code"]) == (403, "cross_site")

    async def test_a_huge_body_is_never_parsed(self, stranger: AsyncClient, path: str) -> None:
        url = path.replace("{reference}", "CLM-2041")
        response = await stranger.post(url, content=b"x" * 200_000)
        assert (response.status_code, response.json()["error"]["code"]) == (413, "too_large")


async def test_the_site_itself_can_write(client: AsyncClient) -> None:
    for headers in ({"Sec-Fetch-Site": "same-origin"}, {"Origin": "http://test"}, {}):
        assert (await client.post("/api/try", json={"order": ""}, headers=headers)).status_code == 200


async def test_the_longest_invoice_still_fits(client: AsyncClient) -> None:
    body = {"member_id": "M-1001", "invoice_text": "\U0001f600" * 20_000}
    assert (await client.post("/api/claims", json=body)).status_code == 201


def test_one_connection_is_one_visitor() -> None:
    assert visitor_key("2001:db8:1:2::1") == visitor_key("2001:db8:1:2:ffff::9")
    assert visitor_key("2001:db8:1:2::1") != visitor_key("2001:db8:1:3::1")
    assert visitor_key("::ffff:203.0.113.4") == visitor_key("203.0.113.4")
    assert visitor_key("203.0.113.4") != visitor_key("203.0.113.5")


async def test_a_request_that_fails_later_still_counts(client: AsyncClient) -> None:
    body = {"member_id": "nobody", "invoice_text": "An invoice for a member who does not exist"}
    codes = [(await client.post("/api/claims", json=body)).status_code for _ in range(31)]
    assert codes == [422] * 30 + [429]


async def test_claims_added_at_once_get_their_own_reference(client: AsyncClient) -> None:
    body = {"member_id": "M-1001", "invoice_text": "General consultation, forty-five euros"}
    responses = await asyncio.gather(*(client.post("/api/claims", json=body) for _ in range(8)))
    assert [r.status_code for r in responses] == [201] * 8
    assert len({r.json()["reference"] for r in responses}) == 8


async def test_a_list_reads_one_result_for_each_claim(client: AsyncClient) -> None:
    from sqlalchemy import select

    from clausebound.db import Workspace, sessions
    from clausebound.services.claims import list_claims

    for _ in range(3):
        await client.post("/api/claims/CLM-2041/runs", json={}, headers={"Idempotency-Key": uuid4().hex})
    async with sessions()() as session:
        workspace = await session.scalar(select(Workspace.id))
        assert workspace is not None
        claims = await list_claims(session, workspace)
    assert max(len(claim.runs) for claim in claims) == 1
    assert next(c for c in claims if c.reference == "CLM-2041").runs[0].number == 3


def test_a_logged_failure_quotes_nothing() -> None:
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter())
    logger = logging.Logger("test")
    logger.addHandler(handler)
    workspace = uuid4().hex
    try:
        raise IntegrityError("insert", {}, Exception(f"Key (workspace_id)=({workspace}) already exists"))
    except IntegrityError:
        logger.exception("request failed")
    assert "IntegrityError" in stream.getvalue()
    assert "test_guard.py" in stream.getvalue()
    assert workspace not in stream.getvalue()
