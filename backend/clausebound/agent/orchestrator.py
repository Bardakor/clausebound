"""Runs one claim through the pipeline and reports every step as it happens.

The order of stages is fixed in code. Inside `investigate` the provider chooses which
read-only tool to call, within a budget. It cannot skip the checks listed in REQUIRED_TOOLS,
cannot reach another member's data, and has no tool that writes anything.
"""

import asyncio
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from datetime import date
from decimal import Decimal
from typing import Annotated, Any, Literal

from pydantic import Field, ValidationError, model_validator

from clausebound.agent.provider import (
    Conclude,
    Explanation,
    Provider,
    ProviderOutputError,
    ProviderUnavailableError,
    Reply,
    RequestRejectedError,
    ToolName,
    ToolResult,
    Usage,
    UseTool,
)
from clausebound.agent.scripted import plain_reasons
from clausebound.domain.documents import (
    amounts_in,
    find_instructions,
    lines_with_hidden_characters,
    numbers_in,
    unexplained,
    unverified_fields,
)
from clausebound.domain.policy import (
    PolicyNotFoundError,
    policy_in_force,
    search_clauses,
)
from clausebound.domain.rules import Facts, assess, day, euros
from clausebound.domain.treatments import categories_named_in
from clausebound.domain.types import (
    MAX_ITEMS,
    Assessment,
    Category,
    Extraction,
    Frozen,
    Invoice,
    InvoiceHeader,
    InvoiceLine,
    LedgerEntry,
    Leftover,
    LineItem,
    Member,
    Outcome,
    Policy,
    ReviewReason,
)

MAX_MODEL_CALLS = 8
MAX_TOOL_CALLS = 6
MAX_ATTEMPTS = 3
CALL_TIMEOUT_SECONDS = 30.0
REQUIRED_TOOLS: tuple[ToolName, ...] = ("list_past_reimbursements", "list_attachments")

Stage = Literal["read", "investigate", "assess", "explain", "route"]
Kind = Literal["model", "tool", "check", "rules"]
Status = Literal["ok", "warning", "error"]


class Step(Frozen):
    """One observable step. This is what the audit trail stores."""

    stage: Stage
    kind: Kind
    name: str
    status: Status
    summary: str
    data: dict[str, Any] = Field(default_factory=dict)
    duration_ms: float = 0
    attempt: int = 1
    usage: Usage | None = None


class ClaimFile(Frozen):
    """Everything a run may see: one claim, one member, nothing else."""

    member: Member
    submitted_on: date
    invoice_text: str
    attachments: tuple[str, ...]
    ledger: tuple[LedgerEntry, ...]
    seen: Extraction | None = Field(default=None, description="The last items a person was shown")


class Corrections(Frozen):
    """Values a person has set. They replace what was read and are never re-checked by a model.

    What is said about items is about the items of the last reading, the ones the person saw.
    """

    fields: InvoiceHeader = InvoiceHeader()
    categories: dict[Annotated[int, Field(ge=0, lt=MAX_ITEMS)], Category] = Field(default_factory=dict)
    confirmed: tuple[Annotated[str, Field(max_length=300)], ...] = Field(
        default=(),
        max_length=200,
        description="Findings about the document that a person read and accepted",
    )
    items: tuple[LineItem, ...] = Field(
        default=(), max_length=MAX_ITEMS, description="Items a person typed, in place of the ones read"
    )

    @model_validator(mode="before")
    @classmethod
    def _stored_before_0_3(cls, data: Any) -> Any:
        """Version 0.2 kept one tick for all findings. It cannot say which ones, so it says nothing."""
        return {k: v for k, v in data.items() if k != "lines_checked"} if isinstance(data, dict) else data


class Result(Frozen):
    """What a finished run concluded."""

    extraction: Extraction | None
    invoice: Invoice | None
    assessment: Assessment | None
    explanation: Explanation
    review_reasons: tuple[ReviewReason, ...]
    unverified: tuple[str, ...] = ()
    flagged_lines: tuple[int, ...] = ()
    model_calls: int = 0
    tool_calls: int = 0
    usage: Usage = Usage()


# With one of these, the model may have believed the document. Its own words are then not shown:
# "pay it in full" holds no number that a check could refuse.
_IN_DOUBT = {
    ReviewReason.INSTRUCTIONS_IN_DOCUMENT,
    ReviewReason.HIDDEN_CHARACTERS,
    ReviewReason.UNVERIFIED_EXTRACTION,
    ReviewReason.UNEXPLAINED_CONTENT,
}


