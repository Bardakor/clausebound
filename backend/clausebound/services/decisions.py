"""Recording what a person decided. The only code that can mark a claim as paid."""

from datetime import UTC, datetime
from typing import Literal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from clausebound.agent.orchestrator import Corrections, Result
from clausebound.db import Claim, Decision, Payment, Run
from clausebound.domain.documents import unexplained
from clausebound.domain.policy import get_policy
from clausebound.domain.rules import Facts, assess, euros
from clausebound.domain.samples import members
from clausebound.domain.types import Category, Invoice, LedgerEntry, Outcome
from clausebound.services.claims import get_claim, latest_completed, past_payments
from clausebound.services.errors import ServiceError
from clausebound.services.runs import ensure_idle

Action = Literal["accept", "amend", "refuse"]


async def decide(
    session: AsyncSession,
    workspace_id: UUID,
    reference: str,
    *,
    run_id: UUID,
    action: Action,
    amount_cents: int | None,
    reason: str,
) -> Claim:
    claim = await get_claim(session, workspace_id, reference, lock=True)
    if claim.decision:
        same = (claim.decision.run_id, claim.decision.action) == (run_id, action)
        if same and (action != "amend" or claim.decision.amount_cents == amount_cents):
            return claim  # The same request sent twice, for example after a lost connection.
        raise ServiceError(409, "already_decided", "This claim has already been decided.")
    now = datetime.now(UTC)
    await ensure_idle(session, claim, now)

    # Two claims from one member share yearly limits, so they are signed one at a time.
    await session.execute(
        select(func.pg_advisory_xact_lock(func.hashtextextended(f"{workspace_id}:{claim.member_id}", 0)))
    )
    ledger = await past_payments(session, workspace_id, claim.member_id)
    run = latest_completed(claim)
    if run is None or run.id != run_id:
        raise ServiceError(409, "recommendation_stale", "A newer analysis exists. Read it before signing.")
    record(
        session,
        claim,
        run,
        ledger,
        action=action,
        amount_cents=amount_cents,
        reason=reason,
        at=now,
    )
    await session.commit()
    return claim


def record(
    session: AsyncSession,
    claim: Claim,
    run: Run,
    ledger: tuple[LedgerEntry, ...],
    *,
    action: Action,
    amount_cents: int | None,
    reason: str,
    at: datetime,
) -> None:
    result = Result.model_validate(run.result)
    if result.assessment is None or result.invoice is None:
        raise ServiceError(409, "no_recommendation", "Nothing was assessed. Run the analysis again.")
    _check_still_true(claim, run, result, ledger)

    paid, status = _settle(result, action, amount_cents, reason)
    claim.decision = Decision(
        claim_id=claim.id, run_id=run.id, action=action, amount_cents=paid, reason=reason, decided_at=at
    )
    claim.status = status
    session.add_all(_payments(claim, result, result.invoice, paid))


def _settle(result: Result, action: Action, amount_cents: int | None, reason: str) -> tuple[int, str]:
    assert result.assessment is not None  # noqa: S101 - checked by record
    outcome, billed = result.assessment.outcome, result.assessment.billed_cents
    if action != "refuse" and outcome is Outcome.ESCALATE:
        raise ServiceError(422, "benefit_not_chosen", "This claim has an open question. Answer it first.")
    if action == "accept":
        if outcome is Outcome.REQUEST_INFORMATION:
            return 0, "waiting"
        return result.assessment.payable_cents, "refused" if outcome is Outcome.REJECT else "paid"

    if len(reason) < 10:
        raise ServiceError(422, "reason_required", "Explain why in at least 10 characters.")
    if action == "refuse":
        return 0, "refused"
    if outcome is Outcome.REQUEST_INFORMATION:
        raise ServiceError(422, "incomplete_claim", "The invoice is incomplete, so nothing can be paid.")
    if amount_cents is None or not 0 < amount_cents <= billed:
        raise ServiceError(422, "invalid_amount", f"Enter an amount between €0.01 and {euros(billed)}.")
    return amount_cents, "paid"


def _check_still_true(claim: Claim, run: Run, result: Result, ledger: tuple[LedgerEntry, ...]) -> None:
    """Assess again with today's history. Another claim may have used the yearly limit since, or
    paid the same visit."""
    assert result.assessment is not None  # noqa: S101
    assert result.invoice is not None  # noqa: S101
    assert result.extraction is not None  # noqa: S101
    if result.assessment.outcome is Outcome.ESCALATE:
        return  # It can only be refused, and that pays nothing whatever the history says.
    current = assess(
        Facts(
            member=members()[claim.member_id],
            policy=get_policy(result.assessment.policy_id),
            invoice=result.invoice,
            submitted_on=claim.submitted_on,
            has_prescription="prescription" in claim.attachments,
            unexplained=tuple(unexplained(claim.invoice_text, result.extraction, ledger)),
            confirmed=Corrections.model_validate(run.corrections).confirmed,
            ledger=ledger,
        )
    )
    if current != result.assessment:
        raise ServiceError(
            409,
            "recommendation_stale",
            "This member's history changed since the analysis. Run it again before signing.",
        )


def _payments(claim: Claim, result: Result, invoice: Invoice, paid: int) -> list[Payment]:
    """One row per benefit, adding up to `paid`.

    The money goes to what the rules recommended, then to the rest of the covered items, then to
    excluded ones. So a person who changes the amount never hides spending from a yearly limit.
    """
    if not paid or invoice.service_date is None or invoice.provider_registration is None:
        return []
    assert result.assessment is not None  # noqa: S101
    policy = get_policy(result.assessment.policy_id)
    recommended = {r.index: r.payable_cents for r in result.assessment.lines}
    billed = [line.amount_cents for line in invoice.lines]
    covered = [line.amount_cents if policy.benefit(line.category) else 0 for line in invoice.lines]
    shares = [0] * len(billed)
    left = paid
    for ceilings in ([recommended.get(i, 0) for i in range(len(billed))], covered, billed):
        for index, ceiling in enumerate(ceilings):
            share = min(left, max(ceiling - shares[index], 0))
            shares[index] += share
            left -= share
    by_category: dict[Category, int] = {}
    for line, share in zip(invoice.lines, shares, strict=True):
        by_category[line.category] = by_category.get(line.category, 0) + share
    return [
        Payment(
            claim_id=claim.id,
            workspace_id=claim.workspace_id,
            member_id=claim.member_id,
            claim_reference=claim.reference,
            provider_registration=invoice.provider_registration,
            category=category,
            service_date=invoice.service_date,
            invoice_total_cents=invoice.total_cents,
            paid_cents=amount,
        )
        for category, amount in by_category.items()
        if amount
    ]
