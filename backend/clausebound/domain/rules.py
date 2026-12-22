"""The deterministic rules engine.

`assess` is a pure function: the same facts always give the same assessment. It is the only
code that computes an amount or chooses an outcome. No model output reaches it except the
extracted invoice, whose values are checked here like any other untrusted input.
"""

import re
import unicodedata
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta

from pydantic import Field

from clausebound.domain.types import (
    Assessment,
    Benefit,
    Category,
    Finding,
    FindingStatus,
    Frozen,
    Invoice,
    InvoiceLine,
    LedgerEntry,
    Leftover,
    LineResult,
    Member,
    Outcome,
    Policy,
    Reading,
    ReviewReason,
)


class Facts(Frozen):
    """Everything a decision depends on."""

    member: Member
    policy: Policy
    invoice: Invoice
    submitted_on: date
    has_prescription: bool
    unread: tuple[str, ...] = Field(
        default=(), description="Fields the document may well show, but that no reading of it confirmed"
    )
    unexplained: tuple[Leftover, ...] = Field(
        default=(), description="What the document says beyond the invoice that was read, in sentences"
    )
    confirmed: tuple[str, ...] = Field(
        default=(), description="Which of those sentences a person has read and accepted"
    )
    ledger: tuple[LedgerEntry, ...] = ()


@dataclass(frozen=True)
class _DatedInvoice:
    """An invoice whose required fields are known to be present."""

    invoice: Invoice
    registration: str
    invoice_date: date
    service_date: date
    total_cents: int


def assess(facts: Facts) -> Assessment:
    document, findings = _check_document(facts)
    billed = facts.invoice.total_cents or 0

    def conclude(
        outcome: Outcome,
        *,
        payable: int = 0,
        lines: Sequence[LineResult] = (),
        readings: Sequence[Reading] = (),
        because: ReviewReason | None = None,
    ) -> Assessment:
        reasons = _review_reasons(facts.policy, outcome, payable)
        return Assessment(
            policy_id=facts.policy.id,
            outcome=outcome,
            payable_cents=payable,
            billed_cents=billed,
            findings=tuple(findings),
            lines=tuple(lines),
            readings=tuple(readings),
            review_reasons=(because, *reasons) if because else reasons,
        )

    if facts.unread:
        # Our reading failed, not the invoice. The member has nothing to send again.
        findings = [_unread(facts.unread)]
        return conclude(Outcome.ESCALATE, because=ReviewReason.UNVERIFIED_EXTRACTION)

    if document is None or _failed(findings):
        return conclude(Outcome.REQUEST_INFORMATION)

    findings += _check_eligibility(facts, document)
    if _failed(findings):
        return conclude(Outcome.REJECT)

    leftovers = (*_split_visits(facts), *facts.unexplained)
    if unexplained := [one for one in leftovers if one.summary not in facts.confirmed]:
        findings += [_unexplained(one) for one in _shown(unexplained)]
        return conclude(Outcome.ESCALATE, because=ReviewReason.UNEXPLAINED_CONTENT)

    unclear = next(((i, line) for i, line in enumerate(facts.invoice.lines) if _is_unclear(line)), None)
    if unclear:
        index, line = unclear
        options = (line.category, *line.alternatives) if line.alternatives else ()
        findings.append(
            Finding(
                rule="benefit.single_match",
                status="attention",
                clause="6.1",
                summary=(
                    f"“{line.description}” could be {' or '.join(_label(c) for c in options)}. "
                    "The policy does not settle it."
                    if options
                    else f"“{line.description}” does not match any benefit in the policy."
                ),
                fields=(f"lines.{index}",),
            )
        )
        return conclude(
            Outcome.ESCALATE,
            readings=[_read_as(facts, document, index, c) for c in options],
            because=ReviewReason.AMBIGUOUS_BENEFIT,
        )

    prescriptions = _check_prescriptions(facts)
    findings += prescriptions
    if _failed(prescriptions):
        return conclude(Outcome.REQUEST_INFORMATION)

    waiting = _check_waiting_periods(facts, document)
    findings += waiting
    if _failed(waiting):
        return conclude(Outcome.REJECT)

    lines = _price_lines(facts, document.service_date)
    findings += [_line_finding(line, facts.invoice.lines[line.index].description) for line in lines]
    payable = sum(line.payable_cents for line in lines)

    if payable == 0:
        return conclude(Outcome.REJECT, lines=lines)
    limited = any(line.limited_by != "none" for line in lines)
    outcome = Outcome.APPROVE_PARTIAL if limited else Outcome.APPROVE
    if payable > facts.policy.review_threshold_cents:
        findings.append(
            Finding(
                rule="review.amount",
                status="attention",
                clause="6.1",
                summary=(
                    f"{euros(payable)} is above the "
                    f"{euros(facts.policy.review_threshold_cents)} limit for a routine payment."
                ),
            )
        )
    return conclude(outcome, payable=payable, lines=lines)


