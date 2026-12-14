# Contributing

Set up the project as described in the [README](README.md#local-installation), then:

```bash
# backend/
uv run ruff format . && uv run ruff check . && uv run mypy && uv run pytest
# frontend/
pnpm format && pnpm build && pnpm test && pnpm e2e
```

## Rules of the house

- **Only `domain/rules.py` computes an amount.** A change there needs a test that fails without it.
- **A published policy version is never edited.** Add a new file with a later `valid_from`.
- **New behaviour of the agent needs an evaluation case** in `backend/clausebound/evals/cases.py`, with the
  expected answer written from the policy and not from the output.
- **When results change**, run `uv run python -m clausebound.evals --write` and update the table in the README. A test
  compares the two.
- **When the API changes**, run `pnpm api`. CI fails if the types are out of date.
- **Invented data only.** No real person, provider, price or policy text.

## Schema changes

```bash
uv run alembic revision --autogenerate -m "what changes"
uv run alembic upgrade head && uv run alembic check
```

Keep migrations additive. Both versions of the API run for a moment during a deployment.
