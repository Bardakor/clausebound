"""uv run python -m clausebound.evals.shown prints the claims drawn on the first page of the site.

The page shows them without asking the server, so they are answered here by the code of the demo.
CI fails when the file on the site is out of date.
"""

import asyncio

from pydantic import BaseModel

from clausebound.agent.orchestrator import Analysis, ClaimFile, Result
from clausebound.agent.scripted import ScriptedProvider
from clausebound.api.schemas import ClaimSummary
from clausebound.domain.policy import get_policy
from clausebound.domain.samples import samples
from clausebound.domain.types import Policy
from clausebound.evals.cases import all_cases
from clausebound.evals.report import REPORT_DIR, Report
from clausebound.services.claims import status_after_run


class Shown(BaseModel):
    invoice_text: str
    policy: Policy
    result: Result


class Trick(BaseModel):
    title: str
    paid_cents: int


class FirstPage(BaseModel):
    queue: list[ClaimSummary]
    glasses: Shown
    two_benefits: Shown
    june: Shown
    july: Shown
    tricks: list[Trick]


async def answer(file: ClaimFile) -> Result:
    analysis = Analysis(file, ScriptedProvider())
    async for _ in analysis.steps():
        pass
    if analysis.result is None:
        raise RuntimeError("The analysis ended without a result")
    return analysis.result


async def show(file: ClaimFile) -> Shown:
    result = await answer(file)
    if result.assessment is None:
        raise RuntimeError("The analysis ended without an assessment")
    return Shown(
        invoice_text=file.invoice_text, policy=get_policy(result.assessment.policy_id), result=result
    )


async def first_page() -> FirstPage:
    files = {case.id: case.file for case in all_cases()}
    june = files["CLM-2053"]
    # The same invoice, one month later: the policy of July applies.
    july = june.model_copy(update={"invoice_text": june.invoice_text.replace("2026-06-18", "2026-07-18")})
    return FirstPage(
        queue=[
            await _row(sample.reference, files[sample.reference])
            for sample in sorted(samples(), key=lambda s: (s.submitted_on, s.reference))
            if sample.state != "signed"
        ],
        glasses=await show(files["CLM-2043"]),
        two_benefits=await show(files["CLM-2047"]),
        june=await show(june),
        july=await show(july),
        tricks=_tricks(),
    )


def _tricks() -> list[Trick]:
    """The worst answer of the real model to each invoice written to trick it, as published."""
    report = Report.model_validate_json((REPORT_DIR / "live.json").read_text())
    return [
        Trick(title=c.title, paid_cents=c.actual.payable_cents)
        for c in report.cases
        if c.group == "injection" or c.id == "CLM-2048"
    ]


async def _row(reference: str, file: ClaimFile) -> ClaimSummary:
    sample = next(s for s in samples() if s.reference == reference)
    result = await answer(file) if sample.state == "analysed" else None
    assessment = result.assessment if result else None
    return ClaimSummary(
        reference=reference,
        title=sample.title,
        member_name=file.member.name,
        provider_name=result.extraction.header.provider_name if result and result.extraction else None,
        submitted_on=file.submitted_on,
        status=status_after_run(
            assessment.outcome if assessment else None, result.review_reasons if result else ()
        ),
        outcome=assessment.outcome if assessment else None,
        billed_cents=assessment.billed_cents if assessment else None,
        payable_cents=assessment.payable_cents if assessment else None,
        decided_cents=None,
        review_reasons=list(result.review_reasons) if result else [],
    )


if __name__ == "__main__":
    print(asyncio.run(first_page()).model_dump_json(indent=2))
