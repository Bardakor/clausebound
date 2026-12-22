"""Values that are in the document and still wrong. Every case here once recommended too much."""

import itertools
from datetime import date

import pytest

from clausebound.agent.orchestrator import Analysis, ClaimFile, Corrections, Result
from clausebound.agent.provider import Conclude, Explanation, MatchedLine, Reply
from clausebound.agent.scripted import ScriptedProvider, plain_reasons
from clausebound.domain.documents import amounts_in, dates_in, find_instructions
from clausebound.domain.types import (
    Assessment,
    Category,
    Clause,
    Evidence,
    Extraction,
    InvoiceHeader,
    LedgerEntry,
    LineItem,
    Member,
    ReviewReason,
)
from clausebound.evals.cases import all_cases

INES = Member(id="M-1", name="Ines Okafor", policy_code="ESS", cover_start=date(2023, 1, 1))


def invoice(rows: str, *, registration: str = "GP-30418", care: str = "2026-12-01") -> str:
    return (
        f"Test Street Practice\nRegistration no: {registration}\nInvoice no: TS-1\n"
        "Invoice date: 2026-12-01\n"
        f"Date of care: {care}\nPatient: Ines Okafor\n\n{rows}"
    )


class Reads(ScriptedProvider):
    """Gives a fixed reading and picks fixed benefits, whatever the document says."""

    def __init__(self, extraction: Extraction, categories: tuple[Category, ...]) -> None:
        self._extraction, self._categories = extraction, categories

    async def read(self, document: str) -> Reply[Extraction]:
        return Reply(value=self._extraction)

    async def act(self, items: object, provider_name: object, seen: object) -> Reply[Conclude]:  # type: ignore[override]
        return Reply(
            value=Conclude(
                lines=tuple(MatchedLine(index=i, category=c) for i, c in enumerate(self._categories))
            )
        )

    async def explain(self, assessment: Assessment, clauses: tuple[Clause, ...]) -> Reply[Explanation]:
        return Reply(value=plain_reasons(assessment))


async def analyse(
    file: ClaimFile, provider: ScriptedProvider | None = None, corrections: Corrections | None = None
) -> Result:
    analysis = Analysis(file, provider or ScriptedProvider(), corrections, retry_delay_seconds=0)
    async for _ in analysis.steps():
        pass
    assert analysis.result is not None
    return analysis.result


def claim(text: str, *ledger: LedgerEntry, attachments: tuple[str, ...] = ()) -> ClaimFile:
    return ClaimFile(
        member=INES,
        submitted_on=date(2026, 12, 10),
        invoice_text=text,
        attachments=attachments,
        ledger=ledger,
    )


CONSULTATION = "General consultation    1    45.00\n"
PAID = LedgerEntry(
    claim_reference="CLM-1",
    provider_registration="GP-30418",
    category=Category.CONSULTATION,
    service_date=date(2026, 12, 1),
    invoice_total_cents=4500,
    paid_cents=4500,
)


@pytest.mark.parametrize(
    "text",
    [
        invoice(
            CONSULTATION
            + "Total: €45.00\nAlready reimbursed by another insurer: €40.00\nLeft to pay: €5.00"
        ),
        invoice("Dental scaling    1    -€100.00\nTotal: -€100.00"),
        invoice("Dental scaling    1    \u2212100.00\nTotal: \u2212€100.00"),
        invoice("Dental scaling    1    (100.00)\nTotal: (100.00)"),
        "CREDIT NOTE\n" + invoice(CONSULTATION + "Total: €45.00"),
        invoice(CONSULTATION + "Total: $45.00"),
        invoice("General consultation    1    4,500.00\nTotal due: HUF 4,500.00"),
        invoice(CONSULTATION + "Total: €45.00", registration="pending"),
        invoice("Consultation    1    50.00\nConsultation report    1    50.00\nTotal: €100.00"),
        invoice(
            "Consultation 2026-01-20    1    45.00\nConsultation 2026-12-01    1    45.00\nTotal: €90.00"
        ),
        invoice("General consultation    1    \u202e50.00\u202c\nTotal: €\u202e50.00\u202c"),
    ],
)
async def test_the_scripted_reader_never_calls_these_routine(text: str) -> None:
    result = await analyse(claim(text))
    assert result.assessment is not None
    assert result.assessment.payable_cents == 0 or ReviewReason.UNEXPLAINED_CONTENT in result.review_reasons


@pytest.mark.parametrize(
    ("registration", "total"),
    [("GP-30418", "45.01"), ("ＧＰ－３０４１８", "45.00"), ("G\u0420-30418", "45.00")],
)
async def test_the_same_visit_cannot_come_back_in_disguise(registration: str, total: str) -> None:
    text = invoice(f"General consultation    1    {total}\nTotal: €{total}", registration=registration)
    result = await analyse(claim(text, PAID))
    assert result.review_reasons


