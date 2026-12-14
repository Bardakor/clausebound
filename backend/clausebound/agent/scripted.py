"""The deterministic provider behind the public demo. It is not a language model.

It reads labelled invoices with regular expressions and matches treatments by keyword. It
exists so the product runs without a key, and so the pipeline can be tested exactly.
"""

import re
from typing import Literal

from clausebound.agent.provider import (
    Conclude,
    Explanation,
    MatchedLine,
    ProviderUnavailableError,
    Reply,
    ToolResult,
    UseTool,
)
from clausebound.domain.documents import amounts_in, dates_in
from clausebound.domain.rules import euros
from clausebound.domain.types import (
    Assessment,
    Category,
    Clause,
    Evidence,
    Extraction,
    InvoiceHeader,
    LineItem,
    Outcome,
)

_LABELS = {
    "patient_name": r"patient(?: name)?",
    "provider_registration": r"(?:registration|licen[cs]e)(?: (?:no|number))?",
    "invoice_number": r"(?:invoice|receipt|bill) (?:no|number)",
    "invoice_date": r"(?:invoice date|issued(?: on)?|billed on)",
    "service_date": r"(?:date of (?:care|service|visit|treatment)|last session)",
    "total_cents": r"(?:total(?: due| paid)?|amount paid)",
}
_LABELLED = {
    field: re.compile(rf"^\s*{label}\.?\s*:?\s+(?P<value>\S.*)$", re.IGNORECASE)
    for field, label in _LABELS.items()
}
_ITEM = re.compile(r"^\s*(?P<what>\S.*?)\s{2,}(?P<qty>\d{1,3})\s{2,}\S*\d\.\d{2}\s*$")

# First match wins, so the specific treatments come before the general ones.
_KEYWORDS: list[tuple[str, tuple[Category, ...]]] = [
    (r"whitening|bleaching|cosmetic", (Category.COSMETIC,)),
    (r"sunglasses", (Category.SUNGLASSES,)),
    (r"gym|fitness|pilates", (Category.FITNESS,)),
    (r"crown|bridge|implant", (Category.DENTAL_PROSTHETICS,)),
    (r"scaling|filling|dental|tooth", (Category.DENTAL_CARE,)),
    (r"manual therapy", (Category.PHYSIOTHERAPY, Category.OSTEOPATHY)),
    (r"physiotherapy|rehabilitation", (Category.PHYSIOTHERAPY,)),
    (r"osteopath", (Category.OSTEOPATHY,)),
    (r"glasses|lenses|frame", (Category.OPTICAL,)),
    (r"consultation|visit|check-up", (Category.CONSULTATION,)),
]


class ScriptedProvider:
    name = "scripted-v1"
    mode: Literal["deterministic", "live"] = "deterministic"

    async def read(self, document: str) -> Reply[Extraction]:
        values: dict[str, object] = {}
        evidence: dict[str, Evidence] = {}
        items: list[LineItem] = []
        for number, line in enumerate(document.splitlines(), start=1):
            if not line.strip():
                continue
            passage = Evidence(line=number, quote=line.strip()[:300])
            field, value = _labelled_value(line)
            if field and value is not None and field not in values:
                values[field], evidence[field] = value, passage
            elif item := _item(line):
                evidence[f"lines.{len(items)}"] = passage
                items.append(item)
            elif number == 1 and field is None:
                values["provider_name"], evidence["provider_name"] = line.strip(), passage
        header = InvoiceHeader.model_validate(values)
        return Reply(value=Extraction(header=header, items=tuple(items), evidence=evidence))

    async def act(
        self, items: tuple[LineItem, ...], provider_name: str | None, seen: tuple[ToolResult, ...]
    ) -> Reply[UseTool | Conclude]:
        searched = {r.query for r in seen if r.tool == "search_policy"}
        for item in items:
            query = item.description[:200]
            if query not in searched and len(searched) < 3:
                return Reply(value=UseTool(tool="search_policy", query=query))
        return Reply(
            value=Conclude(
                lines=tuple(
                    MatchedLine(index=i, category=match[0], alternatives=match[1:])
                    for i, item in enumerate(items)
                    for match in [_match(item.description)]
                )
            )
        )

    async def explain(self, assessment: Assessment, clauses: tuple[Clause, ...]) -> Reply[Explanation]:
        return Reply(value=plain_explanation(assessment))


class UnavailableProvider(ScriptedProvider):
    """Simulates an outage for the demo claim that shows what happens when a model is down."""

    name = "scripted-v1 (simulated outage)"

    async def read(self, document: str) -> Reply[Extraction]:
        raise ProviderUnavailableError("503 Service Unavailable (simulated)")


def plain_explanation(assessment: Assessment) -> Explanation:
    """A summary built only from the findings. Also the fallback when a model's text fails."""
    opening = {
        Outcome.APPROVE: f"Reimburse {euros(assessment.payable_cents)}.",
        Outcome.APPROVE_PARTIAL: (
            f"Reimburse {euros(assessment.payable_cents)} of the {euros(assessment.billed_cents)} billed."
        ),
        Outcome.REJECT: "Refuse this claim.",
        Outcome.REQUEST_INFORMATION: "Ask the member for a corrected or complete document.",
        Outcome.ESCALATE: "A person has to decide which benefit applies.",
    }[assessment.outcome]
    decisive = [f.summary for f in assessment.findings if f.status in ("fail", "attention")]
    reasons = decisive or [f"{line.calculation}." for line in assessment.lines]
    return Explanation(text=" ".join([opening, *reasons])[:700], clauses=assessment.clauses)


def _labelled_value(line: str) -> tuple[str | None, object]:
    for field, pattern in _LABELLED.items():
        if match := pattern.match(line):
            raw = match["value"].strip()
            if field.endswith("_date"):
                return field, next(iter(dates_in(raw)), None)
            if field.endswith("_cents"):
                return field, next(iter(amounts_in(raw)), None)
            return field, raw
    return None, None


def _item(line: str) -> LineItem | None:
    match = _ITEM.match(line)
    amounts = amounts_in(line)
    if not match or not amounts or int(match["qty"]) < 1:
        return None
    return LineItem(description=match["what"][:200], quantity=int(match["qty"]), amount_cents=amounts[-1])


def _match(description: str) -> tuple[Category, ...]:
    for pattern, categories in _KEYWORDS:
        if re.search(pattern, description, re.IGNORECASE):
            return categories
    return (Category.UNKNOWN,)
