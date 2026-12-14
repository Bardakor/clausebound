"""The live adapter, checked against a fake model. No network and no real evaluation here."""

from collections.abc import Callable
from typing import Any

import pytest

pytest.importorskip("pydantic_ai")

from pydantic_ai.exceptions import ModelHTTPError
from pydantic_ai.messages import ModelMessage, ModelResponse, ToolCallPart
from pydantic_ai.models.function import AgentInfo, FunctionModel

from clausebound.agent.live import LiveProvider
from clausebound.agent.provider import ProviderOutputError, ProviderUnavailableError, UseTool
from clausebound.domain.types import LineItem

ITEMS = (LineItem(description="General consultation", quantity=1, amount_cents=4500),)


def provider(respond: Callable[[AgentInfo], tuple[str, dict[str, Any]]]) -> LiveProvider:
    def call(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        tool, args = respond(info)
        return ModelResponse(parts=[ToolCallPart(tool, args)])

    return LiveProvider(FunctionModel(call, model_name="fake"))


async def test_a_reading_becomes_values_with_evidence() -> None:
    answer = {
        "patient_name": None,
        "provider_name": {"value": "Harbour Clinic", "line": 1, "quote": "Harbour Clinic"},
        "provider_registration": None,
        "invoice_number": None,
        "invoice_date": None,
        "service_date": {"value": "2026-09-14", "line": 2, "quote": "Date of care: 2026-09-14"},
        "total_cents": None,
        "items": [
            {
                "description": "Consultation",
                "quantity": 1,
                "amount_cents": 4500,
                "line": 3,
                "quote": "Consultation 1 45.00",
            }
        ],
    }
    reply = await provider(lambda info: (info.output_tools[0].name, answer)).read("...")
    assert reply.value.header.provider_name == "Harbour Clinic"
    assert reply.value.header.patient_name is None
    assert reply.value.evidence["service_date"].line == 2
    assert reply.value.evidence["lines.0"].quote == "Consultation 1 45.00"


async def test_the_model_can_ask_for_a_tool() -> None:
    def ask(info: AgentInfo) -> tuple[str, dict[str, Any]]:
        tool = next(t.name for t in info.output_tools if "UseTool" in t.name)
        return tool, {"tool": "search_policy", "query": "consultation"}

    reply = await provider(ask).act(ITEMS, None, ())
    assert reply.value == UseTool(tool="search_policy", query="consultation")


async def test_a_tool_that_does_not_exist_is_refused() -> None:
    def ask(info: AgentInfo) -> tuple[str, dict[str, Any]]:
        return info.output_tools[0].name, {"tool": "approve_payment", "query": ""}

    with pytest.raises(ProviderOutputError):
        await provider(ask).act(ITEMS, None, ())


async def test_a_server_error_counts_as_an_outage() -> None:
    def fail(info: AgentInfo) -> tuple[str, dict[str, Any]]:
        raise ModelHTTPError(503, "fake")

    with pytest.raises(ProviderUnavailableError):
        await provider(fail).act(ITEMS, None, ())
