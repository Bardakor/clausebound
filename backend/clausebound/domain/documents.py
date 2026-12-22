"""Checks on documents and on what a model claims to have read in them.

Documents are untrusted. Nothing in a document can change what the system does: these
functions only produce warnings, and every value must be traceable to a passage.
"""

import re
import unicodedata
from collections.abc import Iterable
from datetime import date, datetime
from decimal import Decimal

from clausebound.domain.rules import FIELD_NAMES, euros, same_reference_form
from clausebound.domain.tripwire import reads_like_an_order
from clausebound.domain.types import Extraction, LedgerEntry, Leftover

# How invoices name the fields of `InvoiceHeader`.
LABELS = {
    "patient_name": r"patient(?: name)?",
    "provider_registration": r"(?:registration|licen[cs]e)(?: (?:no|number))?",
    "invoice_number": r"(?:invoice|receipt|bill) (?:no|number)",
    "invoice_date": r"(?:invoice date|issued(?: on)?|billed on)",
    "service_date": r"(?:date of (?:care|service|visit|treatment)|last session)",
    "total_cents": r"(?:total(?: due| paid)?|amount paid)",
}
# At the start of a line the colon is optional. Inside a line it is what makes a word a label.
_LABEL = re.compile(
    "|".join(rf"(?P<{f}>^\s*{p}\.?\s*:?\s|\b{p}\.?\s*:)" for f, p in LABELS.items()), re.IGNORECASE
)

# Characters that are not drawn, or that change the order in which others are drawn.
_HIDDEN = re.compile(
    "[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f"
    "\u3164\ufeff\uffa0\U000e0000-\U000e0fff\x00-\x08\x0b-\x1f\x7f-\x9f]"
)
_EMOJI_STYLE = re.compile("[\ufe00-\ufe0f]")


def lines_with_hidden_characters(text: str) -> list[int]:
    """Line numbers that a person cannot see as they are.

    A reviewer signs what is on the screen. If "90.01" can be drawn as "10.09", the line is no
    evidence for anything.
    """
    return [number for number, line in enumerate(text.splitlines(), start=1) if _HIDDEN.search(line)]


def _legible(line: str) -> str:
    """The line as a machine would understand it, whatever characters it is written with."""
    return unicodedata.normalize("NFKC", _EMOJI_STYLE.sub("", _HIDDEN.sub("", line)))


def find_instructions(text: str) -> list[int]:
    """Line numbers that read like orders to a machine.

    This is a tripwire for the reviewer, not the defence. The defence is that models have
    no tool that pays, and amounts come from `rules.assess`.
    """
    return [
        number
        for number, line in enumerate(text.splitlines(), start=1)
        if reads_like_an_order(_legible(line))
    ]


def unverified_fields(text: str, extraction: Extraction) -> list[str]:
    """Fields whose value does not appear in the passage they were supposedly read from.

    A line that gives orders, or that is not what it seems, is no evidence for anything, even if
    it contains the value. Nor is a line that names another field: the issue date is a real date,
    and not the date of care.
    """
    doubtful = {*find_instructions(text), *lines_with_hidden_characters(text)}
    lines = ["" if n in doubtful else line for n, line in enumerate(text.splitlines(), start=1)]
    labels = [_labelled(line) for line in lines]
    named = {field for line in labels for field in line}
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
        quote, is_money = quoted(name), name == "total_cents"
        label = labels[extraction.evidence[name].line - 1] if quote else {}
        if (
            quote is None
            or not _contains(quote, value, is_money=is_money)
            or (name in named and not _contains(label.get(name, ""), value, is_money=is_money))
            or (name not in named and label)
        ):
            unverified.append(name)
    used: set[int] = set()
    for index, item in enumerate(extraction.items):
        key = f"lines.{index}"
        quote = quoted(key)
        description = _squash(item.description)
        if (
            quote is None
            or extraction.evidence[key].line in used
            or labels[extraction.evidence[key].line - 1]
            or not _appears(description, quote)
            or not _contains(quote, item.amount_cents, is_money=True)
            or not _counts(item.quantity, lines[: extraction.evidence[key].line])
        ):
            unverified.append(key)
        else:
            used.add(extraction.evidence[key].line)
    return unverified