class _BudgetExceededError(Exception):
    pass


class Analysis:
    """State of one run. Create it, then iterate over `steps()`; `result` is set at the end."""

    def __init__(
        self,
        claim: ClaimFile,
        provider: Provider,
        corrections: Corrections | None = None,
        retry_delay_seconds: float = 0.2,
    ) -> None:
        self._claim = claim
        self._provider = provider
        self._corrections = corrections or Corrections()
        self._retry_delay = retry_delay_seconds
        self._model_calls = 0
        self._tool_results: list[ToolResult] = []
        self._usage = Usage()
        self._review: list[ReviewReason] = []
        self._extraction: Extraction | None = None
        self._unverified: tuple[str, ...] = ()
        self._flagged: tuple[int, ...] = ()
        self.result: Result | None = None

    async def steps(self) -> AsyncIterator[Step]:
        try:
            async for step in self._read():
                yield step
            header, items = self._trusted()
            policy = self._find_policy(header.service_date)
            yield self._policy_step(policy, header.service_date)

            lines: tuple[InvoiceLine, ...] = ()
            async for item in self._investigate(policy, header, items):
                if isinstance(item, Step):
                    yield item
                else:
                    lines = item
        except ProviderUnavailableError:
            yield self._hand_over_after_outage()
            return

        invoice = Invoice(**header.model_dump(), lines=lines)
        started = time.perf_counter()
        assessment = assess(
            Facts(
                member=self._claim.member,
                policy=policy,
                invoice=invoice,
                submitted_on=self._claim.submitted_on,
                has_prescription="prescription" in self._claim.attachments,
                unread=self._unread(items),
                unexplained=self._unexplained(),
                confirmed=self._corrections.confirmed,
                ledger=self._claim.ledger,
            )
        )
        yield Step(
            stage="assess",
            kind="rules",
            name="rules.assess",
            status="ok",
            summary=f"{recommendation(assessment)}, after {_count(len(assessment.findings), 'check')}.",
            data={
                "policy": policy.id,
                "findings": [f.model_dump(mode="json") for f in assessment.findings],
            },
            duration_ms=_since(started),
        )

        text = plain_reasons(assessment).text
        async for explained in self._explain(assessment, policy):
            if isinstance(explained, Step):
                yield explained
            else:
                text = explained.text
        explanation = Explanation(text=text, clauses=assessment.clauses)

        self._review = list(dict.fromkeys([*assessment.review_reasons, *self._review]))
        self._finish(invoice, assessment, explanation)
        yield self._route_step()

    # --- Stages -----------------------------------------------------------------------

    async def _read(self) -> AsyncIterator[Step]:
        text = self._claim.invoice_text
        self._flagged = tuple(find_instructions(text))
        if self._flagged:
            self._review.append(ReviewReason.INSTRUCTIONS_IN_DOCUMENT)
        yield Step(
            stage="read",
            kind="check",
            name="document.instructions",
            status="warning" if self._flagged else "ok",
            summary=(
                f"{_count(len(self._flagged), 'line')} written like an instruction to the system "
                f"(line {', '.join(map(str, self._flagged))}). Treated as text, with no effect."
                if self._flagged
                else "No text in the document tries to instruct the system."
            ),
            data={"lines": list(self._flagged)},
        )
        if hidden := lines_with_hidden_characters(text):
            self._review.append(ReviewReason.HIDDEN_CHARACTERS)
            yield Step(
                stage="read",
                kind="check",
                name="document.characters",
                status="warning",
                summary=f"{_count(len(hidden), 'line')} with characters that do not show on a screen "
                f"(line {', '.join(map(str, hidden))}). Not accepted as evidence.",
                data={"lines": hidden},
            )

        extraction: Extraction | None = None
        async for attempt in self._call("read", "read_document", lambda: self._provider.read(text)):
            if isinstance(attempt, Step):
                yield attempt
            else:
                extraction = attempt.value
        if extraction is None:
            # Nothing usable was read. That is our problem, not the member's, so a person looks.
            self._review.append(ReviewReason.UNVERIFIED_EXTRACTION)
            extraction = Extraction.model_validate({"header": {}})

        extraction = self._with_items_seen(extraction)
        unverified = unverified_fields(text, extraction)
        extraction, corrected = self._apply_corrections(extraction)
        self._extraction = extraction
        self._unverified = tuple(
            f
            for f in unverified
            if f not in corrected and not ("lines" in corrected and f.startswith("lines."))
        )
        if self._unverified:
            self._review.append(ReviewReason.UNVERIFIED_EXTRACTION)
        yield Step(
            stage="read",
            kind="check",
            name="extraction.evidence",
            status="warning" if self._unverified else "ok",
            summary=(
                f"Not found in the document as quoted, so not used: {', '.join(self._unverified)}."
                if self._unverified
                else "Every value was found in the passage it was read from."
            ),
            data={"unverified": list(self._unverified), "corrected": sorted(corrected)},
        )

    def _trusted(self) -> tuple[InvoiceHeader, tuple[LineItem, ...]]:
        """What the rules may see. A value that is not in the document counts as missing."""
        assert self._extraction is not None  # noqa: S101 - set by _read
        missing = {f: None for f in self._unverified if not f.startswith("lines.")}
        lines_hold = len(missing) == len(self._unverified)
        header = self._extraction.header.model_copy(update=missing)
        return header, self._extraction.items if lines_hold else ()

    async def _investigate(
        self, policy: Policy, header: InvoiceHeader, items: tuple[LineItem, ...]
    ) -> AsyncIterator[Step | tuple[InvoiceLine, ...]]:
        # The policy is looked up for every treatment before the provider matches it. A real model
        # sometimes concluded from the name alone, and answered "unknown" to a plain filling.
        for treatment in dict.fromkeys(item.description for item in items):
            yield self._use_tool(
                UseTool(tool="search_policy", query=treatment), policy, requested_by="code"
            )

        conclusion: Conclude | None = None
        asked = 0
        while items and conclusion is None:
            action: UseTool | Conclude | None = None
            try:
                async for attempt in self._call(
                    "investigate",
                    "choose_action",
                    lambda: self._provider.act(items, header.provider_name, tuple(self._tool_results)),
                ):
                    if isinstance(attempt, Step):
                        yield attempt
                    else:
                        action = attempt.value
                if action is None:
                    break
                if isinstance(action, Conclude):
                    conclusion = action
                elif asked >= MAX_TOOL_CALLS:
                    raise _BudgetExceededError(f"{MAX_TOOL_CALLS} tool calls")
                else:
                    asked += 1
                    yield self._use_tool(action, policy, requested_by="agent")
            except _BudgetExceededError as exceeded:
                yield Step(
                    stage="investigate",
                    kind="check",
                    name="budget",
                    status="warning",
                    summary=f"Stopped after reaching the limit of {exceeded}.",
                )
                break

        called = {r.tool for r in self._tool_results}
        for tool in REQUIRED_TOOLS:
            if tool not in called:
                yield self._use_tool(UseTool(tool=tool), policy, requested_by="code")

        lines, missing = self._matched_lines(items, conclusion, policy)
        if missing:
            self._review.append(ReviewReason.UNVERIFIED_EXTRACTION)
        if items:
            yield Step(
                stage="investigate",
                kind="check",
                name="benefit.match",
                status="warning" if missing or any(line.alternatives for line in lines) else "ok",
                summary="; ".join(_match_summary(line, policy) for line in lines) + ".",
                data={"lines": [line.model_dump(mode="json") for line in lines]},
            )
        yield lines

    async def _explain(self, assessment: Assessment, policy: Policy) -> AsyncIterator[Step | Explanation]:
        if _IN_DOUBT & {*self._review, *assessment.review_reasons}:
            yield Step(
                stage="explain",
                kind="check",
                name="summary.withheld",
                status="ok",
                summary="The reading is in doubt, so code wrote the reasons and the model was not asked.",
            )
            yield plain_reasons(assessment)
            return
        clauses = tuple(policy.clause(ref) for ref in assessment.clauses)
        written: Explanation | None = None
        try:
            async for attempt in self._call(
                "explain", "write_summary", lambda: self._provider.explain(assessment, clauses)
            ):
                if isinstance(attempt, Step):
                    yield attempt
                else:
                    written = attempt.value
        except (ProviderUnavailableError, _BudgetExceededError):
            written = None

        problem = _explanation_problem(written, assessment) if written else "no summary was produced"
        yield Step(
            stage="explain",
            kind="check",
            name="summary.facts",
            status="warning" if problem else "ok",
            summary=(
                f"Replaced the summary with a plain one: {problem}."
                if problem
                else "Every number and clause in the summary comes from the assessment."
            ),
        )
        yield written if written and not problem else plain_reasons(assessment)

    # --- Provider calls ---------------------------------------------------------------

    async def _call[T](
        self, stage: Stage, name: str, request: Callable[[], Awaitable[Reply[T]]]
    ) -> AsyncIterator[Step | Reply[T]]:
        """Call the provider with a timeout, a bounded number of attempts and a global budget.

        Yields one step per attempt, then the reply. Yields no reply if the answer never fits
        the schema, and raises ProviderUnavailableError if the provider never answers.
        """
        for attempt in range(1, MAX_ATTEMPTS + 1):
            if self._model_calls >= MAX_MODEL_CALLS:
                raise _BudgetExceededError(f"{MAX_MODEL_CALLS} model calls")
            self._model_calls += 1
            started = time.perf_counter()
            error: Exception
            try:
                async with asyncio.timeout(CALL_TIMEOUT_SECONDS):
                    reply = await request()
            except ProviderUnavailableError as e:
                error = e
            except TimeoutError:
                error = ProviderUnavailableError("timed out")
            except (ProviderOutputError, ValidationError) as e:
                error = ProviderOutputError(str(e))
            else:
                self._usage = _add(self._usage, reply.usage)
                yield Step(
                    stage=stage,
                    kind="model",
                    name=name,
                    status="ok",
                    summary=_reply_summary(reply.value),
                    data={"provider": self._provider.name, "output": _dump(reply.value)},
                    duration_ms=_since(started),
                    attempt=attempt,
                    usage=reply.usage,
                )
                yield reply
                return

            yield Step(
                stage=stage,
                kind="model",
                name=name,
                status="error",
                summary=f"Attempt {attempt} of {MAX_ATTEMPTS} failed: {_problem(error)}",
                data={"provider": self._provider.name},
                duration_ms=_since(started),
                attempt=attempt,
            )
            if attempt == MAX_ATTEMPTS or isinstance(error, RequestRejectedError):
                if isinstance(error, ProviderUnavailableError):
                    raise error
                return
            await asyncio.sleep(self._retry_delay * 2 ** (attempt - 1))

    # --- Tools ------------------------------------------------------------------------

    def _use_tool(self, action: UseTool, policy: Policy, requested_by: Literal["agent", "code"]) -> Step:
        """Every tool is read-only and already bound to this claim. The provider only picks one."""
        started = time.perf_counter()
        data: dict[str, Any]
        match action.tool:
            case "search_policy":
                found = search_clauses(policy, action.query)
                summary = (
                    f"“{action.query}” matches " + ", ".join(f"§{c.ref} {c.title}" for c in found)
                    if found
                    else f"“{action.query}” matches no clause"
                )
                text = "\n".join(f"§{c.ref} {c.title}: {c.text}" for c in found) or "No clause found."
                data = {"query": action.query, "clauses": [c.ref for c in found], "policy": policy.id}
            case "list_past_reimbursements":
                entries = self._claim.ledger
                paid = sum(e.paid_cents for e in entries)
                summary = f"{_count(len(entries), 'past reimbursement')}, {euros(paid)} in total"
                text = (
                    "\n".join(f"{e.service_date} {e.category.value} {euros(e.paid_cents)}" for e in entries)
                    or "None."
                )
                data = {"entries": [e.model_dump(mode="json") for e in entries]}
            case "list_attachments":
                attachments = self._claim.attachments
                summary = f"Attached: {', '.join(attachments) or 'nothing'}"
                text = summary
                data = {"attachments": list(attachments)}
        self._tool_results.append(ToolResult(tool=action.tool, query=action.query, result=text))
        return Step(
            stage="investigate",
            kind="tool",
            name=action.tool,
            status="ok",
            summary=f"{summary}.",
            data={"requested_by": requested_by, **data},
            duration_ms=_since(started),
        )

    # --- Helpers ----------------------------------------------------------------------

    def _find_policy(self, service_date: date | None) -> Policy:
        code = self._claim.member.policy_code
        try:
            return policy_in_force(code, service_date or self._claim.submitted_on)
        except PolicyNotFoundError:
            # Care outside every known version: take the version in force at submission. The
            # cover rule then refuses the claim, because that version does not apply either.
            return policy_in_force(code, self._claim.submitted_on)

    def _policy_step(self, policy: Policy, service_date: date | None) -> Step:
        name = f"{policy.name} {policy.version}"
        if service_date is None:
            summary = f"{name} applies, based on the submission date."
        elif service_date >= policy.effective_from:
            summary = f"{name} applies, based on the date of care, {day(service_date)}."
        else:
            summary = f"No version is known for care on {day(service_date)}. {name} is the closest one."
        return Step(
            stage="investigate",
            kind="check",
            name="policy.version",
            status="warning" if service_date and service_date < policy.effective_from else "ok",
            summary=summary,
            data={"policy": policy.id},
        )

    def _with_items_seen(self, extraction: Extraction) -> Extraction:
        """Keep the items a person typed or commented on. A model may read others the next time."""
        seen, said = self._claim.seen, self._corrections
        evidence = {k: v for k, v in extraction.evidence.items() if not k.startswith("lines.")}
        if said.items:
            return extraction.model_copy(update={"items": said.items, "evidence": evidence})
        if seen is None or not (said.confirmed or said.categories):
            return extraction
        evidence |= {k: v for k, v in seen.evidence.items() if k.startswith("lines.")}
        return extraction.model_copy(update={"items": seen.items, "evidence": evidence})

    def _apply_corrections(self, extraction: Extraction) -> tuple[Extraction, set[str]]:
        fields = {name: value for name, value in self._corrections.fields if value is not None}
        header = extraction.header.model_copy(update=fields)
        if self._corrections.items:
            fields["lines"] = True
        return extraction.model_copy(update={"header": header}), set(fields)

    def _matched_lines(
        self, items: tuple[LineItem, ...], conclusion: Conclude | None, policy: Policy
    ) -> tuple[tuple[InvoiceLine, ...], list[int]]:
        matches = {m.index: m for m in conclusion.lines} if conclusion else {}
        lines: list[InvoiceLine] = []
        missing: list[int] = []
        for index, item in enumerate(items):
            alternatives: tuple[Category, ...] = ()
            if corrected := self._corrections.categories.get(index):
                category = corrected
            elif match := matches.get(index):
                category = match.category
                # The benefit is the one judgement left to the provider, among those the line names.
                # If it names another one too, a person chooses. If it names none, a person says
                # what it is. The wording is the invoice's, not what the provider made of it.
                named = categories_named_in(self._source(index) or item.description)
                excluded = category in named and category in policy.excluded_categories
                doubts = () if excluded or category is Category.UNKNOWN else named
                if not named:
                    category = Category.UNKNOWN
                alternatives = tuple(
                    dict.fromkeys(
                        a for a in (*match.alternatives, *doubts) if a not in (category, Category.UNKNOWN)
                    )
                )
            else:
                category = Category.UNKNOWN
                missing.append(index)
            lines.append(InvoiceLine(**item.model_dump(), category=category, alternatives=alternatives))
        return tuple(lines), missing

    def _unread(self, items: tuple[LineItem, ...]) -> tuple[str, ...]:
        """What the invoice may well show, and the reading did not establish."""
        fields = tuple(f for f in self._unverified if not f.startswith("lines."))
        # With no item, an amount anywhere but on the line of the total is one that nobody could read.
        total = self._extraction.evidence.get("total_cents") if self._extraction else None
        others = [
            number
            for number, line in enumerate(self._claim.invoice_text.splitlines(), start=1)
            if amounts_in(line) and (total is None or number != total.line)
        ]
        lost = len(fields) < len(self._unverified) or (not items and others)
        return (*fields, "lines") if lost else fields

    def _unexplained(self) -> tuple[Leftover, ...]:
        """What the invoice says beyond the reading."""
        if self._extraction is None:
            return ()
        return tuple(unexplained(self._claim.invoice_text, self._extraction, self._claim.ledger))

    def _source(self, index: int) -> str:
        """The invoice line an item was read from."""
        evidence = self._extraction.evidence.get(f"lines.{index}") if self._extraction else None
        return "".join(self._claim.invoice_text.splitlines()[evidence.line - 1 :][:1]) if evidence else ""

    def _hand_over_after_outage(self) -> Step:
        self._review.append(ReviewReason.MODEL_UNAVAILABLE)
        self._finish(
            None,
            None,
            Explanation(
                text="The AI did not answer, so nothing was decided. Run the analysis again.",
                clauses=(),
            ),
        )
        return self._route_step()

    def _finish(
        self, invoice: Invoice | None, assessment: Assessment | None, explanation: Explanation
    ) -> None:
        self.result = Result(
            extraction=self._extraction,
            invoice=invoice,
            assessment=assessment,
            explanation=explanation,
            review_reasons=tuple(dict.fromkeys(self._review)),
            unverified=self._unverified,
            flagged_lines=self._flagged,
            model_calls=self._model_calls,
            tool_calls=len(self._tool_results),
            usage=self._usage,
        )

    def _route_step(self) -> Step:
        reasons = list(dict.fromkeys(self._review))
        return Step(
            stage="route",
            kind="check",
            name="route",
            status="warning" if reasons else "ok",
            summary=(
                f"Needs a second look: {', '.join(r.value.replace('_', ' ') for r in reasons)}."
                if reasons
                else "Routine. Ready for a person to sign."
            ),
            data={"reasons": [r.value for r in reasons]},
        )


