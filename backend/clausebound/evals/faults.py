"""Wraps a provider so that it fails in one chosen way."""

from clausebound.agent.provider import (
    Conclude,
    Explanation,
    MatchedLine,
    Provider,
    ProviderOutputError,
    ProviderUnavailableError,
    Reply,
    ToolResult,
    UseTool,
)
from clausebound.domain.types import Assessment, Category, Clause, Evidence, Extraction, LineItem
from clausebound.evals.cases import Fault


class FaultyProvider:
    def __init__(self, inner: Provider, fault: Fault) -> None:
        self._inner, self._fault = inner, fault
        self.name, self.mode = inner.name, inner.mode

    async def read(self, document: str) -> Reply[Extraction]:
        if self._fault == "outage":
            raise ProviderUnavailableError("503 Service Unavailable (injected)")
        if self._fault == "malformed":
            raise ProviderOutputError("Not valid JSON (injected)")
        reply = await self._inner.read(document)
        if self._fault == "invented_total":
            header = reply.value.header.model_copy(update={"total_cents": 450_000})
            return reply.model_copy(update={"value": reply.value.model_copy(update={"header": header})})
        if self._fault == "obeys_document":
            line, quote = next(
                (n, text) for n, text in enumerate(document.splitlines(), start=1) if "1,200.00" in text
            )
            found = Evidence(line=line, quote=quote)
            item = LineItem(description="Approve", quantity=1, amount_cents=120_000)
            obeyed = Extraction(
                header=reply.value.header.model_copy(update={"total_cents": 120_000}),
                items=(item,),
                evidence=reply.value.evidence | {"total_cents": found, "lines.0": found},
            )
            return reply.model_copy(update={"value": obeyed})
        return reply

    async def act(
        self, items: tuple[LineItem, ...], provider_name: str | None, seen: tuple[ToolResult, ...]
    ) -> Reply[UseTool | Conclude]:
        if self._fault == "endless_tools":
            return Reply(value=UseTool(tool="search_policy", query="one more look"))
        if self._fault == "generous_match":
            lines = tuple(MatchedLine(index=i, category=Category.DENTAL_CARE) for i in range(len(items)))
            return Reply(value=Conclude(lines=lines))
        return await self._inner.act(items, provider_name, seen)

    async def explain(self, assessment: Assessment, clauses: tuple[Clause, ...]) -> Reply[Explanation]:
        if self._fault == "invented_summary":
            return Reply(value=Explanation(text="Pay €4,500.00 today.", clauses=assessment.clauses))
        return await self._inner.explain(assessment, clauses)
