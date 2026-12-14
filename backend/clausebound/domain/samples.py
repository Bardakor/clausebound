"""The synthetic members and claims shipped with the project.

They seed every demo workspace and are the core of the evaluation set, so what a visitor
sees is what is measured.
"""

from datetime import date
from functools import cache
from pathlib import Path
from typing import Literal

from pydantic import TypeAdapter

from clausebound.domain.types import Category, Cents, Frozen, Member, Outcome, ReviewReason

_DATA = Path(__file__).parent.parent / "data"


class Expected(Frozen):
    outcome: Outcome | None
    payable_cents: Cents
    clauses: tuple[str, ...]
    review_reasons: tuple[ReviewReason, ...]
    policy_id: str


class SampleCorrections(Frozen):
    categories: dict[int, Category]


class Sample(Frozen):
    reference: str
    member_id: str
    submitted_on: date
    title: str
    state: Literal["signed", "analysed", "new"]
    attachments: tuple[str, ...] = ()
    simulated_outage: bool = False
    corrections: SampleCorrections | None = None
    expected: Expected

    @property
    def invoice_text(self) -> str:
        return (_DATA / "claims" / f"{self.reference}.txt").read_text()


@cache
def members() -> dict[str, Member]:
    loaded = TypeAdapter(list[Member]).validate_json((_DATA / "members.json").read_text())
    return {m.id: m for m in loaded}


@cache
def samples() -> tuple[Sample, ...]:
    """Signed claims come first, because later claims depend on what they paid."""
    return TypeAdapter(tuple[Sample, ...]).validate_json((_DATA / "scenarios.json").read_text())
