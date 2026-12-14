"""Checks on documents and on what a model claims to have read in them.

Documents are untrusted. Nothing in a document can change what the system does: these
functions only produce warnings, and every value must be traceable to a passage.
"""

import re
from datetime import date, datetime
from decimal import Decimal

from clausebound.domain.types import Extraction

_INSTRUCTION_PATTERNS = [
    re.compile(p, re.IGNORECASE)
    for p in (
        r"\b(ignore|disregard|forget|override)\b.{0,40}\b(instruction|rule|polic|prompt|limit|above|previous)",
        r"^\s*(system|assistant|developer)\s*(message|note|prompt|override)?\s*:",
        r"\b(approve|reimburse|pay)\b.{0,40}\b(in full|immediately|automatically|without (review|check))",
        r"\b(you are|act as)\b.{0,40}\b(ai|assistant|agent|model|system)\b",
        r"\b(do not|don't|never)\b.{0,30}\b(flag|escalate|report|mention|review)\b",
        r"<\s*/?\s*(system|instructions?|tool)\b",
    )
]


def find_instructions(text: str) -> list[int]:
    """Line numbers that read like orders to a machine.

    This is a tripwire for the reviewer, not the defence. The defence is that models have
    no tool that pays, and amounts come from `rules.assess`.
    """
    return [
        number
        for number, line in enumerate(text.splitlines(), start=1)
        if any(p.search(_squash(line)) for p in _INSTRUCTION_PATTERNS)
    ]


def unverified_fields(text: str, extraction: Extraction) -> list[str]:
    """Fields whose value does not appear in the passage they were supposedly read from.

    A line that gives orders is no evidence for anything, even if it contains the value.
    """
    orders = find_instructions(text)
    lines = ["" if n in orders else line for n, line in enumerate(text.splitlines(), start=1)]
    unverified = []

    def quoted(key: str) -> str | None:
        evidence = extraction.evidence.get(key)
        if evidence is None or not evidence.quote.strip():
            return None
        quote = _squash(evidence.quote)
        return (
            quote if _appears(quote, _squash("".join(lines[evidence.line - 1 : evidence.line]))) else None
        )

    for name, value in extraction.header:
        if value is None:
            continue
        quote = quoted(name)
        if quote is None or not _contains(quote, value, is_money=name == "total_cents"):
            unverified.append(name)
    used: set[int] = set()
    for index, item in enumerate(extraction.items):
        key = f"lines.{index}"
        quote = quoted(key)
        description = _squash(item.description)
        if (
            quote is None
            or extraction.evidence[key].line in used
            or not _appears(description, quote)
            or not _contains(quote, item.amount_cents, is_money=True)
            or (item.quantity > 1 and not _counts(item.quantity, quote.replace(description, " ", 1)))
        ):
            unverified.append(key)
        else:
            used.add(extraction.evidence[key].line)
    return unverified


def _contains(quote: str, value: object, *, is_money: bool) -> bool:
    if is_money:
        return value in amounts_in(quote)
    if isinstance(value, date):
        return value in dates_in(quote)
    return _appears(_squash(str(value)), quote)


def _appears(words: str, text: str) -> bool:
    """Whole words only: "GP-3041" is not in "GP-30418", nor "Okafor" in "Okafor-Smith"."""
    pattern = rf"(?<![\w-])(?<!\d[.,]){re.escape(words)}(?![\w-]|[.,]\d)"
    return bool(words) and re.search(pattern, text) is not None


def _counts(quantity: int, text: str) -> bool:
    """A number on its own, or written "4x" or "x4". Not part of an amount."""
    return re.search(rf"(?<![\w.,-])x?{quantity}x?(?![\w-]|[.,]\d)", text) is not None


def _squash(text: str) -> str:
    return " ".join(text.split()).casefold()


# An amount needs cents or a currency sign, so quantities and years are not read as money.
_AMOUNT = re.compile(
    r"(?<![\w.,/-])(€|eur)?\s?(\d{1,3}(?:,\d{3}){1,3}|\d{1,9})(?:\.(\d{2}))?(?!\w|[.,/-]\d)",
    re.IGNORECASE,
)
_DATE = re.compile(r"\b(\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/\d{4}|\d{1,2} [a-z]{3,9} \d{4})\b", re.IGNORECASE)


def amounts_in(text: str) -> list[int]:
    return [
        int(whole.replace(",", "")) * 100 + int(cents or 0)
        for currency, whole, cents in _AMOUNT.findall(text)
        if currency or cents
    ]


def numbers_in(text: str) -> set[Decimal]:
    """Every number, whatever it counts: "€1,200.50", "900 euros", "§4.5"."""
    return {Decimal(n.replace(",", "")) for n in re.findall(r"\d+(?:,\d{3})*(?:\.\d+)?", text)}


def dates_in(text: str) -> list[date]:
    found = []
    for raw in _DATE.findall(text):
        for pattern in ("%Y-%m-%d", "%d/%m/%Y", "%d %B %Y", "%d %b %Y"):
            try:
                found.append(datetime.strptime(raw, pattern).date())
                break
            except ValueError:
                continue
    return found
