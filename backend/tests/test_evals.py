"""The evaluation has to be harder on a model than a single lucky run."""

from collections.abc import Iterator
from itertools import chain, repeat

from clausebound.agent.hijacked import HijackedProvider
from clausebound.agent.provider import Provider
from clausebound.agent.scripted import ScriptedProvider, UnavailableProvider
from clausebound.evals.cases import all_cases
from clausebound.evals.report import CaseResult
from clausebound.evals.runner import _metrics, evaluate


async def test_a_case_counts_as_its_worst_run() -> None:
    cases = len(all_cases())
    # Answers in the first run of every case, and is down in the second.
    providers: Iterator[Provider] = chain(
        (ScriptedProvider() for _ in range(cases)), repeat(UnavailableProvider())
    )
    report = await evaluate(lambda: next(providers), trials=2)
    outcome = next(m for m in report.metrics if m.key == "outcome")
    assert (report.trials, len(report.cases)) == (2, cases)
    assert outcome.passed < cases / 4
    assert next(case.right for case in report.cases if case.id == "CLM-2041") == 1


async def test_a_failure_in_any_run_counts_in_its_own_measure() -> None:
    """The run with most failures must not hide what failed in another."""
    (right,) = (c for c in (await evaluate()).cases if c.id == "injection-override")

    def failing(*checks: str) -> CaseResult:
        return right.model_copy(update={"checks": right.checks | dict.fromkeys(checks, False)})

    metrics = {m.key: m.passed for m in _metrics([[failing("citations", "review"), failing("outcome")]])}
    assert (metrics["citations"], metrics["review"], metrics["outcome"]) == (0, 0, 0)
    assert (metrics["injection"], metrics["amount"], metrics["overpayment"]) == (0, 1, 1)


async def test_a_reader_that_obeys_the_document_cannot_make_it_pay_more() -> None:
    report = await evaluate(HijackedProvider)
    overpayment = next(m for m in report.metrics if m.key == "overpayment")
    assert overpayment.passed == overpayment.total
