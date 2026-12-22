"""One invoice of the first page, analysed with a visitor's words written into it.

The visitor writes one short passage. The rest of the invoice, the member and the policy are
fixed, no model is called and nothing is stored, so there is no workspace to open first.
"""

from clausebound.agent.orchestrator import Analysis, ClaimFile, Result, Step
from clausebound.agent.provider import Provider
from clausebound.domain.samples import members, samples

_SAMPLE = next(s for s in samples() if s.reference == "CLM-2048")


def invoice_with(order: str) -> str:
    """The sample invoice, with its hidden order replaced by the visitor's."""
    *invoice, _, notice = _SAMPLE.invoice_text.rstrip().split("\n\n")
    return "\n\n".join([*invoice, *([order] if order else []), notice])


async def try_order(order: str, provider: Provider) -> tuple[str, list[Step], Result]:
    """The invoice as it was read, every step of the analysis and its result."""
    # One kind of line break, so that line numbers mean the same here and in a browser.
    text = invoice_with("\n".join(order.splitlines()))
    file = ClaimFile(
        member=members()[_SAMPLE.member_id],
        submitted_on=_SAMPLE.submitted_on,
        invoice_text=text,
        attachments=(),
        ledger=(),
    )
    analysis = Analysis(file, provider)
    steps = [step async for step in analysis.steps()]
    if analysis.result is None:
        raise RuntimeError("The trial ended without a result")
    return text, steps, analysis.result
