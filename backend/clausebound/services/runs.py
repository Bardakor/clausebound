"""Starting, streaming and recording analyses."""

import logging
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from uuid import UUID

import anyio
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from clausebound.agent.orchestrator import Analysis, ClaimFile, Corrections, Result, Step
from clausebound.agent.provider import Provider
from clausebound.agent.scripted import ScriptedProvider, UnavailableProvider
from clausebound.config import settings
from clausebound.db import Claim, Run, RunStep
from clausebound.services.claims import claim_file, get_claim, status_after_run
from clausebound.services.errors import ServiceError
from clausebound.services.limits import consume

log = logging.getLogger("clausebound.runs")

# A run left behind by a crashed server stops blocking its claim after this.
STALE_AFTER = timedelta(minutes=2)
MAX_RUNS_PER_CLAIM = 10


def provider_for(claim: Claim, run_number: int) -> Provider:
    if claim.simulated_outage and run_number == 1:
        return UnavailableProvider()
    if settings().provider == "live":
        from clausebound.agent.live import LiveProvider

        return LiveProvider()
    return ScriptedProvider()


class StartedRun:
    def __init__(self, run: Run, claim: Claim, file: ClaimFile, provider: Provider) -> None:
        self.run, self.claim, self.file, self.provider = run, claim, file, provider


async def start_run(
    session: AsyncSession,
    workspace_id: UUID,
    reference: str,
    *,
    idempotency_key: str,
    corrections: Corrections,
) -> StartedRun | Run:
    """Reserve a run for this claim, or return the finished run this key already produced."""
    claim = await get_claim(session, workspace_id, reference, lock=True)
    now = datetime.now(UTC)

    if same := next((r for r in claim.runs if r.idempotency_key == idempotency_key), None):
        if same.status == "running" and not _is_stale(same, now):
            raise _busy()
        return same
    if claim.decision:
        raise ServiceError(409, "already_decided", "This claim has been decided and is closed.")
    await ensure_idle(session, claim, now)
    if len(claim.runs) >= MAX_RUNS_PER_CLAIM:
        raise ServiceError(409, "too_many_runs", "This claim has reached its limit of analyses.")

    number = len(claim.runs) + 1
    provider = provider_for(claim, number)
    if provider.mode == "live":
        day = timedelta(days=1)
        await consume(session, "live-runs", limit=settings().live_runs_per_day, window=day)
    run = Run(
        claim_id=claim.id,
        number=number,
        idempotency_key=idempotency_key,
        status="running",
        provider=provider.name,
        mode=provider.mode,
        corrections=corrections.model_dump(mode="json", exclude_none=True),
        result=None,
        started_at=now,
        finished_at=None,
        steps=[],
    )
    session.add(run)
    file = await claim_file(session, claim)
    await session.commit()
    return StartedRun(run, claim, file, provider)


async def ensure_idle(session: AsyncSession, claim: Claim, now: datetime) -> None:
    """Refuse while a locked claim is being analysed. A run left by a crashed server is closed."""
    if current := next((r for r in claim.runs if r.status == "running"), None):
        if not _is_stale(current, now):
            raise _busy()
        current.status, current.finished_at = "interrupted", now
        await session.flush()


async def stream_run(
    sessions: async_sessionmaker[AsyncSession], started: StartedRun, corrections: Corrections
) -> AsyncIterator[Step]:
    """Run the analysis, saving each step before showing it.

    A visitor who closes the tab cancels this generator. The run is then marked as
    interrupted, so the claim can be analysed again at once.
    """
    run_id = started.run.id
    analysis = Analysis(started.file, started.provider, corrections)
    finished = False
    try:
        seq = 0
        async for step in analysis.steps():
            seq += 1
            async with sessions.begin() as session:
                session.add(RunStep(run_id=run_id, seq=seq, data=step.model_dump(mode="json")))
            yield step
        if analysis.result is None:
            raise RuntimeError("The analysis ended without a result")
        async with sessions.begin() as session:
            await _record_result(session, started, analysis.result)
        finished = True
        log.info("run finished", extra={"run": str(run_id), "steps": seq, "provider": started.run.provider})
    finally:
        if not finished:
            log.warning("run interrupted", extra={"run": str(run_id)})
            with anyio.CancelScope(shield=True):
                async with sessions.begin() as session:
                    await session.execute(
                        update(Run)
                        .where(Run.id == run_id, Run.status == "running")
                        .values(status="interrupted", finished_at=datetime.now(UTC))
                    )


async def _record_result(session: AsyncSession, started: StartedRun, result: Result) -> None:
    # Same order of locks as signing: the claim, then its run.
    await session.execute(select(Claim.id).where(Claim.id == started.claim.id).with_for_update())
    saved = await session.execute(
        update(Run)
        .where(Run.id == started.run.id, Run.status == "running")
        .values(status="completed", finished_at=datetime.now(UTC), result=result.model_dump(mode="json"))
        .returning(Run.id)
    )
    # If the run was closed as stale meanwhile, a newer run or a decision owns the claim.
    if saved.scalar_one_or_none():
        await session.execute(
            update(Claim).where(Claim.id == started.claim.id).values(status=_claim_status(result))
        )


def _claim_status(result: Result) -> str:
    return status_after_run(result.assessment.outcome if result.assessment else None, result.review_reasons)


async def run_now(
    claim: Claim, file: ClaimFile, provider: Provider, corrections: Corrections, at: datetime
) -> Run:
    """Analyse without streaming. Used to prepare a workspace in one transaction."""
    analysis = Analysis(file, provider, corrections)
    steps = [step async for step in analysis.steps()]
    if analysis.result is None:
        raise RuntimeError("The analysis ended without a result")
    number = len(claim.runs) + 1
    run = Run(
        claim_id=claim.id,
        number=number,
        idempotency_key=f"prepared-{number}",
        status="completed",
        provider=provider.name,
        mode=provider.mode,
        corrections=corrections.model_dump(mode="json", exclude_none=True),
        result=analysis.result.model_dump(mode="json"),
        started_at=at,
        finished_at=at + timedelta(milliseconds=sum(s.duration_ms for s in steps)),
        steps=[RunStep(seq=i, data=s.model_dump(mode="json")) for i, s in enumerate(steps, start=1)],
    )
    claim.runs.append(run)
    claim.status = _claim_status(analysis.result)
    return run


def _is_stale(run: Run, now: datetime) -> bool:
    return now - run.started_at > STALE_AFTER


def _busy() -> ServiceError:
    return ServiceError(409, "run_in_progress", "This claim is already being analysed.")
