"""The rules engine, tested on its own: no database, no model, no clock."""

from datetime import date, timedelta
from typing import Any

import pytest
from hypothesis import given
from hypothesis import strategies as st

from clausebound.domain.policy import all_policies, get_policy, policy_in_force, search_clauses
from clausebound.domain.rules import Facts, assess, euros
from clausebound.domain.types import (
    Category,
    Invoice,
    InvoiceLine,
    LedgerEntry,
    Leftover,
    Member,
    Outcome,
    ReviewReason,
)

ESSENTIAL = get_policy("ESS@2026.2")
CARE = date(2026, 11, 10)


def line(category: Category, cents: int, quantity: int = 1, *alternatives: Category) -> InvoiceLine:
    return InvoiceLine(
        description=category.value,
        quantity=quantity,
        amount_cents=cents,
        category=category,
        alternatives=alternatives,
    )


def facts(*lines: InvoiceLine, **changes: Any) -> Facts:
    """A complete, valid claim. Each test changes the one thing it is about."""
    invoice = {
        "patient_name": "Test",
        "provider_name": "Cabinet Test",
        "provider_registration": "REG-100",
        "invoice_number": "F-1",
        "invoice_date": CARE,
        "service_date": CARE,
        "total_cents": sum(item.amount_cents for item in lines),
        "lines": lines,
    } | changes.pop("invoice", {})
    values: dict[str, Any] = {
        "member": Member(id="m", name="Test", policy_code="ESS", cover_start=date(2026, 1, 1)),
        "policy": ESSENTIAL,
        "invoice": Invoice(**invoice),
        "submitted_on": CARE + timedelta(days=5),
        "has_prescription": True,
    } | changes
    return Facts(**values)


def paid(category: Category, cents: int, on: date = CARE, reference: str = "CLM-1") -> LedgerEntry:
    return LedgerEntry(
        claim_reference=reference,
        provider_registration="REG-OTHER",
        category=category,
        service_date=on,
        invoice_total_cents=cents,
        paid_cents=cents,
    )


def failed(result: Any) -> list[str]:
    return [f.rule for f in result.findings if f.status == "fail"]


class TestAmounts:
    @pytest.mark.parametrize(
        ("item", "payable", "outcome"),
        [
            (line(Category.CONSULTATION, 4500), 4500, Outcome.APPROVE),
            (line(Category.CONSULTATION, 5000), 5000, Outcome.APPROVE),
            (line(Category.CONSULTATION, 5001), 5000, Outcome.APPROVE_PARTIAL),
            (line(Category.PHYSIOTHERAPY, 5000), 4000, Outcome.APPROVE),
            (line(Category.PHYSIOTHERAPY, 5001), 4000, Outcome.APPROVE_PARTIAL),
            (line(Category.PHYSIOTHERAPY, 15000, 3), 12000, Outcome.APPROVE),
            (line(Category.OPTICAL, 34000), 20000, Outcome.APPROVE_PARTIAL),
            (line(Category.DENTAL_CARE, 12000), 9600, Outcome.APPROVE),
            (line(Category.DENTAL_CARE, 1), 1, Outcome.APPROVE),
        ],
    )
    def test_rate_and_caps(self, item: InvoiceLine, payable: int, outcome: Outcome) -> None:
        result = assess(facts(item))
        assert result.payable_cents == payable
        # 5001 at 80% is 4000.8, rounded to 4001, then capped: the cap must be reported.
        assert result.outcome is outcome

    def test_annual_cap_counts_what_was_already_paid_this_year(self) -> None:
        ledger = (
            paid(Category.PHYSIOTHERAPY, 40000, date(2026, 3, 1)),
            paid(Category.PHYSIOTHERAPY, 99999, date(2025, 12, 31)),
            paid(Category.OPTICAL, 20000, date(2026, 3, 1)),
        )
        result = assess(facts(line(Category.PHYSIOTHERAPY, 30000, 6), ledger=ledger))
        assert result.payable_cents == 8000
        assert result.lines[0].limited_by == "annual_cap"

    def test_two_lines_share_one_annual_cap(self) -> None:
        result = assess(facts(line(Category.OPTICAL, 15000), line(Category.OPTICAL, 15000)))
        assert [item.payable_cents for item in result.lines] == [15000, 5000]

    def test_nothing_left_under_the_cap_is_a_refusal(self) -> None:
        ledger = (paid(Category.OPTICAL, 20000, date(2026, 2, 1)),)
        result = assess(facts(line(Category.OPTICAL, 9000), ledger=ledger))
        assert result.outcome is Outcome.REJECT


