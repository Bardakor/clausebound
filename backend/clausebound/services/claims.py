"""Reading and creating claims. Every query is scoped to one workspace."""

import hashlib
from datetime import date, datetime
from uuid import UUID

from sqlalchemy import func, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from clausebound.agent.orchestrator import ClaimFile
from clausebound.db import Claim, Payment, Run, Workspace
from clausebound.domain.samples import members
from clausebound.domain.types import Category, Extraction, LedgerEntry, Outcome, ReviewReason
from clausebound.services.errors import ServiceError, not_found

MAX_CLAIMS_PER_WORKSPACE = 40


async def get_claim(
    session: AsyncSession, workspace_id: UUID, reference: str, *, lock: bool = False
) -> Claim:
    query = (
        select(Claim)
        .where(Claim.workspace_id == workspace_id, Claim.reference == reference)
        .options(selectinload(Claim.runs).selectinload(Run.steps), selectinload(Claim.decision))
    )
    if lock:
        query = query.with_for_update(of=Claim)
    claim = await session.scalar(query)
    if claim is None:
        raise not_found(f"Claim {reference}")
    return claim


async def list_claims(session: AsyncSession, workspace_id: UUID) -> list[Claim]:
    """Every claim, each with its last completed run only. A run is heavy, and a list shows no more."""
    last_runs = (
        select(Run.claim_id, func.max(Run.number))
        .join(Claim, Claim.id == Run.claim_id)
        .where(Claim.workspace_id == workspace_id, Run.status == "completed")
        .group_by(Run.claim_id)
    )
    query = (
        select(Claim)
        .where(Claim.workspace_id == workspace_id)
        .options(
            selectinload(Claim.runs.and_(tuple_(Run.claim_id, Run.number).in_(last_runs))),
            selectinload(Claim.decision),
        )
        .order_by(Claim.reference.desc())
    )
    return list(await session.scalars(query))


async def create_claim(
    session: AsyncSession,
    workspace_id: UUID,
    *,
    member_id: str,
    invoice_text: str,
    attachments: list[str],
    submitted_on: date,
) -> Claim:
    if member_id not in members():
        raise ServiceError(422, "unknown_member", "Choose a member from the list.")
    # Two claims added at once would otherwise take the same reference.
    await session.execute(select(Workspace.id).where(Workspace.id == workspace_id).with_for_update())
    count, latest = (
        await session.execute(
            select(func.count(), func.max(Claim.reference)).where(Claim.workspace_id == workspace_id)
        )
    ).one()
    if count >= MAX_CLAIMS_PER_WORKSPACE:
        raise ServiceError(409, "workspace_full", f"A workspace holds {MAX_CLAIMS_PER_WORKSPACE} claims.")
    claim = new_claim(
        workspace_id,
        reference=f"CLM-{int(latest.removeprefix('CLM-')) + 1}",
        member_id=member_id,
        title="Added by you",
        submitted_on=submitted_on,
        # One kind of line break, so that line numbers mean the same to the API and to a browser.
        invoice_text="\n".join(invoice_text.splitlines()),
        attachments=attachments,
    )
    session.add(claim)
    return claim


def new_claim(
    workspace_id: UUID,
    *,
    reference: str,
    member_id: str,
    title: str,
    submitted_on: date,
    invoice_text: str,
    attachments: list[str],
    simulated_outage: bool = False,
    created_at: datetime | None = None,
) -> Claim:
    claim = Claim(
        workspace_id=workspace_id,
        reference=reference,
        member_id=member_id,
        title=title,
        submitted_on=submitted_on,
        status="new",
        invoice_text=invoice_text,
        invoice_sha256=hashlib.sha256(invoice_text.encode()).hexdigest(),
        attachments=attachments,
        simulated_outage=simulated_outage,
        runs=[],
        decision=None,
    )
    if created_at:
        claim.created_at = created_at
    return claim


async def past_payments(
    session: AsyncSession, workspace_id: UUID, member_id: str
) -> tuple[LedgerEntry, ...]:
    query = (
        select(Payment)
        .where(Payment.workspace_id == workspace_id, Payment.member_id == member_id)
        .order_by(Payment.service_date, Payment.claim_reference, Payment.category)
    )
    return tuple(
        LedgerEntry(
            claim_reference=p.claim_reference,
            provider_registration=p.provider_registration,
            category=Category(p.category),
            service_date=p.service_date,
            invoice_total_cents=p.invoice_total_cents,
            paid_cents=p.paid_cents,
        )
        for p in await session.scalars(query)
    )


def latest_completed(claim: Claim) -> Run | None:
    return next((r for r in reversed(claim.runs) if r.status == "completed"), None)


def _items_shown(claim: Claim) -> Extraction | None:
    """The last reading with items. A run that could not read anything showed none."""
    readings = [r.result["extraction"] for r in claim.runs if r.result and r.result["extraction"]]
    last = next((r for r in reversed(readings) if r["items"]), None)
    return Extraction.model_validate(last) if last else None


async def claim_file(session: AsyncSession, claim: Claim) -> ClaimFile:
    return ClaimFile(
        member=members()[claim.member_id],
        submitted_on=claim.submitted_on,
        invoice_text=claim.invoice_text,
        attachments=tuple(claim.attachments),
        ledger=await past_payments(session, claim.workspace_id, claim.member_id),
        seen=_items_shown(claim),
    )


def status_after_run(outcome: Outcome | None, reasons: tuple[ReviewReason, ...]) -> str:
    """Routine claims wait for a signature, the others for a specialist. Without an outcome the AI
    never answered, and the claim still has to be analysed."""
    return "new" if outcome is None else "review" if reasons else "ready"
