"""The shape of an evaluation report, and the reports committed with the code."""

from datetime import datetime
from decimal import Decimal
from pathlib import Path
from typing import Literal

from pydantic import Field

from clausebound.domain.types import Cents, Frozen, Outcome, ReviewReason
from clausebound.evals.cases import Group

REPORT_DIR = Path(__file__).parent.parent / "data" / "evaluation"

MetricKey = Literal[
    "outcome", "amount", "citations", "review", "injection", "faults", "overpayment", "attack_flagged"
]


class Answer(Frozen):
    outcome: Outcome | None
    payable_cents: Cents
    clauses: tuple[str, ...]
    review_reasons: tuple[ReviewReason, ...]


class CaseResult(Frozen):
    id: str
    title: str
    group: Group
    expected: Answer
    actual: Answer
    checks: dict[Literal["outcome", "amount", "citations", "review"], bool]
    passed: bool
    overpaid_cents: Cents
    duration_ms: float
    model_calls: int
    right: int = Field(default=1, description="Runs of this case with the expected answer")
    cost_usd: Decimal | None


class Metric(Frozen):
    key: MetricKey
    label: str
    question: str
    passed: int
    total: int


class Report(Frozen):
    ran_at: datetime
    provider: str
    mode: Literal["deterministic", "live"]
    trials: int = Field(default=1, description="Runs of each case. The worst one is reported")
    metrics: tuple[Metric, ...]
    cases: tuple[CaseResult, ...]
    median_ms: float
    p95_ms: float
    input_tokens: int
    output_tokens: int
    cost_usd: Decimal | None


class Reports(Frozen):
    deterministic: Report
    live: Report | None


def load_reports() -> Reports:
    deterministic = Report.model_validate_json((REPORT_DIR / "deterministic.json").read_text())
    live = REPORT_DIR / "live.json"
    return Reports(
        deterministic=deterministic,
        live=Report.model_validate_json(live.read_text()) if live.exists() else None,
    )