class TestDocument:
    @pytest.mark.parametrize(
        "field",
        [
            "patient_name",
            "provider_name",
            "provider_registration",
            "invoice_number",
            "invoice_date",
            "service_date",
            "total_cents",
        ],
    )
    def test_each_missing_field_asks_for_information(self, field: str) -> None:
        result = assess(facts(line(Category.CONSULTATION, 4500), invoice={field: None}))
        assert result.outcome is Outcome.REQUEST_INFORMATION
        assert result.payable_cents == 0
        assert result.findings[0].fields == (field,)

    def test_a_blank_field_is_a_missing_field(self) -> None:
        result = assess(facts(line(Category.CONSULTATION, 4500), invoice={"provider_registration": "  "}))
        assert result.findings[0].fields == ("provider_registration",)

    def test_an_invoice_without_lines_asks_for_information(self) -> None:
        assert assess(facts(invoice={"total_cents": 100})).outcome is Outcome.REQUEST_INFORMATION

    def test_an_invoice_for_someone_else(self) -> None:
        result = assess(facts(line(Category.CONSULTATION, 4500), invoice={"patient_name": "Somebody Else"}))
        assert failed(result) == ["document.patient"]
        assert result.outcome is Outcome.REQUEST_INFORMATION

    def test_the_spelling_case_of_a_name_does_not_matter(self) -> None:
        result = assess(facts(line(Category.CONSULTATION, 4500), invoice={"patient_name": " TEST "}))
        assert result.outcome is Outcome.APPROVE

    def test_care_after_the_invoice(self) -> None:
        changes = {"invoice_date": CARE - timedelta(days=1)}
        result = assess(facts(line(Category.CONSULTATION, 4500), invoice=changes))
        assert failed(result) == ["document.dates"]

    def test_invoice_after_submission(self) -> None:
        result = assess(facts(line(Category.CONSULTATION, 4500), submitted_on=CARE - timedelta(days=1)))
        assert failed(result) == ["document.dates"]

    def test_lines_that_do_not_add_up(self) -> None:
        result = assess(facts(line(Category.CONSULTATION, 4500), invoice={"total_cents": 5400}))
        assert failed(result) == ["document.total"]
        assert result.outcome is Outcome.REQUEST_INFORMATION


class TestEligibility:
    @pytest.mark.parametrize(("days", "accepted"), [(365, True), (366, False)])
    def test_deadline_boundary(self, days: int, accepted: bool) -> None:
        result = assess(facts(line(Category.CONSULTATION, 4500), submitted_on=CARE + timedelta(days=days)))
        assert (result.outcome is Outcome.APPROVE) is accepted

    @pytest.mark.parametrize(("days", "accepted"), [(0, True), (-1, False)])
    def test_cover_includes_its_last_day(self, days: int, accepted: bool) -> None:
        member = Member(
            id="m",
            name="Test",
            policy_code="ESS",
            cover_start=date(2026, 1, 1),
            cover_end=CARE + timedelta(days=days),
        )
        result = assess(facts(line(Category.CONSULTATION, 4500), member=member))
        assert (result.outcome is Outcome.APPROVE) is accepted

    def test_care_before_the_policy_version_started_is_refused(self) -> None:
        """No version is known for that date, so its limits cannot be borrowed from a later one."""
        before = ESSENTIAL.effective_from - timedelta(days=1)
        result = assess(facts(line(Category.CONSULTATION, 4500), invoice={"service_date": before}))
        assert failed(result) == ["coverage.active"]
        assert result.outcome is Outcome.REJECT

    @pytest.mark.parametrize("written", ["reg-100", "REG 100", "REG100", "Reg.100"])
    def test_a_duplicate_is_found_however_the_registration_is_written(self, written: str) -> None:
        earlier = paid(Category.CONSULTATION, 4500).model_copy(update={"provider_registration": written})
        result = assess(facts(line(Category.CONSULTATION, 4500), ledger=(earlier,)))
        assert failed(result) == ["claim.duplicate"]

    def test_duplicate_needs_provider_date_and_amount_to_match(self) -> None:
        entry = LedgerEntry(
            claim_reference="CLM-9",
            provider_registration="REG-100",
            category=Category.CONSULTATION,
            service_date=CARE,
            invoice_total_cents=4500,
            paid_cents=4500,
        )
        same = assess(facts(line(Category.CONSULTATION, 4500), ledger=(entry,)))
        other = assess(facts(line(Category.CONSULTATION, 4400), ledger=(entry,)))
        assert failed(same) == ["claim.duplicate"]
        assert same.outcome is Outcome.REJECT
        assert other.outcome is Outcome.APPROVE

    @pytest.mark.parametrize(("days", "accepted"), [(90, True), (89, False)])
    def test_waiting_period_boundary(self, days: int, accepted: bool) -> None:
        member = Member(id="m", name="Test", policy_code="ESS", cover_start=CARE - timedelta(days=days))
        result = assess(facts(line(Category.DENTAL_PROSTHETICS, 50000), member=member))
        assert (result.outcome is Outcome.APPROVE) is accepted


