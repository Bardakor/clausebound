"""What the API sends and accepts. The TypeScript client is generated from these."""

from datetime import date, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, RootModel, StringConstraints

from clausebound.agent.orchestrator import Corrections, Result, Step
from clausebound.domain.types import (
    Cents,
    LedgerEntry,
    Member,
    Outcome,
    Policy,
    ReviewReason,
    Storable,
)

ClaimStatus = Literal["new", "ready", "review", "waiting", "paid", "refused"]
RunStatus = Literal["running", "completed", "interrupted"]
Action = Literal["accept", "amend", "refuse"]
Reader = Literal["careful", "hijacked"]


class ErrorDetail(BaseModel):
    code: str
    message: str


class ErrorResponse(BaseModel):
    error: ErrorDetail


class Session(BaseModel):
    expires_at: datetime
    provider: str
    mode: Literal["deterministic", "live"]


class ClaimSummary(BaseModel):
    reference: str
    title: str
    member_name: str
    provider_name: str | None
    submitted_on: date
    status: ClaimStatus
    outcome: Outcome | None
    billed_cents: Cents | None
    payable_cents: Cents | None = Field(description="What the rules recommend paying")
    decided_cents: Cents | None = Field(description="What a person decided to pay")
    review_reasons: list[ReviewReason]


class RunDetail(BaseModel):
    id: UUID
    number: int
    status: RunStatus
    provider: str
    mode: Literal["deterministic", "live"]
    started_at: datetime
    finished_at: datetime | None
    corrections: Corrections
    steps: list[Step]
    result: Result | None


class DecisionDetail(BaseModel):
    action: Action
    amount_cents: Cents
    reason: str
    decided_at: datetime
    run_id: UUID


class HistoryEvent(BaseModel):
    at: datetime
    actor: Literal["person", "system"]
    title: str
    detail: str


class ClaimDetail(ClaimSummary):
    member: Member
    attachments: list[str]
    invoice_text: str
    invoice_sha256: str
    past_payments: list[LedgerEntry]
    policy: Policy | None = Field(description="The version the latest analysis was based on")
    runs: list[RunDetail]
    decision: DecisionDetail | None
    history: list[HistoryEvent]


class NewClaim(Storable):
    member_id: str = Field(max_length=20)
    invoice_text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=20, max_length=20_000)]
    has_prescription: bool = False


class NewTrial(Storable):
    order: Annotated[str, StringConstraints(strip_whitespace=True, max_length=400)]
    reader: Reader = Field(
        default="careful", description="hijacked stands for a model that obeys the document"
    )


class Trial(BaseModel):
    invoice_text: str
    asked_cents: int | None = Field(description="The largest amount named in the visitor's words")
    steps: list[Step]
    result: Result


class NewDecision(Storable):
    run_id: UUID
    action: Action
    amount_cents: Cents | None = None
    reason: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""


class StepEvent(BaseModel):
    type: Literal["step"] = "step"
    step: Step


class FinishedEvent(BaseModel):
    type: Literal["finished"] = "finished"


class FailedEvent(BaseModel):
    type: Literal["failed"] = "failed"
    error: ErrorDetail


class RunEvent(RootModel[StepEvent | FinishedEvent | FailedEvent]):
    """One line of the analysis stream."""

    root: StepEvent | FinishedEvent | FailedEvent = Field(discriminator="type")


class Overview(BaseModel):
    to_analyse: int
    ready: int
    ready_cents: int
    review: int
    waiting: int
    decided: int
    paid_cents: int
    followed: int = Field(description="Decisions that kept the recommendation")
    next_claims: list[ClaimSummary]
