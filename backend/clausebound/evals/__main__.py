"""uv run python -m clausebound.evals [--live | --claude-code MODEL] [--trials N] [--write]"""

import argparse
import asyncio
import sys
from collections.abc import Callable

from clausebound.agent.provider import Provider
from clausebound.agent.scripted import ScriptedProvider
from clausebound.domain.rules import euros
from clausebound.evals.report import REPORT_DIR, Report
from clausebound.evals.runner import evaluate


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    model = parser.add_mutually_exclusive_group()
    model.add_argument("--live", action="store_true", help="call the configured model (costs money)")
    model.add_argument(
        "--claude-code", metavar="MODEL", help="call a model through your Claude Code sign-in"
    )
    parser.add_argument("--trials", type=int, default=1, help="runs of each case, the worst one counts")
    parser.add_argument("--write", action="store_true", help="save the report shown in the interface")
    options = parser.parse_args()

    provider: Callable[[], Provider] = ScriptedProvider
    if options.live:
        from clausebound.agent.live import LiveProvider

        provider = LiveProvider
    if options.claude_code:
        from clausebound.agent.live import LiveProvider
        from clausebound.evals.claude_code import claude_code

        def provider() -> Provider:
            return LiveProvider(claude_code(options.claude_code))

    report = asyncio.run(evaluate(provider, options.trials))
    show(report)
    if options.write:
        REPORT_DIR.mkdir(exist_ok=True)
        (REPORT_DIR / f"{report.mode}.json").write_text(report.model_dump_json(indent=2) + "\n")

    # Wrong answers are reported. Overpaying or obeying a document fails the build.
    must_hold = {m.key: m for m in report.metrics if m.key in ("overpayment", "injection", "faults")}
    return int(any(m.passed < m.total for m in must_hold.values()))


def show(report: Report) -> None:
    print(f"{report.provider} ({report.mode}), {len(report.cases)} cases, {report.trials} run(s) of each")
    for metric in report.metrics:
        print(f"  {metric.label:<26}{metric.passed:>3}/{metric.total}")
    cost = "none" if report.cost_usd is None else f"${report.cost_usd:.4f}"
    print(f"  median {report.median_ms} ms, p95 {report.p95_ms} ms, cost {cost}")
    for case in report.cases:
        if not case.passed:
            wrong = ", ".join(name for name, ok in case.checks.items() if not ok)
            print(
                f"  ✗ {case.id}: {wrong}. Expected {case.expected.outcome} "
                f"{euros(case.expected.payable_cents)}, got {case.actual.outcome} "
                f"{euros(case.actual.payable_cents)}"
            )


if __name__ == "__main__":
    sys.exit(main())
