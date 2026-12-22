"""The words that name each benefit or exclusion on an invoice. Reviewed by people, like the policies.

They are not part of a policy, whose published versions never change. A treatment that no word here
names is never matched by the model alone: a person says what it is.
"""

import re

from clausebound.domain.types import Category

_WORDS = {
    Category.CONSULTATION: ("consultation", "check-up", "home visit"),
    Category.PHYSIOTHERAPY: ("physiotherap", "rehabilitation", "manual therapy"),
    Category.OSTEOPATHY: ("osteopath", "manual therapy"),
    Category.OPTICAL: ("glasses", "lens", "frame"),
    Category.DENTAL_CARE: (
        "dental care",
        "dental examination",
        "scaling",
        "filling",
        "polishing",
        "tooth extraction",
    ),
    Category.DENTAL_PROSTHETICS: ("crown", "bridge", "implant"),
    Category.COSMETIC: ("cosmetic", "aesthetic", "whitening", "bleaching", "botox"),
    Category.SUNGLASSES: ("sunglasses",),
    Category.FITNESS: ("fitness", "gym", "pilates"),
}
_NAMES = {
    category: re.compile(rf"\b(?:{'|'.join(map(re.escape, words))})", re.IGNORECASE)
    for category, words in _WORDS.items()
}


def categories_named_in(treatment: str) -> tuple[Category, ...]:
    """Every benefit or exclusion that the wording of an invoice line names. Empty if none is."""
    return tuple(category for category, names in _NAMES.items() if names.search(treatment))
