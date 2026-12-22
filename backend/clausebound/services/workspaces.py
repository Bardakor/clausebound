"""Private demo workspaces: created on demand, prepared with sample claims, deleted after a day."""

from datetime import UTC, datetime, time, timedelta
from uuid import UUID, uuid4

from sqlalchemy import delete, or_
from sqlalchemy.ext.asyncio import AsyncSession

from clausebound.agent.orchestrator import Corrections
from clausebound.agent.scripted import ScriptedProvider
from clausebound.db import Workspace
from clausebound.domain.samples import samples
from clausebound.services.claims import claim_file, new_claim
from clausebound.services.decisions import record
from clausebound.services.limits import forget_old_windows
from clausebound.services.runs import run_now

LIFETIME = timedelta(hours=24)


async def find_workspace(session: AsyncSession, workspace_id: UUID) -> Workspace | None:
    workspace = await session.get(Workspace, workspace_id)
    return workspace if workspace and workspace.expires_at > datetime.now(UTC) else None


async def create_workspace(session: AsyncSession, replaces: UUID | None = None) -> Workspace:
    """Create and fill a workspace. The one it replaces is erased, and so are expired ones, which is
    why no cron is needed."""
    now = datetime.now(UTC)
    await session.execute(
        delete(Workspace).where(or_(Workspace.expires_at < now, Workspace.id == replaces))
    )
    await forget_old_windows(session)
    workspace = Workspace(id=uuid4(), expires_at=now + LIFETIME)
    session.add(workspace)
    await session.flush()
    await _prepare(session, workspace.id)
    await session.commit()
    return workspace


async def _prepare(session: AsyncSession, workspace_id: UUID) -> None:
    """Send the sample claims through the same pipeline and signature as any other claim.

    The public demo provider is always used here, whatever the settings, so that opening the
    demo never costs anything.
    """
    provider = ScriptedProvider()
    for sample in samples():
        received = datetime.combine(sample.submitted_on, time(9), UTC)
        claim = new_claim(
            workspace_id,
            reference=sample.reference,
            member_id=sample.member_id,
            title=sample.title,
            submitted_on=sample.submitted_on,
            invoice_text=sample.invoice_text,
            attachments=list(sample.attachments),
            simulated_outage=sample.simulated_outage,
            created_at=received,
        )
        claim.id = uuid4()
        session.add(claim)
        if sample.state == "new":
            continue

        file = await claim_file(session, claim)
        run = await run_now(claim, file, provider, Corrections(), received + timedelta(minutes=2))
        if sample.corrections:
            corrections = Corrections(categories=sample.corrections.categories)
            run = await run_now(claim, file, provider, corrections, received + timedelta(hours=1))
        if sample.state == "signed":
            await session.flush()
            record(
                session,
                claim,
                run,
                file.ledger,
                action="accept",
                amount_cents=None,
                reason="",
                at=received + timedelta(hours=2),
            )
