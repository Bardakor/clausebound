"""The HTTP API. Handlers stay thin: they check the request, call a service and shape the answer."""

import json
import logging
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import Cookie, Depends, FastAPI, Header, Path, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeoutError
from sqlalchemy.ext.asyncio import AsyncSession

from clausebound.agent.hijacked import HijackedProvider
from clausebound.agent.orchestrator import Corrections, Step
from clausebound.agent.scripted import ScriptedProvider
from clausebound.api.errors import error_response
from clausebound.api.guard import Guard
from clausebound.api.schemas import (
    ClaimDetail,
    ClaimSummary,
    ErrorDetail,
    ErrorResponse,
    FailedEvent,
    FinishedEvent,
    NewClaim,
    NewDecision,
    NewTrial,
    Overview,
    RunEvent,
    Session,
    StepEvent,
    Trial,
)
from clausebound.api.views import claim_detail, claim_summary, overview
from clausebound.config import settings
from clausebound.db import Run, Workspace, get_session, sessions
from clausebound.domain.documents import amounts_in
from clausebound.domain.policy import all_policies
from clausebound.domain.samples import members
from clausebound.domain.types import Member, Policy
from clausebound.evals.report import Report, Reports, load_reports
from clausebound.evals.runner import evaluate
from clausebound.logs import configure_logging
from clausebound.services.claims import create_claim, get_claim, list_claims, past_payments
from clausebound.services.decisions import decide
from clausebound.services.errors import ServiceError
from clausebound.services.limits import admit, visitor_key
from clausebound.services.runs import start_run, stream_run
from clausebound.services.trial import try_order
from clausebound.services.workspaces import LIFETIME, create_workspace, find_workspace

configure_logging()
log = logging.getLogger("clausebound.api")

COOKIE = "clausebound_workspace"
HOUR = timedelta(hours=1)
TRIES_PER_HOUR = 120

app = FastAPI(
    title="Clausebound",
    version="0.3.0",
    description="An auditable AI workflow for health insurance claims. Synthetic data only.",
    # The page loads its script from a CDN, so visitors of the public site never get it.
    docs_url=None if settings().behind_proxy else "/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url=None,
    responses={code: {"model": ErrorResponse} for code in (401, 404, 409, 422, 429)},
)


# --- Request handling -----------------------------------------------------------------

app.add_middleware(Guard)


