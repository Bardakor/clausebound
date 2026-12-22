"""Versioned policies, loaded from reviewed JSON files shipped with the code."""

import re
from datetime import date
from functools import cache
from pathlib import Path

from clausebound.domain.types import Clause, Policy

POLICY_DIR = Path(__file__).parent.parent / "data" / "policies"


class PolicyNotFoundError(LookupError):
    pass


@cache
def all_policies() -> tuple[Policy, ...]:
    files = sorted(POLICY_DIR.glob("*.json"))
    return tuple(Policy.model_validate_json(f.read_text()) for f in files)


def policy_in_force(code: str, on: date) -> Policy:
    """The version that applied on the date of care, not the latest one."""
    for policy in all_policies():
        ends = policy.effective_to or date.max
        if policy.code == code and policy.effective_from <= on <= ends:
            return policy
    raise PolicyNotFoundError(f"No version of policy {code} was in force on {on}")


def get_policy(policy_id: str) -> Policy:
    for policy in all_policies():
        if policy.id == policy_id:
            return policy
    raise PolicyNotFoundError(f"Unknown policy {policy_id}")


def search_clauses(policy: Policy, query: str, limit: int = 4) -> list[Clause]:
    """Rank clauses by the query words they contain, rare words counting more.

    A policy has thirteen short clauses, so word overlap finds the right one and is
    reproducible. See docs/adr/0003 for why there is no vector index.
    """
    scores = _scores(policy, query)
    ranked = sorted((c for c in policy.clauses if scores[c.ref]), key=lambda c: -scores[c.ref])
    return ranked[:limit]


def _scores(policy: Policy, query: str) -> dict[str, float]:
    words = _words(query)
    texts = {c.ref: _words(c.title) | _words(c.text) for c in policy.clauses}
    # A word found in one clause says more than a word found in five ("crown" vs "dental").
    weight = {w: 1 / max(sum(w in text for text in texts.values()), 1) for w in words}
    return {ref: sum(weight[w] for w in words & text) for ref, text in texts.items()}


def _words(text: str) -> set[str]:
    # The plural "s" is dropped so that "session" matches "sessions".
    return {w.rstrip("s") for w in re.findall(r"[a-z]{3,}", text.lower())}