class TestReview:
    def test_exclusion_is_refused_and_reviewed(self) -> None:
        result = assess(facts(line(Category.COSMETIC, 25000)))
        assert result.outcome is Outcome.REJECT
        assert result.clauses == ("5.1",)
        assert result.review_reasons == (ReviewReason.ADVERSE_OUTCOME,)

    @pytest.mark.parametrize("category", [Category.COSMETIC, Category.SUNGLASSES, Category.FITNESS])
    def test_an_exclusion_reads_as_a_sentence(self, category: Category) -> None:
        result = assess(facts(line(category, 25000)))
        assert result.lines[0].calculation == "Not covered by this policy"

    def test_an_excluded_line_does_not_sink_the_others(self) -> None:
        result = assess(facts(line(Category.DENTAL_CARE, 10000), line(Category.COSMETIC, 20000)))
        assert result.outcome is Outcome.APPROVE_PARTIAL
        assert result.payable_cents == 8000

    def test_ambiguity_is_priced_both_ways_and_never_decided(self) -> None:
        item = line(Category.PHYSIOTHERAPY, 6000, 1, Category.OSTEOPATHY)
        result = assess(facts(item))
        assert result.outcome is Outcome.ESCALATE
        assert result.payable_cents == 0
        assert [(r.category, r.payable_cents) for r in result.readings] == [
            (Category.PHYSIOTHERAPY, 4000),
            (Category.OSTEOPATHY, 3000),
        ]

    def test_a_reading_that_would_be_refused_is_not_offered_as_paid(self) -> None:
        member = Member(id="m", name="Test", policy_code="ESS", cover_start=CARE - timedelta(days=30))
        item = line(Category.DENTAL_CARE, 100_000, 1, Category.DENTAL_PROSTHETICS)
        care, prosthetics = assess(facts(item, member=member)).readings
        assert care.payable_cents == 60_000
        assert prosthetics.payable_cents == 0
        assert "covered from" in prosthetics.calculation

    def test_a_reading_is_about_one_item_and_leaves_other_unclear_items_out(self) -> None:
        result = assess(
            facts(
                line(Category.PHYSIOTHERAPY, 6000, 1, Category.OSTEOPATHY),
                line(Category.DENTAL_CARE, 10_000, 1, Category.DENTAL_PROSTHETICS),
                line(Category.CONSULTATION, 4500),
            )
        )
        assert [(r.category, r.payable_cents) for r in result.readings] == [
            (Category.PHYSIOTHERAPY, 4000 + 4500),
            (Category.OSTEOPATHY, 3000 + 4500),
        ]
        assert "dental_care" in result.readings[0].calculation

    def test_what_the_reading_left_out_goes_to_a_person(self) -> None:
        result = assess(
            facts(
                line(Category.CONSULTATION, 4500),
                unexplained=(Leftover(line=9, summary="Line 9 shows €900.00."),),
            )
        )
        assert (result.outcome, result.payable_cents) == (Outcome.ESCALATE, 0)
        assert result.review_reasons == (ReviewReason.UNEXPLAINED_CONTENT,)
        assert (result.findings[-1].line, result.findings[-1].summary) == (9, "Line 9 shows €900.00.")

    def test_what_the_reader_could_not_confirm_is_not_the_members_fault(self) -> None:
        result = assess(facts(line(Category.CONSULTATION, 4500), unread=("total_cents",)))
        assert (result.outcome, result.payable_cents) == (Outcome.ESCALATE, 0)
        assert result.review_reasons == (ReviewReason.UNVERIFIED_EXTRACTION,)

    def test_two_lines_for_one_date_may_be_one_visit_until_a_person_says_otherwise(self) -> None:
        visits = line(Category.CONSULTATION, 5000), line(Category.CONSULTATION, 5000)
        asked = assess(facts(*visits))
        assert asked.outcome is Outcome.ESCALATE
        assert assess(facts(*visits, confirmed=(asked.findings[-1].summary,))).payable_cents == 10_000

    def test_a_person_accepts_only_the_findings_that_were_shown(self) -> None:
        found = tuple(Leftover(summary=f"Line {n} is odd.") for n in range(11))
        visit = line(Category.CONSULTATION, 4500)

        def asked(confirmed: tuple[str, ...], leftovers: tuple[Leftover, ...] = found) -> tuple[str, ...]:
            findings = assess(facts(visit, unexplained=leftovers, confirmed=confirmed)).findings
            return tuple(f.summary for f in findings if f.status == "attention")

        first = asked(())
        assert first == (*(one.summary for one in found[:8]), "There are 3 more.")
        then = asked(first)
        assert then == tuple(one.summary for one in found[8:])
        assert asked(first + then) == ()
        paid = Leftover(summary="CLM-1 already paid this provider for the same day.")
        assert asked(first + then, (paid, *found)) == (paid.summary,)

    @pytest.mark.parametrize("filler", ["pending", "none", "N/A"])
    def test_a_word_is_not_a_registration_number(self, filler: str) -> None:
        result = assess(facts(line(Category.CONSULTATION, 4500), invoice={"provider_registration": filler}))
        assert result.outcome is Outcome.REQUEST_INFORMATION
        assert "registration number" in result.findings[0].summary

    def test_a_prescription_that_nobody_read_is_said_to_be_unread(self) -> None:
        result = assess(facts(line(Category.OPTICAL, 9000), has_prescription=True))
        assert "Nobody has read it" in " ".join(f.summary for f in result.findings)

    def test_an_unrecognised_treatment_goes_to_a_person_not_to_a_refusal(self) -> None:
        assert assess(facts(line(Category.UNKNOWN, 6000))).outcome is Outcome.ESCALATE

    @pytest.mark.parametrize(("cents", "reviewed"), [(62500, False), (62510, True)])
    def test_amount_threshold(self, cents: int, reviewed: bool) -> None:
        policy = ESSENTIAL.model_copy(
            update={"review_threshold_cents": 50000, "benefits": ESSENTIAL.benefits}
        )
        result = assess(facts(line(Category.DENTAL_CARE, cents), policy=policy))
        assert (ReviewReason.AMOUNT_OVER_THRESHOLD in result.review_reasons) is reviewed

    def test_a_missing_prescription_asks_for_it(self) -> None:
        result = assess(facts(line(Category.OPTICAL, 9000), has_prescription=False))
        assert failed(result) == ["benefit.prescription"]
        assert result.outcome is Outcome.REQUEST_INFORMATION