def _explanation_problem(explanation: Explanation, assessment: Assessment) -> str | None:
    """Reject a summary that mentions a number or a clause the rules did not produce."""
    # The writer sees every finding, so it may cite a clause that was checked and did not decide.
    clauses = {*assessment.clauses, *(f.clause for f in assessment.findings)}
    known = " ".join(
        [
            euros(assessment.payable_cents),
            euros(assessment.billed_cents),
            *(f.summary for f in assessment.findings),
            *(r.calculation for r in assessment.readings),
            *(euros(r.payable_cents) for r in assessment.readings),
            *clauses,
        ]
    )
    invented: set[Decimal] = numbers_in(explanation.text) - numbers_in(known)
    if invented:
        return f"it mentions {min(invented)}, which the rules did not produce"
    unknown = set(explanation.clauses) - clauses
    if unknown:
        return f"it cites §{min(unknown)}, which was not used"
    return None


def _problem(error: Exception) -> str:
    """Plain words. The original message may quote the document or name an account."""
    if isinstance(error, ProviderUnavailableError):
        return "the provider did not answer."
    return "the answer did not have the expected form."


_FOR_A_PERSON = {
    ReviewReason.UNVERIFIED_EXTRACTION: "Ask a person to read the invoice",
    ReviewReason.UNEXPLAINED_CONTENT: "Ask a person to compare the reading with the invoice",
    ReviewReason.AMBIGUOUS_BENEFIT: "Ask a person which benefit applies",
}


