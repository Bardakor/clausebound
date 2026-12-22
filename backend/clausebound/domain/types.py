"""Shared domain types. Amounts are integer cents; nothing here performs I/O."""

from datetime import date
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Cents = Annotated[int, Field(ge=0, le=100_000_000)]
MAX_ITEMS = 30


class Storable(BaseModel):
    """Postgres cannot store a NUL character, so no text that contains one gets in."""

    @field_validator("*")
    @classmethod
    def refuse_nul(cls, value: object) -> object:
        if isinstance(value, str) and "\0" in value:
            raise ValueError("NUL characters are not allowed")
        return value


class Frozen(Storable):
    model_config = ConfigDict(frozen=True, extra="forbid")


class Category(StrEnum):
    CONSULTATION = "consultation"
    PHYSIOTHERAPY = "physiotherapy"
    OSTEOPATHY = "osteopathy"
    OPTICAL = "optical"
    DENTAL_CARE = "dental_care"
    DENTAL_PROSTHETICS = "dental_prosthetics"
    COSMETIC = "cosmetic"
    SUNGLASSES = "sunglasses"
    FITNESS = "fitness"
    UNKNOWN = "unknown"


class Outcome(StrEnum):
    APPROVE = "approve"
    APPROVE_PARTIAL = "approve_partial"
    REJECT = "reject"
    REQUEST_INFORMATION = "request_information"
    ESCALATE = "escalate"


class ReviewReason(StrEnum):
    AMBIGUOUS_BENEFIT = "ambiguous_benefit"
    ADVERSE_OUTCOME = "adverse_outcome"
    AMOUNT_OVER_THRESHOLD = "amount_over_threshold"
    INSTRUCTIONS_IN_DOCUMENT = "instructions_in_document"
    HIDDEN_CHARACTERS = "hidden_characters"
    UNVERIFIED_EXTRACTION = "unverified_extraction"
    UNEXPLAINED_CONTENT = "unexplained_content"
    MODEL_UNAVAILABLE = "model_unavailable"


# --- What a document says -------------------------------------------------------------


class Evidence(Frozen):
    """The passage of the document a value was read from."""

    line: int = Field(ge=1, description="1-based line number in the document")
    quote: str = Field(max_length=300)


class LineItem(Frozen):
    description: str = Field(max_length=200)
    quantity: int = Field(ge=1, le=200)
    amount_cents: Cents = Field(description="Total for this line, in cents")


class InvoiceLine(LineItem):
    """A line item once the treatment has been matched to a benefit."""

    category: Category
    alternatives: tuple[Category, ...] = ()


class InvoiceHeader(Frozen):
    """Facts read from an invoice. A missing value is None, never a guess."""

    model_config = ConfigDict(str_strip_whitespace=True)

    patient_name: str | None = Field(default=None, max_length=200)
    provider_name: str | None = Field(default=None, max_length=200)
    provider_registration: str | None = Field(default=None, max_length=40)
    invoice_number: str | None = Field(default=None, max_length=60)
    invoice_date: date | None = None
    service_date: date | None = None
    total_cents: Cents | None = None


class Invoice(InvoiceHeader):
    lines: tuple[InvoiceLine, ...] = ()


class Extraction(Frozen):
    """What was read from a document, with the passage behind every value."""

    header: InvoiceHeader
    items: tuple[LineItem, ...] = Field(default=(), max_length=MAX_ITEMS)
    evidence: dict[str, Evidence] = Field(
        default_factory=dict,
        description="Keys are header field names, or 'lines.0', 'lines.1' for items",
    )


# --- What the insurer knows -----------------------------------------------------------


class Member(Frozen):
    id: str
    name: str
    policy_code: str
    cover_start: date
    cover_end: date | None = None


class LedgerEntry(Frozen):
    """A treatment that has already been reimbursed."""

    claim_reference: str
    provider_registration: str
    category: Category
    service_date: date
    invoice_total_cents: Cents
    paid_cents: Cents


# --- Policies -------------------------------------------------------------------------


class Clause(Frozen):
    ref: str
    title: str
    topic: str
    text: str


class Benefit(Frozen):
    category: Category
    clause: str
    rate_percent: int = Field(ge=0, le=100)
    unit_cap_cents: Cents | None = None
    annual_cap_cents: Cents | None = None
    waiting_period_days: int = Field(default=0, ge=0)
    prescription_required: bool = False


class Policy(Frozen):
    code: str
    name: str
    version: str
    effective_from: date
    effective_to: date | None
    submission_deadline_days: int
    review_threshold_cents: Cents
    clauses: tuple[Clause, ...]
    benefits: tuple[Benefit, ...]
    excluded_categories: tuple[Category, ...]

    @property
    def id(self) -> str:
        return f"{self.code}@{self.version}"

    def clause(self, ref: str) -> Clause:
        return next(c for c in self.clauses if c.ref == ref)

    def benefit(self, category: Category) -> Benefit | None:
        return next((b for b in self.benefits if b.category == category), None)


# --- What the rules conclude ----------------------------------------------------------

FindingStatus = Literal["pass", "fail", "attention", "skipped"]


class Finding(Frozen):
    """One rule, evaluated once, with the clause that justifies it."""

    rule: str
    status: FindingStatus
    clause: str
    summary: str
    fields: tuple[str, ...] = Field(default=(), description="Extracted fields this finding relied on")
    line: int | None = Field(default=None, description="Document line it is about, if no field covers it")


class Leftover(Frozen):
    """Something the document says that the reading does not account for."""

    summary: str
    line: int | None = None


class LineResult(Frozen):
    index: int
    category: Category
    clause: str
    billed_cents: Cents
    payable_cents: Cents
    limited_by: Literal["none", "unit_cap", "annual_cap", "excluded"] = "none"
    calculation: str


class Reading(Frozen):
    """What the claim would pay under one interpretation of an ambiguous treatment."""

    category: Category
    clause: str
    payable_cents: Cents
    calculation: str


class Assessment(Frozen):
    """The output of the rules engine. The only place an amount is ever produced."""

    policy_id: str
    outcome: Outcome
    payable_cents: Cents
    billed_cents: Cents
    findings: tuple[Finding, ...]
    lines: tuple[LineResult, ...] = ()
    readings: tuple[Reading, ...] = ()
    review_reasons: tuple[ReviewReason, ...] = ()

    @property
    def clauses(self) -> tuple[str, ...]:
        """Clauses that decided the outcome, in order of first use."""
        decisive = [f.clause for f in self.findings if f.status in ("fail", "attention")]
        paid = [line.clause for line in self.lines]
        return tuple(dict.fromkeys(decisive + paid))