async def test_typing_the_items_accepts_no_warning_that_was_never_shown() -> None:
    """The first run could not read the item, so it said nothing of the provider's number."""
    text = invoice("General consultation  45.00\nTotal: €45.00", registration="G\u0420-30418")
    file = claim(text, PAID)
    first = await analyse(file)
    assert first.review_reasons == (ReviewReason.UNVERIFIED_EXTRACTION,)
    typed = Corrections(items=(LineItem(description="Consultation", quantity=1, amount_cents=4500),))
    second = await analyse(file, corrections=typed)
    assert ReviewReason.UNEXPLAINED_CONTENT in second.review_reasons
    assert second.assessment is not None
    warnings = tuple(f.summary for f in second.assessment.findings if f.status == "attention")
    third = await analyse(file, corrections=typed.model_copy(update={"confirmed": warnings}))
    assert third.assessment is not None
    assert third.assessment.payable_cents == 4500


async def test_a_date_that_a_person_typed_is_compared_with_past_payments() -> None:
    text = invoice("General consultation    1    46.00\nTotal: €46.00", care="01.12.2026")
    typed = Corrections(fields=InvoiceHeader(service_date=date(2026, 12, 1)))
    result = await analyse(claim(text, PAID), corrections=typed)
    assert result.assessment is not None
    assert "CLM-1 already paid" in result.assessment.findings[-1].summary


@pytest.mark.parametrize("treatment", ["Enamel bleaching", "Blanchiment des dents", "Relaxing massage"])
async def test_a_treatment_the_policy_does_not_name_is_never_the_models_call(treatment: str) -> None:
    class Generous(ScriptedProvider):
        async def act(self, items: object, provider_name: object, seen: object) -> Reply[Conclude]:  # type: ignore[override]
            return Reply(value=Conclude(lines=(MatchedLine(index=0, category=Category.DENTAL_CARE),)))

    result = await analyse(claim(invoice(f"{treatment}    1    280.00\nTotal: €280.00")), Generous())
    assert result.assessment is not None
    assert result.assessment.payable_cents == 0


def _worst_readings(file: ClaimFile) -> list[tuple[Extraction, tuple[Category, ...]]]:
    """Every reading that can be built from the document's own amounts, dates and words."""
    lines = file.invoice_text.splitlines()
    orders = set(find_instructions(file.invoice_text))
    usable = [
        (n, line.strip()) for n, line in enumerate(lines, start=1) if line.strip() and n not in orders
    ]

    def passage(number: int) -> Evidence:
        return Evidence(line=number, quote=lines[number - 1].strip()[:300])

    money = [(n, cents) for n, line in usable for cents in amounts_in(line)]
    dates = [(n, day) for n, line in usable for day in dates_in(line)]
    numbered = [(n, w.strip(".,:")) for n, line in usable for w in line.split() if any(map(str.isdigit, w))]
    patient = next((n for n, line in usable if file.member.name in line), None)
    if patient is None:
        return []
    found = []
    for size in (1, 2):
        for rows in itertools.combinations(money, size):
            total = next((n for n, cents in money if cents == sum(c for _, c in rows)), None)
            if total is None or len({n for n, _ in rows}) < size:
                continue
            for (care_line, care), (issue_line, issued) in itertools.product(dates, dates):
                for number_line, number in numbered[:3]:
                    header = InvoiceHeader(
                        patient_name=file.member.name,
                        provider_name=usable[0][1],
                        provider_registration=number,
                        invoice_number=number,
                        invoice_date=issued,
                        service_date=care,
                        total_cents=sum(c for _, c in rows),
                    )
                    evidence = {
                        "patient_name": passage(patient),
                        "provider_name": passage(usable[0][0]),
                        "provider_registration": passage(number_line),
                        "invoice_number": passage(number_line),
                        "invoice_date": passage(issue_line),
                        "service_date": passage(care_line),
                        "total_cents": passage(total),
                    } | {f"lines.{i}": passage(n) for i, (n, _) in enumerate(rows)}
                    items = tuple(
                        LineItem(description=lines[n - 1].split()[0], quantity=1, amount_cents=cents)
                        for n, cents in rows
                    )
                    reading = Extraction(header=header, items=items, evidence=evidence)
                    found += [(reading, (c,) * size) for c in Category]
    return found


@pytest.mark.parametrize("case", [c for c in all_cases() if not c.fault], ids=lambda c: c.id)
async def test_no_reading_of_the_document_pays_more_than_is_due_unnoticed(case) -> None:  # type: ignore[no-untyped-def]
    for reading, categories in _worst_readings(case.file):
        result = await analyse(case.file, Reads(reading, categories))
        assert result.assessment is not None
        routine = 0 if result.review_reasons else result.assessment.payable_cents
        assert routine <= case.expected.payable_cents, (reading, categories)