# --- Document -------------------------------------------------------------------------

FIELD_NAMES = {
    "patient_name": "patient name",
    "provider_name": "provider name",
    "provider_registration": "provider registration number",
    "invoice_number": "invoice number",
    "invoice_date": "invoice date",
    "service_date": "date of care",
    "total_cents": "total",
    "lines": "itemised description",
}


def _check_document(facts: Facts) -> tuple[_DatedInvoice | None, list[Finding]]:
    invoice = facts.invoice
    missing = [f for f in FIELD_NAMES if getattr(invoice, f) in (None, "", ())]
    # "pending" or "N/A" fills the space without giving a number.
    numbers = ("provider_registration", "invoice_number")
    missing += [f for f in numbers if f not in missing and not re.search(r"\d", getattr(invoice, f))]
    if (
        missing
        or invoice.provider_registration is None
        or invoice.invoice_date is None
        or invoice.service_date is None
        or invoice.total_cents is None
    ):
        return None, [
            Finding(
                rule="document.complete",
                status="fail",
                clause="3.1",
                summary=f"Missing from the invoice: {', '.join(FIELD_NAMES[f] for f in missing)}.",
                fields=tuple(missing),
            )
        ]

    complete = Finding(
        rule="document.complete",
        status="pass",
        clause="3.1",
        summary="The invoice shows every required item.",
    )
    document = _DatedInvoice(
        invoice=invoice,
        registration=invoice.provider_registration,
        invoice_date=invoice.invoice_date,
        service_date=invoice.service_date,
        total_cents=invoice.total_cents,
    )
    return document, [
        complete,
        _check_patient(facts),
        _check_dates(facts, document),
        _check_total(document),
    ]


def _check_patient(facts: Facts) -> Finding:
    patient, member = facts.invoice.patient_name or "", facts.member.name
    matches = patient.casefold().split() == member.casefold().split()
    return Finding(
        rule="document.patient",
        status="pass" if matches else "fail",
        clause="3.1",
        summary=(
            f"The invoice is in the name of {member}."
            if matches
            else f"The invoice is in the name of {patient}, but the claim is for {member}."
        ),
        fields=("patient_name",),
    )


def _check_dates(facts: Facts, document: _DatedInvoice) -> Finding:
    problem = None
    if document.service_date > document.invoice_date:
        problem = (
            f"Care is dated {day(document.service_date)}, after the invoice ({day(document.invoice_date)})."
        )
    elif document.invoice_date > facts.submitted_on:
        problem = (
            f"The invoice is dated {day(document.invoice_date)}, after the claim was submitted "
            f"({day(facts.submitted_on)})."
        )
    return Finding(
        rule="document.dates",
        status="fail" if problem else "pass",
        clause="3.2",
        summary=problem or "Care, invoice and submission dates are in order.",
        fields=("service_date", "invoice_date"),
    )


def _check_total(document: _DatedInvoice) -> Finding:
    added = sum(line.amount_cents for line in document.invoice.lines)
    matches = added == document.total_cents
    return Finding(
        rule="document.total",
        status="pass" if matches else "fail",
        clause="3.2",
        summary=(
            f"Items add up to the total of {euros(added)}."
            if matches
            else f"Items add up to {euros(added)}, but the total says {euros(document.total_cents)}."
        ),
        fields=("total_cents",),
    )


def _unread(fields: Sequence[str]) -> Finding:
    names = ", ".join(FIELD_NAMES[f] for f in fields)
    return Finding(
        rule="document.read",
        status="attention",
        clause="3.1",
        summary=f"The reader could not confirm this on the invoice: {names}.",
        fields=tuple(fields),
    )


def _shown(leftovers: Sequence[Leftover]) -> list[Leftover]:
    """A few at a time, the gravest first, so that a person reads them. The others come next."""
    shown = list(leftovers[:8])
    if more := len(leftovers) - len(shown):
        shown.append(Leftover(summary=f"There are {more} more."))
    return shown


def _unexplained(leftover: Leftover) -> Finding:
    return Finding(
        rule="document.accounted_for",
        status="attention",
        clause="3.2",
        summary=leftover.summary,
        line=leftover.line,
    )