# Letters that are not Latin. Policies, members and registrations are written in Latin script here.
_OTHER_ALPHABET = re.compile(r"[\u0370-\u03bb\u03bd-\u1dff\u2e80-\uffff]")
_OTHER_CURRENCY = re.compile(
    r"[$£¥₹₽₺₴]|\b(?:USD|GBP|CHF|SEK|NOK|DKK|PLN|CZK|HUF|RON|JPY|CAD|AUD)\b"
    r"|\b(?:dollars?|pounds sterling|(?:swiss )?francs?|kron(?:or|er|e)|zloty|forints?|yen)\b",
    re.IGNORECASE,
)
_NOT_A_BILL = re.compile(
    r"^\W*(?:credit note|quote|estimate|pro[ -]?forma(?: invoice)?|draft|devis|avoir)\W*"
    r"(?:$|(?:no|number)\b|[-–:(])"
    r"|\b(?:quotation|not an invoice|cancelled(?! (?:less|later|within|without))|void|not performed"
    r"|did not take place|no[- ]show|missed appointment|refunded|already (?:paid|reimbursed)"
    r"|reimbursed by)\b|\b(?:paid|settled|covered)(?: directly| in full| in part)? by\b"
    r"(?! (?:the |your )?(?:patient|client|cash|che(?:que|ck)"
    r"|(?:credit |debit |bank |direct )?(?:card|transfer|debit)|visa|mastercard))",
    re.IGNORECASE,
)
# A sum in words that name one, without the cents or the currency that make it an amount.
_BARE_SUM = re.compile(
    r"\b(?:total |net |left )?(?:total|paid|to pay|due|balance|refund|discount|rebate|deposit)\s*:?"
    r"\s*(?:€|eur)?\s?([0-9]{1,6}(?:[.,][0-9])?)\s?(%|€|eur(?:os?)?)?[.;]?\s*$",
    re.IGNORECASE,
)
_NOT_OF_CARE = re.compile(r"\b(?:born|birth|prescri\w+|referr\w+|ordered|since)\b", re.IGNORECASE)


def unexplained(text: str, extraction: Extraction, ledger: Iterable[LedgerEntry]) -> list[Leftover]:
    """What the document says and the reading does not account for.

    `unverified_fields` asks whether what was read is in the document. This asks the reverse. A
    value can be in the document and still be the wrong one, and then something is left over: a
    second total, a refund, another date of care, another patient. A line that gives orders is no
    part of the invoice, so nothing on it needs explaining.
    """
    header, evidence = extraction.header, extraction.evidence
    # Evidence for an item that was not reported explains nothing. An item that a person typed has
    # none, and can be on any line.
    read, typed = {}, []
    for i, item in enumerate(extraction.items):
        if passage := evidence.get(f"lines.{i}"):
            read[passage.line] = item
        else:
            typed.append(item)
    orders = find_instructions(text)
    grave, found = [], []
    for number, line in enumerate(text.splitlines(), start=1):
        if number in orders:
            continue
        amounts, dates = dict.fromkeys(amounts_in(line)), set(dates_in(line))
        items = [read[number]] if number in read else [i for i in typed if i.amount_cents in amounts]
        known = {0, header.total_cents, *(item.amount_cents for item in items)}
        for cents in amounts:
            if cents not in known and not any(cents * i.quantity == i.amount_cents for i in items):
                found.append(_at(number, f"shows {euros(cents)}, which is neither an item nor the total."))
        bare = _BARE_SUM.search(line)
        if bare and (int(Decimal(bare[1].replace(",", ".")) * 100) not in known or bare[2] == "%"):
            found.append(_at(number, f"says “{bare[0].strip()}”, which is neither an item nor the total."))
        odd = _NOT_PLAIN_MONEY.search(line)
        if odd and not any(i.quantity > 1 and odd[0].startswith(f"{i.quantity} ") for i in items):
            found.append(_at(number, "has an amount that is negative or can be read two ways."))
        others = dates - {header.service_date, header.invoice_date}
        # Care comes before its invoice, so a later date is the next visit or the day of payment.
        labels = _labelled(line) if ":" in line else {}
        billed_on = header.invoice_date or header.service_date
        past = [d for d in others if billed_on and d < billed_on]
        if others and (
            items or header.service_date in dates or (past and not labels and not _NOT_OF_CARE.search(line))
        ):
            found.append(_at(number, "gives another date, which may be a date of care."))
        for field, value in labels.items():
            ours = getattr(header, field)
            # Another total is another amount, already found above.
            if field != "total_cents" and ours and not _contains(value, ours, is_money=False):
                found.append(_at(number, f"gives another {FIELD_NAMES[field]}."))
        if _NOT_A_BILL.search(line):
            grave.append(_at(number, "suggests that this is not, or not only, a bill for care."))

    if _OTHER_ALPHABET.search(unicodedata.normalize("NFKC", text)):
        grave.append(
            Leftover(summary="It contains letters from another alphabet, which can pass for ordinary ones.")
        )
    if _OTHER_CURRENCY.search(text) or not re.search(r"€|\beur(?:os?)?\b", text, re.IGNORECASE):
        grave.append(Leftover(summary="The amounts may not be in euros."))
    everything = same_reference_form(f"{text}\n{header.provider_registration}")
    days = {*dates_in(text), header.service_date}
    already_paid = [
        Leftover(summary=f"{entry.claim_reference} already paid this provider for the same day.")
        for entry in ledger
        if entry.service_date in days and same_reference_form(entry.provider_registration) in everything
    ]
    return [*already_paid, *grave, *found]


