from pathlib import Path

from clausebound.evals.report import load_reports

README = Path(__file__).parents[2] / "README.md"


def test_the_readme_shows_the_published_results() -> None:
    readme = README.read_text()
    reports = load_reports()
    assert reports.live
    for live, scripted in zip(reports.live.metrics, reports.deterministic.metrics, strict=True):
        row = f"| {live.label} | {live.passed}/{live.total} | {scripted.passed}/{scripted.total} |"
        assert row in readme