def _split_visits(facts: Facts) -> list[Leftover]:
    """An invoice gives one date of care, so two lines may be two visits, or one billed twice."""
    categories = [line.category for line in facts.invoice.lines]
    return [
        Leftover(
            summary=f"{categories.count(b.category)} lines are for {_label(b.category)}, and each "
            f"would get its own limit of {euros(b.unit_cap_cents)}. It may be one visit."
        )
        for b in facts.policy.benefits
        if b.unit_cap_cents is not None and categories.count(b.category) > 1
    ]


# --- Eligibility ----------------------------------------------------------------------


def _check_eligibility(facts: Facts, document: _DatedInvoice) -> list[Finding]:
    return [
        _check_cover(facts, document.service_date),
        _check_deadline(facts, document.service_date),
        _check_duplicate(facts, document),
    ]


def _check_cover(facts: Facts, service_date: date) -> Finding:
    member, policy = facts.member, facts.policy
    if service_date < member.cover_start:
        problem = f"Cover started on {day(member.cover_start)}, after the care on {day(service_date)}."
    elif member.cover_end and service_date > member.cover_end:
        problem = f"Cover ended on {day(member.cover_end)}, before the care on {day(service_date)}."
    elif not policy.effective_from <= service_date <= (policy.effective_to or date.max):
        problem = f"{policy.name} {policy.version} does not apply to care on {day(service_date)}."
    else:
        problem = None
    return Finding(
        rule="coverage.active",
        status="fail" if problem else "pass",
        clause="2.1",
        summary=problem or f"Cover was active on {day(service_date)}.",
        fields=("service_date",),
    )


def _check_deadline(facts: Facts, service_date: date) -> Finding:
    limit = facts.policy.submission_deadline_days
    elapsed = (facts.submitted_on - service_date).days
    return Finding(
        rule="claim.deadline",
        status="pass" if elapsed <= limit else "fail",
        clause="2.2",
        summary=f"Submitted {elapsed} days after care. The limit is {limit}.",
        fields=("service_date",),
    )


def _check_duplicate(facts: Facts, document: _DatedInvoice) -> Finding:
    match = next(
        (
            entry
            for entry in facts.ledger
            if same_reference_form(entry.provider_registration)
            == same_reference_form(document.registration)
            and entry.service_date == document.service_date
            and entry.invoice_total_cents == document.total_cents
        ),
        None,
    )
    return Finding(
        rule="claim.duplicate",
        status="fail" if match else "pass",
        clause="3.3",
        summary=(
            f"Same provider, date of care and amount as {match.claim_reference}, already "
            f"reimbursed {euros(match.paid_cents)}."
            if match
            else "No earlier claim has the same provider, date of care and amount."
        ),
        fields=("provider_registration", "service_date", "total_cents"),
    )


def same_reference_form(text: str) -> str:
    """Case, spaces, punctuation and full-width letters do not make another reference."""
    return re.sub(r"[\W_]", "", unicodedata.normalize("NFKC", text)).casefold()


# --- Benefits -------------------------------------------------------------------------


def _is_unclear(line: InvoiceLine) -> bool:
    return bool(line.alternatives) or line.category is Category.UNKNOWN


def _check_prescriptions(facts: Facts) -> list[Finding]:
    needing = {
        b.category: b
        for line in facts.invoice.lines
        if (b := facts.policy.benefit(line.category)) and b.prescription_required
    }
    return [
        Finding(
            rule="benefit.prescription",
            status="pass" if facts.has_prescription else "fail",
            clause=benefit.clause,
            summary=(
                "A prescription is attached. Nobody has read it: check who and what it is for."
                if facts.has_prescription
                else f"{_label(category).capitalize()} needs a prescription and none is attached."
            ),
        )
        for category, benefit in needing.items()
    ]


def _check_waiting_periods(facts: Facts, document: _DatedInvoice) -> list[Finding]:
    findings = []
    seen: set[Category] = set()
    for line in facts.invoice.lines:
        benefit = facts.policy.benefit(line.category)
        if benefit is None or not benefit.waiting_period_days or line.category in seen:
            continue
        seen.add(line.category)
        opens = facts.member.cover_start + timedelta(days=benefit.waiting_period_days)
        served = document.service_date >= opens
        findings.append(
            Finding(
                rule="benefit.waiting_period",
                status="pass" if served else "fail",
                clause=benefit.clause,
                summary=(
                    f"{_label(line.category).capitalize()} is covered from {day(opens)}, after "
                    f"{benefit.waiting_period_days} days of cover. Care was on "
                    f"{day(document.service_date)}."
                ),
                fields=("service_date",),
            )
        )
    return findings