class TestPolicies:
    def test_the_version_in_force_on_the_date_of_care_applies(self) -> None:
        assert policy_in_force("ESS", date(2026, 6, 30)).version == "2026.1"
        assert policy_in_force("ESS", date(2026, 7, 1)).version == "2026.2"

    @pytest.mark.parametrize("policy", all_policies(), ids=lambda p: p.id)
    def test_clause_text_and_parameters_cannot_drift_apart(self, policy: Any) -> None:
        """A handler reads the text, the engine reads the numbers. They must agree."""
        for benefit in policy.benefits:
            text = policy.clause(benefit.clause).text
            assert f"{benefit.rate_percent}%" in text
            for cap in (benefit.unit_cap_cents, benefit.annual_cap_cents):
                assert cap is None or f"€{cap // 100}" in text
            assert ("prescription is required" in text) is benefit.prescription_required
            if benefit.waiting_period_days:
                assert f"{benefit.waiting_period_days} days" in text
        threshold = f"€{policy.review_threshold_cents // 100}"
        assert threshold in policy.clause("6.1").text
        assert f"{policy.submission_deadline_days} days" in policy.clause("2.2").text

    @pytest.mark.parametrize(
        ("query", "ref"),
        [
            ("physiotherapy sessions", "4.2"),
            ("teeth whitening", "5.1"),
            ("dental crown", "4.6"),
            ("duplicate claim same provider", "3.3"),
        ],
    )
    def test_clause_search(self, query: str, ref: str) -> None:
        assert search_clauses(ESSENTIAL, query)[0].ref == ref

    def test_clause_search_returns_nothing_for_nonsense(self) -> None:
        assert search_clauses(ESSENTIAL, "zzz qqq") == []


covered = st.sampled_from([b.category for b in ESSENTIAL.benefits])
items = st.lists(
    st.builds(line, covered, st.integers(min_value=0, max_value=500_000), st.integers(1, 20)),
    min_size=1,
    max_size=5,
)


@given(items=items, already_paid=st.integers(0, 100_000))
def test_invariants(items: list[InvoiceLine], already_paid: int) -> None:
    """Whatever is billed: never pay more than billed, never exceed a yearly cap, stay pure."""
    ledger = tuple(
        paid(b.category, min(already_paid, b.annual_cap_cents or 0), date(2026, 2, 1))
        for b in ESSENTIAL.benefits
    )
    claim = facts(*items, ledger=ledger)
    result = assess(claim)

    assert result == assess(claim)
    assert result.payable_cents <= result.billed_cents
    assert result.payable_cents == sum(item.payable_cents for item in result.lines)
    for benefit in ESSENTIAL.benefits:
        if benefit.annual_cap_cents is not None:
            total = min(already_paid, benefit.annual_cap_cents) + sum(
                item.payable_cents for item in result.lines if item.category is benefit.category
            )
            assert total <= benefit.annual_cap_cents


def test_money_is_printed_to_the_cent() -> None:
    assert euros(123456) == "€1,234.56"
    assert euros(5) == "€0.05"
