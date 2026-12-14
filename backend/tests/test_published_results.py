from pathlib import Path

from clausebound.evals.report import load_reports

README = Path(__file__).parents[2] / "README.md"


def test_the_readme_shows_the_published_results() -> None:
    readme = README.read_text()
    for metric in load_reports().deterministic.metrics:
        assert f"| {metric.label} | {metric.passed}/{metric.total} |" in readme
