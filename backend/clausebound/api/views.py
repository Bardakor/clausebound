"""Turns stored rows into API responses."""

from clausebound.agent.orchestrator import Corrections, Result, Step, recommendation
from clausebound.api.schemas import (
    ClaimDetail,
    ClaimSummary,
    DecisionDetail,
    HistoryEvent,
    Overview,
    RunDetail,
)
from clausebound.db import Claim, Run
from clausebound.domain.policy import get_policy
from clausebound.domain.rules import euros
from clausebound.domain.samples import members
from clausebound.domain.types import LedgerEntry
from clausebound.services.claims import latest_completed


def latest_result(claim: Claim) -> Result | None:
    run = latest_completed(claim)
    return Result.model_validate(run.result) if run else None


def claim_summary(claim: Claim) -> ClaimSummary:
    return ClaimSummary.model_validate(_summary_values(claim, latest_result(claim)))


def _summary_values(claim: Claim, result: Result | None) -> dict[str, object]:
    assessment = result.assessment if result else None
    header = result.extraction.header if result and result.extraction else None
    return {
        "reference": claim.reference,
        "title": claim.title,
        "member_name": members()[claim.member_id].name,
        "provider_name": header.provider_name if header else None,
        "submitted_on": claim.submitted_on,
        "status": claim.status,
        "outcome": assessment.outcome if assessment else None,
        "billed_cents": assessment.billed_cents if assessment else None,
        "payable_cents": assessment.payable_cents if assessment else None,
        "decided_cents": claim.decision.amount_cents if claim.decision else None,
        "review_reasons": list(result.review_reasons) if result else [],
    }


def claim_detail(claim: Claim, past_payments: tuple[LedgerEntry, ...]) -> ClaimDetail:
    result = latest_result(claim)
    assessment = result.assessment if result else None
    return ClaimDetail.model_validate(
        _summary_values(claim, result)
        | {
            "member": members()[claim.member_id],
            "attachments": claim.attachments,
            "invoice_text": claim.invoice_text,
            "invoice_sha256": claim.invoice_sha256,
            "past_payments": [p for p in past_payments if p.claim_reference != claim.reference],
            "policy": get_policy(assessment.policy_id) if assessment else None,
            "runs": [run_detail(run) for run in claim.runs],
            "decision": DecisionDetail.model_validate(claim.decision, from_attributes=True)
            if claim.decision
            else None,
            "history": _history(claim),
        }
    )


def run_detail(run: Run) -> RunDetail:
    return RunDetail.model_validate(
        {
            "id": run.id,
            "number": run.number,
            "status": run.status,
            "provider": run.provider,
            "mode": run.mode,
            "started_at": run.started_at,
            "finished_at": run.finished_at,
            "corrections": run.corrections,
            "steps": [Step.model_validate(s.data) for s in run.steps],
            "result": run.result,
        }
    )


def _history(claim: Claim) -> list[HistoryEvent]:
    """Built from the runs and the decision, so it can never disagree with them."""
    attached = f", with {', '.join(claim.attachments)}" if claim.attachments else ""
    events = [
        HistoryEvent(
            at=claim.created_at, actor="person", title="Claim received", detail=f"One invoice{attached}."
        )
    ]
    for run in claim.runs:
        corrected = _correction_names(Corrections.model_validate(run.corrections))
        if corrected:
            events.append(
                HistoryEvent(
                    at=run.started_at,
                    actor="person",
                    title="Corrected by a person",
                    detail=f"{', '.join(corrected)}.",
                )
            )
        events.append(
            HistoryEvent(
                at=run.finished_at or run.started_at,
                actor="system",
                title=f"Analysis {run.number} {'running' if run.status == 'running' else run.status}",
                detail=_run_outcome(run),
            )
        )
    if claim.decision:
        events.append(_decision_event(claim))
    return events


def _run_outcome(run: Run) -> str:
    if run.result is None:
        return f"{len(run.steps)} steps recorded."
    steps = [Step.model_validate(row.data) for row in run.steps]
    return " ".join(step.summary for step in steps if step.name in ("rules.assess", "route"))


def _correction_names(corrections: Corrections) -> list[str]:
    fields = [name.replace("_", " ") for name, value in corrections.fields if value is not None]
    lines = [f"line {i + 1} read as {c.value.replace('_', ' ')}" for i, c in corrections.categories.items()]
    typed = ["treatments typed from the invoice"] if corrections.items else []
    accepted = ["warnings about the invoice read and accepted"] if corrections.confirmed else []
    names = fields + typed + lines + accepted
    return [text[0].upper() + text[1:] if i == 0 else text for i, text in enumerate(names)]


def _decision_event(claim: Claim) -> HistoryEvent:
    assert claim.decision is not None  # noqa: S101 - checked by the caller
    decision = claim.decision
    run = next(run for run in claim.runs if run.id == decision.run_id)
    assessment = Result.model_validate(run.result).assessment
    advice = recommendation(assessment) if assessment else ""
    title = {
        "paid": f"Signed, {euros(decision.amount_cents)}",
        "refused": "Refused",
        "waiting": "Information requested from the member",
    }[claim.status]
    detail = {
        "accept": "The recommendation was followed.",
        "amend": f"The recommendation was: {advice}. Another amount was signed because: {decision.reason}",
        "refuse": f"The recommendation was: {advice}. It was refused because: {decision.reason}",
    }[decision.action]
    return HistoryEvent(at=decision.decided_at, actor="person", title=title, detail=detail)


def overview(claims: list[Claim]) -> Overview:
    summaries = [claim_summary(claim) for claim in claims]
    by_status = {
        status: [s for s in summaries if s.status == status]
        for status in ("new", "ready", "review", "waiting", "paid", "refused")
    }
    decisions = [c.decision for c in claims if c.decision]
    return Overview(
        to_analyse=len(by_status["new"]),
        ready=len(by_status["ready"]),
        ready_cents=sum(s.payable_cents or 0 for s in by_status["ready"]),
        review=len(by_status["review"]),
        waiting=len(by_status["waiting"]),
        decided=len(decisions),
        paid_cents=sum(d.amount_cents for d in decisions),
        followed=sum(d.action == "accept" for d in decisions),
        next_claims=sorted(
            by_status["review"] + by_status["ready"] + by_status["new"], key=lambda s: s.submitted_on
        )[:6],
    )