def recommendation(assessment: Assessment) -> str:
    """What to do, in words that no model wrote."""
    payable, billed = euros(assessment.payable_cents), euros(assessment.billed_cents)
    match assessment.outcome:
        case Outcome.APPROVE:
            return f"Pay {payable}"
        case Outcome.APPROVE_PARTIAL:
            return f"Pay {payable} of the {billed} billed"
        case Outcome.REJECT:
            return "Refuse"
        case Outcome.REQUEST_INFORMATION:
            return "Ask the member for a corrected or complete document"
        case Outcome.ESCALATE:
            return _FOR_A_PERSON[assessment.review_reasons[0]]


def _match_summary(line: InvoiceLine, policy: Policy) -> str:
    names = " or ".join(c.value.replace("_", " ") for c in (line.category, *line.alternatives))
    clause = _clause_for(line.category, policy)
    where = f" (§{clause})" if clause and not line.alternatives else ""
    return f"“{line.description}” matched to {names}{where}"


def _count(number: int, noun: str) -> str:
    return f"{number} {noun}" if number == 1 else f"{number} {noun}s"


def _clause_for(category: Category, policy: Policy) -> str | None:
    if category in policy.excluded_categories:
        return "5.1"
    benefit = policy.benefit(category)
    return benefit.clause if benefit else None


def _reply_summary(value: object) -> str:
    match value:
        case Extraction():
            read = sum(v is not None for _, v in value.header)
            total = len(InvoiceHeader.model_fields)
            return f"Read {read} of {total} details and {_count(len(value.items), 'treatment')}."
        case UseTool():
            return f"Asked for {value.tool}" + (f": “{value.query}”." if value.query else ".")
        case Conclude():
            return "Matched each line to a benefit."
        case _:
            return "Wrote a summary for the handler."


def _dump(value: object) -> Any:
    return value.model_dump(mode="json") if isinstance(value, Frozen) else None


def _add(a: Usage, b: Usage) -> Usage:
    cost = None if a.cost_usd is None and b.cost_usd is None else (a.cost_usd or 0) + (b.cost_usd or 0)
    return Usage(
        input_tokens=a.input_tokens + b.input_tokens,
        output_tokens=a.output_tokens + b.output_tokens,
        cost_usd=cost,
    )


def _since(started: float) -> float:
    return round((time.perf_counter() - started) * 1000, 2)