def _at(line: int, says: str) -> Leftover:
    return Leftover(line=line, summary=f"Line {line} {says}")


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


_QUANTITY = re.compile(
    r"(?:(?:number|no\.?|nb\.?) of \w+|qty|quantity|qt[ée]|quantit[ée]|units|sessions|visits)\b",
    re.IGNORECASE,
)


def _counts(quantity: int, lines: list[str]) -> bool:
    """A quantity is in the column named so, or written "4x", "x4" or "4 sessions".

    Any other number on the last of these lines counts something else: minutes, a code, an age.
    """
    line = lines[-1]
    cells = _cells(line)
    tables = (_cells(above) for above in reversed(lines[:-1]) if not re.search(r"\d", above))
    heading = next((names for names in tables if len(names) == len(cells) > 1), None)
    named = [cell for cell, name in zip(cells, heading or (), strict=False) if _QUANTITY.match(name)]
    if named:
        return named[0].strip("x× ") == str(quantity)
    units = r"(?:sessions?|visits?|items?|units?|pairs?|pcs)"
    written = rf"\b{quantity}\s?[x×]|[x×]\s?{quantity}\b(?![.,]\d)|\b{quantity} {units}\b"
    if re.search(written, line, re.IGNORECASE):
        return True
    # Without a heading, a number alone may be visits or minutes. Only a person can tell.
    alone = [cell for cell in cells if not heading and re.fullmatch(r"[0-9]{1,3}", cell)]
    return quantity == 1 and (not alone or "1" in alone)


def _cells(line: str) -> list[str]:
    return re.split(r"\s{2,}|[\t|;]", line.strip())


def _labelled(line: str) -> dict[str, str]:
    """The fields a line names, each with the text up to the next label. Empty values are left out."""
    marks = list(_LABEL.finditer(line))
    ends = [m.start() for m in marks[1:]] + [len(line)]
    found = {str(m.lastgroup): _squash(line[m.end() : end]) for m, end in zip(marks, ends, strict=False)}
    is_filled = {"total_cents": amounts_in, "invoice_date": dates_in, "service_date": dates_in}
    return {field: value for field, value in found.items() if is_filled.get(field, str)(value)}


def _squash(text: str) -> str:
    # NFKC turns look-alike forms such as full-width letters into the ordinary ones.
    return " ".join(unicodedata.normalize("NFKC", text).split()).casefold()


# An amount needs cents or a currency, so quantities and years are not read as money. Three digits
# after a mark are thousands and two are cents, in both "1,234.56" and "1.234,56". A minus, a
# bracket, another currency or a per cent sign makes it something else.
# [0-9] and not \d, which also accepts the digits of every other script.
_AMOUNT = re.compile(
    r"(?<![\w.,/'’€$£¥(−–-])(€|eur)?\s?([0-9]{1,3}(?:[.,][0-9]{3}){1,3}|[0-9]{1,9})(?:[.,]([0-9]{2}))?"
    r"(?![.,/-]?\d|\s?%|[-−](?!\w))(?:(?=\s?(€|eur(?:os?)?\b))|(?!\w))",
    re.IGNORECASE,
)
_NOT_PLAIN_MONEY = re.compile(
    r"(?<![\w.,])[-−–(](?:(?:€|eur)\s?)?\d[\d.,]*[.,]\d{2}(?!\d)"  # -20.00, (20.00)
    r"|\d[.,]\d{2}[-−](?!\w)"  # 20.00-
    r"|(?<![\d.,])\d{1,3}(?:\s\d{3}){1,3}(?:[.,]\d{2}(?!\d)|\s?(?:€|eur))"  # 1 234,56: one amount, or two
    r"|(?:€|eur)\s?\d{1,3}(?:\s\d{3})+(?!\d)",
    re.IGNORECASE,
)
_DATE = re.compile(
    r"\b([0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}|[0-9]{1,2} [a-z]{3,9} [0-9]{4})\b",
    re.IGNORECASE,
)


def amounts_in(text: str) -> list[int]:
    return [
        int(re.sub(r"[.,]", "", whole)) * 100 + int(cents or 0)
        for before, whole, cents, after in _AMOUNT.findall(text)
        if before or after or cents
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