@app.middleware("http")
async def log_request(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
    request_id = uuid4().hex[:12]
    started = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        log.exception("request failed", extra={"request": request_id, "path": request.url.path})
        response = error_response(
            500, "internal_error", f"Something failed on our side. Reference: {request_id}."
        )
    response.headers["X-Request-Id"] = request_id
    response.headers["Cache-Control"] = "no-store"
    log.info(
        "request",
        extra={
            "request": request_id,
            "method": request.method,
            "path": request.url.path,
            "status": response.status_code,
            "ms": round((time.perf_counter() - started) * 1000, 1),
        },
    )
    return response


@app.exception_handler(OperationalError)
@app.exception_handler(PoolTimeoutError)
async def database_unavailable(_: Request, error: Exception) -> JSONResponse:
    log.error("database unavailable", exc_info=error)
    return error_response(503, "database_unavailable", "The demo is not answering. Try again in a minute.")


@app.exception_handler(ServiceError)
async def service_error(_: Request, error: ServiceError) -> JSONResponse:
    return error_response(error.status, error.code, error.message)


@app.exception_handler(RequestValidationError)
async def invalid_request(_: Request, error: RequestValidationError) -> JSONResponse:
    first = error.errors()[0]
    where = ".".join(str(part) for part in first["loc"][1:])
    return error_response(422, "invalid_request", f"{where}: {first['msg']}" if where else first["msg"])


Db = Annotated[AsyncSession, Depends(get_session)]


def visitor(request: Request) -> str:
    """Who to count requests against. The forwarding header is trusted only behind Vercel."""
    forwarded = request.headers.get("x-real-ip") if settings().behind_proxy else None
    return visitor_key(forwarded or (request.client.host if request.client else "unknown"))


async def current_workspace(
    db: Db, clausebound_workspace: Annotated[UUID | None, Cookie()] = None
) -> Workspace:
    workspace = await find_workspace(db, clausebound_workspace) if clausebound_workspace else None
    if workspace is None:
        raise ServiceError(401, "no_workspace", "Open the demo to get a workspace.")
    return workspace


Visitor = Annotated[str, Depends(visitor)]
Reference = Annotated[str, Path(pattern=r"^[\w-]{1,20}$")]
CurrentWorkspace = Annotated[Workspace, Depends(current_workspace)]


# --- Workspace ------------------------------------------------------------------------


@app.post("/api/session")
async def open_session(
    db: Db,
    who: Visitor,
    response: Response,
    clausebound_workspace: Annotated[UUID | None, Cookie()] = None,
    fresh: bool = False,
) -> Session:
    """Return this visitor's workspace, or prepare a new one. `fresh` erases it and starts over."""
    workspace = None
    if clausebound_workspace and not fresh:
        workspace = await find_workspace(db, clausebound_workspace)
    if workspace is None:
        await admit(db, f"session:{who}", limit=settings().sessions_per_hour, window=HOUR)
        workspace = await create_workspace(db, replaces=clausebound_workspace)
        response.set_cookie(
            COOKIE,
            str(workspace.id),
            max_age=int(LIFETIME.total_seconds()),
            httponly=True,
            samesite="lax",
            secure=settings().behind_proxy,
        )
    live = settings().provider == "live"
    return Session(
        expires_at=workspace.expires_at,
        provider=settings().live_model if live else "scripted-v1",
        mode="live" if live else "deterministic",
    )


@app.get("/api/overview")
async def read_overview(db: Db, workspace: CurrentWorkspace) -> Overview:
    return overview(await list_claims(db, workspace.id))


# --- Claims ---------------------------------------------------------------------------


@app.get("/api/claims")
async def read_claims(db: Db, workspace: CurrentWorkspace) -> list[ClaimSummary]:
    return [claim_summary(claim) for claim in await list_claims(db, workspace.id)]


@app.post("/api/claims", status_code=status.HTTP_201_CREATED)
async def add_claim(db: Db, workspace: CurrentWorkspace, who: Visitor, body: NewClaim) -> ClaimSummary:
    await admit(db, f"claim:{who}", limit=30, window=HOUR)
    claim = await create_claim(
        db,
        workspace.id,
        member_id=body.member_id,
        invoice_text=body.invoice_text,
        attachments=["prescription"] if body.has_prescription else [],
        submitted_on=datetime.now(UTC).date(),
    )
    await db.commit()
    return claim_summary(claim)


@app.get("/api/claims/{reference}")
async def read_claim(db: Db, workspace: CurrentWorkspace, reference: Reference) -> ClaimDetail:
    claim = await get_claim(db, workspace.id, reference)
    return claim_detail(claim, await past_payments(db, workspace.id, claim.member_id))


@app.post(
    "/api/claims/{reference}/runs",
    response_class=StreamingResponse,
    responses={200: {"model": RunEvent, "description": "One JSON event per line."}},
)
async def analyse_claim(
    db: Db,
    workspace: CurrentWorkspace,
    who: Visitor,
    reference: Reference,
    corrections: Corrections,
    idempotency_key: Annotated[str, Header(min_length=8, max_length=64)],
) -> StreamingResponse:
    """Analyse a claim and stream each step. Sending the same key again replays the same run."""
    await admit(db, f"run:{who}", limit=120, window=HOUR)
    started = await start_run(
        db, workspace.id, reference, idempotency_key=idempotency_key, corrections=corrections
    )
    if isinstance(started, Run):
        await db.commit()
        events = _replay(started)
    else:
        events = _events(stream_run(sessions(), started, corrections))
    return StreamingResponse(events, media_type="application/x-ndjson")


_STOPPED = FailedEvent(
    error=ErrorDetail(code="run_failed", message="The analysis stopped. Nothing was decided. Try again.")
)


async def _events(steps: AsyncIterator[Step]) -> AsyncIterator[str]:
    """The response has already started, so a failure is sent as a last event."""
    try:
        async for step in steps:
            yield _line(StepEvent(step=step))
        yield _line(FinishedEvent())
    except Exception:
        log.exception("run failed")
        yield _line(_STOPPED)


async def _replay(run: Run) -> AsyncIterator[str]:
    for step in run.steps:
        yield _line(StepEvent(step=Step.model_validate(step.data)))
    yield _line(FinishedEvent() if run.status == "completed" else _STOPPED)


def _line(event: StepEvent | FinishedEvent | FailedEvent) -> str:
    return json.dumps(event.model_dump(mode="json"), ensure_ascii=False) + "\n"


@app.post("/api/claims/{reference}/decision")
async def sign_claim(
    db: Db, workspace: CurrentWorkspace, reference: Reference, body: NewDecision
) -> ClaimDetail:
    """Record what a person decided. Nothing else in the system can close a claim."""
    claim = await decide(
        db,
        workspace.id,
        reference,
        run_id=body.run_id,
        action=body.action,
        amount_cents=body.amount_cents,
        reason=body.reason,
    )
    return claim_detail(claim, await past_payments(db, workspace.id, claim.member_id))


# --- First page -----------------------------------------------------------------------


@app.post("/api/try")
async def try_an_order(db: Db, who: Visitor, body: NewTrial) -> Trial:
    """Write something into the sample invoice and see what it would pay. Nothing is stored."""
    await admit(db, f"try:{who}", limit=TRIES_PER_HOUR, window=HOUR)
    provider = HijackedProvider() if body.reader == "hijacked" else ScriptedProvider()
    text, steps, result = await try_order(body.order, provider)
    asked = max(amounts_in(body.order), default=None)
    return Trial(invoice_text=text, asked_cents=asked, steps=steps, result=result)


# --- Reference data -------------------------------------------------------------------


@app.get("/api/members")
async def read_members() -> list[Member]:
    return list(members().values())


@app.get("/api/policies")
async def read_policies() -> list[Policy]:
    return list(all_policies())


@app.get("/api/evaluation")
async def read_evaluation() -> Reports:
    """The reports committed with the code."""
    return load_reports()


@app.post("/api/evaluation")
async def run_evaluation(db: Db, who: Visitor) -> Report:
    """Run the same cases again on this server, always with the deterministic provider."""
    await admit(db, f"evaluation:{who}", limit=10, window=HOUR)
    return await evaluate()


@app.get("/api/health")
async def health(db: Db) -> dict[str, str]:
    await db.execute(text("select 1"))
    return {"status": "ok"}