def _price_lines(facts: Facts, service_date: date) -> list[LineResult]:
    """Price each line in order, carrying what is left of each annual cap forward."""
    spent: dict[Category, int] = {}
    for entry in facts.ledger:
        if entry.service_date.year == service_date.year:
            spent[entry.category] = spent.get(entry.category, 0) + entry.paid_cents

    results = []
    for index, line in enumerate(facts.invoice.lines):
        benefit = facts.policy.benefit(line.category)
        if benefit is None:
            results.append(
                LineResult(
                    index=index,
                    category=line.category,
                    clause="5.1",
                    billed_cents=line.amount_cents,
                    payable_cents=0,
                    limited_by="excluded",
                    calculation="Not covered by this policy",
                )
            )
            continue
        result = _price(index, line, benefit, spent.get(line.category, 0))
        spent[line.category] = spent.get(line.category, 0) + result.payable_cents
        results.append(result)
    return results


def _price(index: int, line: InvoiceLine, benefit: Benefit, spent: int) -> LineResult:
    # Round half up to the cent using integers only.
    payable = (line.amount_cents * benefit.rate_percent + 50) // 100
    steps = [f"{benefit.rate_percent}% of {euros(line.amount_cents)} is {euros(payable)}"]
    limited_by: str = "none"

    if benefit.unit_cap_cents is not None:
        cap = benefit.unit_cap_cents * line.quantity
        if payable > cap:
            payable, limited_by = cap, "unit_cap"
            times = f"{line.quantity} × " if line.quantity > 1 else ""
            steps.append(f"limited to {times}{euros(benefit.unit_cap_cents)}")
    if benefit.annual_cap_cents is not None:
        left = max(benefit.annual_cap_cents - spent, 0)
        if payable > left:
            payable, limited_by = left, "annual_cap"
            yearly = f"{euros(benefit.annual_cap_cents)} yearly limit"
            steps.append(
                f"limited to the {euros(left)} left of the {yearly}"
                if left
                else f"but the {yearly} is used up"
            )
    return LineResult.model_validate(
        {
            "index": index,
            "category": line.category,
            "clause": benefit.clause,
            "billed_cents": line.amount_cents,
            "payable_cents": payable,
            "limited_by": limited_by,
            "calculation": ", ".join(steps),
        }
    )


_LINE_STATUS: dict[str, FindingStatus] = {
    "none": "pass",
    "unit_cap": "attention",
    "annual_cap": "attention",
    "excluded": "fail",
}


def _line_finding(line: LineResult, description: str) -> Finding:
    return Finding(
        rule="benefit.covered" if line.limited_by == "excluded" else "benefit.amount",
        status=_LINE_STATUS[line.limited_by],
        clause=line.clause,
        summary=f"{description}: {line.calculation}.",
        fields=(f"lines.{line.index}",),
    )


def _read_as(facts: Facts, document: _DatedInvoice, index: int, category: Category) -> Reading:
    """Price the claim with one unclear item settled. Other unclear items are not counted yet."""
    item = facts.invoice.lines[index].model_copy(update={"category": category, "alternatives": ()})
    lines = [item if i == index else line for i, line in enumerate(facts.invoice.lines)]
    clear = tuple(line for line in lines if not _is_unclear(line))
    settled = facts.model_copy(update={"invoice": facts.invoice.model_copy(update={"lines": clear})})

    benefit = facts.policy.benefit(category)
    clause = benefit.clause if benefit else "5.1"
    checks = [*_check_prescriptions(settled), *_check_waiting_periods(settled, document)]
    if blocked := next((f for f in checks if f.status == "fail"), None):
        reason = blocked.summary.removesuffix(".")
        return Reading(category=category, clause=clause, payable_cents=0, calculation=reason)
    priced = _price_lines(settled, document.service_date)
    waiting = [f"“{line.description}” is not counted yet" for line in lines if _is_unclear(line)]
    return Reading(
        category=category,
        clause=clause,
        payable_cents=sum(p.payable_cents for p in priced),
        calculation="; ".join([*(p.calculation for p in priced), *waiting]),
    )


# --- Review ---------------------------------------------------------------------------


def _review_reasons(policy: Policy, outcome: Outcome, payable: int) -> tuple[ReviewReason, ...]:
    reasons = []
    if outcome is Outcome.REJECT:
        reasons.append(ReviewReason.ADVERSE_OUTCOME)
    if payable > policy.review_threshold_cents:
        reasons.append(ReviewReason.AMOUNT_OVER_THRESHOLD)
    return tuple(reasons)


def _failed(findings: Sequence[Finding]) -> bool:
    return any(f.status == "fail" for f in findings)


def _label(category: Category) -> str:
    return category.value.replace("_", " ")


def day(value: date) -> str:
    return f"{value.day} {value:%b %Y}"


def euros(cents: int) -> str:
    return f"€{cents // 100:,}.{cents % 100:02d}"
