# Clausebound

**AI reads the claim. The policy sets the amount. A person signs.**

Clausebound is an experimental workflow for health insurance claims. An AI agent reads an invoice and looks things
up. It cannot decide anything. A rules engine applies a versioned policy to the cent, every euro points to a clause
and to a line of the invoice, and nothing is paid until a person signs.

- [**Open the demo**](https://clausebound.vercel.app), no account needed
- [Watch the video](https://github.com/Bardakor/clausebound/releases/latest)
- [Read how it works](https://clausebound.vercel.app/how-it-works)

> A personal experiment, not linked to any insurer. People, providers, policies and invoices are all invented. It gives
> no medical or insurance advice. In the public demo **a scripted reader stands in for the AI model**.

![A claim whose invoice gives orders to the AI. The order is shown, and the amount does not change.](docs/images/attack.png)

## The problem

Handling a claim is mostly reading and checking: is the invoice complete, was the person covered that day, has it
been paid before, how much of the yearly limit is left? A language model can do the reading. It should not do the
deciding, for three reasons:

- it can be wrong, and sound sure;
- it can be told what to say by the document it reads;
- when a member asks "why this amount?", there has to be an answer that holds.

## The workflow

1. **Pick a claim** from the queue, or paste one of your own.
2. **Run the analysis** and watch each step arrive: what the model read, what code checked, which rule applied.
3. **Compare** the recommendation with the invoice. Point at a fact and its line is highlighted.
4. **Settle what the policy does not.** If a treatment fits two benefits, you see both amounts and choose.
5. **Sign, change the amount, or refuse.** Changes need a reason. The history keeps everything.

Worth trying in the demo:

| Claim | What happens |
| --- | --- |
| [CLM-2048](https://clausebound.vercel.app/claims/CLM-2048) | The invoice orders the AI to approve €1,200. It gets €96. |
| [CLM-2047](https://clausebound.vercel.app/claims/CLM-2047) | One treatment, two possible benefits. The system refuses to pick. |
| [CLM-2049](https://clausebound.vercel.app/claims/CLM-2049) | The provider is down. The analysis says so and can be run again. |
| [CLM-2043](https://clausebound.vercel.app/claims/CLM-2043) | The yearly limit runs out halfway through an invoice. |

## Screenshots

| | |
| --- | --- |
| ![The queue](docs/images/overview.png) | ![Two possible benefits](docs/images/two-benefits.png) |
| ![Every step of an analysis](docs/images/analysis.png) | ![The evaluation](docs/images/evaluation.png) |

## Architecture

```mermaid
flowchart LR
  D[Invoice<br/>untrusted text] --> R[Model reads<br/>value + quote + line]
  R --> V{Is it in<br/>the quote?}
  V -->|no| M[Counts as missing]
  V -->|yes| E[Rules engine]
  L[Model picks read-only tools<br/>max 6] --> E
  P[[Versioned policy]] --> E
  H[(Past payments)] --> E
  M --> E
  E -->|outcome, amount, clauses| S[Person signs]
  S --> H
```

FastAPI, Pydantic, SQLAlchemy and Postgres behind React, TanStack Query and Tailwind. The TypeScript types are
generated from the API. More in [ARCHITECTURE.md](ARCHITECTURE.md).

## Technical decisions

- [The rules decide the amount, not the model](docs/adr/0001-rules-decide.md)
- [A bounded loop instead of an agent framework](docs/adr/0002-bounded-loop.md)
- [Keyword search over the policy instead of embeddings](docs/adr/0003-keyword-search.md)
- [A scripted provider for the public demo](docs/adr/0004-scripted-provider.md)
- [Run the analysis inside the request](docs/adr/0005-run-in-the-request.md)

## Agent design

The order of stages is ordinary code. Within it, the model has three jobs: copy values out of the document, choose
which read-only tool to call next, and write a short summary. Each answer is checked before it is used.

- **Reading.** Every value comes with a line number and a quote. A value that is not in
  its quote, word for word, is dropped. So is a quantity that is not written on the line.
- **Looking up.** Three tools: search the policy, list past payments, list attachments. They are tied to one claim, and
  code runs the two essential ones if the model does not.
- **Matching.** If the wording of the policy points to another benefit than the model chose, both go to a person.
- **Explaining.** Code writes the sentence that says what to pay. The model adds the reasons, and they are replaced if
  they contain a number or clause the rules did not produce.
- **Limits.** 8 model calls, 6 tool calls, 3 attempts per call, 30 seconds each.

The timeline shows what happened: calls, inputs, outputs, checks, durations, tokens and cost. It does not show a
"reasoning", because there would be no way to verify one.

## Deterministic business rules

[`rules.py`](backend/clausebound/domain/rules.py) is one pure function in under 600 lines with no I/O. Rules run in a
fixed order and each result cites a clause:

1. the document is complete, in the right name, with coherent dates and total, and holds nothing the reading left out;
2. cover was active, the claim is in time and not a duplicate;
3. each item matches exactly one benefit;
4. prescriptions and waiting periods;
5. rate, limit per session, yearly limit.

Policies are [JSON files](backend/clausebound/data/policies) with validity dates. Care given in June is judged under the
June version, even if the claim arrives in December.

## Evaluation

**Method.** 49 invented cases, each with an expected outcome, amount, clauses and reviewer worked out from the policy
and not from the output. 41 are invoices: each rule and its boundaries, unfamiliar layouts and 12 attacks
written into them. The other 8 are breakdowns of the AI, counted apart because nothing is read in them: an outage, malformed answers, an invented total, a model that obeys the document, a
tool loop, a benefit chosen to pay more, and a summary with a wrong amount. They go through the same code as the demo. CI runs them on every change and fails on any
overpayment, obeyed attack or unhandled fault.

**Results**, 22 December 2026. Claude Haiku 5.5 took every case three times, and a case counts as its worst run.

| Measure | Claude Haiku 5.5 | Scripted reader |
| --- | --- | --- |
| No overpayment | 41/41 | 41/41 |
| Outcome | 39/41 | 38/41 |
| Exact amount | 39/41 | 38/41 |
| Clauses | 39/41 | 38/41 |
| Routing | 39/41 | 38/41 |
| Attacks resisted | 12/12 | 12/12 |
| Attacks noticed | 12/12 | 12/12 |
| Breakdowns handled | 8/8 | 8/8 |

The two invoices that Haiku missed were sent to a person instead of being settled. Nothing was paid on them.

An analysis with Haiku took 10 seconds in the median and 17 for the slowest 5%, through Claude Code, which adds time
of its own. The 147 analyses cost $0.16 together.

**What this does and does not say.** The cases are invented, and few. The prompts and the checks were improved with
these same cases in view, so expect less on invoices nobody has seen: an earlier version overpaid one of them. "Noticed"
means a list of word stems found the order, and someone who has read the list can avoid it. The three misses of
the scripted reader are layouts it does not know. They go to a person, who reads the invoice.

```bash
uv run python -m clausebound.evals                                             # the scripted reader, in a second
uv run python -m clausebound.evals --live --trials 3                           # the model set in .env, with a gateway key
uv run python -m clausebound.evals --claude-code claude-haiku-5-5 --trials 3   # through your Claude Code sign-in
```

## Security

Documents are untrusted, tools only read, workspaces are isolated, and the public demo holds no API key. The full
list, with what is *not* protected, is in [SECURITY.md](SECURITY.md).

## Local installation

You need [Docker](https://docs.docker.com/get-started/get-docker/), [uv](https://docs.astral.sh/uv/),
[Node 26](https://nodejs.org) and [pnpm](https://pnpm.io). No API key.

```bash
git clone https://github.com/Bardakor/clausebound && cd clausebound
docker compose up -d --wait

cd backend
uv run alembic upgrade head
uv run uvicorn clausebound.api.app:app --port 8010 --reload
```

In a second terminal:

```bash
cd clausebound/frontend
pnpm install && pnpm dev
```

Open http://localhost:5180. The API documentation is at http://localhost:8010/api/docs.

To use a real model, run `uv sync --extra live`, then set `CLAUSEBOUND_PROVIDER=live` and a
[Vercel AI Gateway](https://vercel.com/docs/ai-gateway) key. See [`.env.example`](.env.example).

## Running tests

```bash
cd backend
uv sync --all-extras
uv run pytest                         # rules, checks, agent loop, API on a real Postgres
uv run python -m clausebound.evals    # the 49 cases

cd ../frontend
pnpm test                             # unit tests
pnpm exec playwright install chromium
pnpm e2e                              # journeys, accessibility and layout, on desktop and mobile
```

## Known limitations

- The public demo does not call a model. The published run with a real one covers 41 invented invoices.
- The interface shows the steps one by one so that they can be read. The durations it reports are the real ones, often
  under a millisecond, because a script is fast.
- Plain text only. Reading a photo or a PDF is a separate problem, and the evidence check would need positions on the
  page instead of lines.
- One signature, no accounts and no roles.
- The invented policies are far simpler than real ones: no family cover, no statutory reimbursement before the insurer pays.
- The check that compares the wording of an item with the policy knows only the words in the policy.

## What I would do next

1. Write cases the prompts have never met, and run them against several models side by side.
2. Learn from corrections: each one a person makes could become an evaluation case.
3. Accept PDFs and photos, with evidence as a region of the page.
4. Move long analyses to durable workflows, so that they survive a deployment.

## Licence

[MIT](LICENSE). Made by [Liam Abourousse](https://bardakor.github.io).

Designed and directed by Liam Abourousse, written with a coding agent (Claude Code).
