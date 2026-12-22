# Architecture

Clausebound has one idea: **the model reads, the rules decide the amount, a person signs.**
The code is laid out so that each of these can be checked on its own.

## The parts

```mermaid
flowchart LR
  B[Browser<br/>React, TanStack Query] -->|JSON, NDJSON stream| A[API<br/>FastAPI]
  A --> S[Services<br/>claims, runs, decisions]
  S --> DB[(Postgres)]
  S --> O[Orchestrator]
  O -->|read, act, explain| P{{Provider<br/>scripted or live}}
  O --> T[Read-only tools]
  O --> D[Document checks]
  O --> R[Rules engine]
  R --> Y[[Versioned policies]]
```

| Folder | Holds | Depends on |
| --- | --- | --- |
| `backend/clausebound/domain` | Types, policies, document checks, the rules engine. No I/O. | nothing |
| `backend/clausebound/agent` | The provider interface, its two implementations, the orchestrator | `domain` |
| `backend/clausebound/services` | Transactions: starting runs, recording decisions, workspaces, limits | `agent`, `domain` |
| `backend/clausebound/api` | HTTP handlers and response shapes | `services` |
| `backend/clausebound/evals` | The evaluation cases, faults and report | `agent`, `domain` |
| `frontend/src` | The interface, typed from the API's OpenAPI document | the API |

## One analysis

```mermaid
sequenceDiagram
  participant V as Browser
  participant A as API
  participant O as Orchestrator
  participant M as Provider
  participant R as Rules
  V->>A: POST /claims/CLM-2043/runs (Idempotency-Key)
  A->>A: lock the claim, reserve the run
  A->>O: start
  O->>O: look for instructions in the document
  O->>M: read
  M-->>O: values, each with a line and a quote
  O->>O: drop values that are not in the quoted passage
  loop at most 6 tool calls
    O->>M: what next?
    M-->>O: a read-only tool, or a benefit per item
  end
  O->>O: run the checks the model skipped
  O->>R: verified facts
  R-->>O: outcome, amount, clause for each finding
  O->>M: explain these facts (never the document)
  O->>O: reject a summary with an unknown number or clause
  O-->>V: every step, as it happens
  V->>A: POST /claims/CLM-2043/decision
  A->>R: assess again with today's history
  A->>A: record the decision and the payment
```

The order of stages is ordinary code. The provider chooses only *which read-only tool to call next*
and *which benefit an item belongs to*. That is the part where a fixed script would be brittle.

## Where a wrong answer is stopped

| If the model... | then... | Code |
| --- | --- | --- |
| invents, alters or cuts a value | the value is not in the passage it quotes, word for word, so it counts as missing | `documents.unverified_fields` |
| obeys text in the invoice | nothing it can output is a payment, and quotes taken from such a line are refused | `documents`, `rules` |
| picks a generous benefit | the wording of the invoice line points elsewhere in the policy, so both readings go to a person | `orchestrator._matched_lines` |
| leaves out an amount, a quantity or a second total | what the invoice says and the reading does not is reported, and a person compares | `documents.unexplained` |
| skips a lookup | past payments and attachments are always fetched by code | `REQUIRED_TOOLS` |
| loops | 8 model calls, 6 tool calls, 3 attempts, 30 seconds per call | `orchestrator` |
| returns something malformed | it is retried, then treated as "nothing was read" | `orchestrator._call` |
| is down | the run ends with no recommendation and the claim stays open | `_hand_over_after_outage` |
| writes a wrong summary | the amount to pay is stated by code, and reasons with an unknown number are replaced | `_explanation_problem` |

The first page runs the same analysis on one fixed invoice with a visitor's words written into it
(`services/trial.py`, `POST /api/try`). It calls no model, opens no workspace and stores nothing. "What if the AI
obeys?" replaces the reader with `agent/hijacked.py`, which reports what the text asks for.

When a person corrects a reading, the values and items they typed replace the ones read, and everything after that
runs again: checks, rules and amount. The run records which values a person typed. When the invoice says more than the
reading, a person can also answer "these are the items". What they accept is recorded sentence by sentence
(`Facts.confirmed`), so something new on the invoice is asked again.

## The interface

- **Two colours carry meaning.** Yellow marks where a figure comes from: a line of the invoice, or words of the policy. Blue marks what a person did. Everything
  else is black, white and grey, in [`index.css`](frontend/src/index.css).
- **The scenes of the first page are the product.** They use the same components as the app, on answers the same code gave:
  `evals/shown.py` writes `src/data/shown.json`, and CI fails if it is out of date. `components/Scene.tsx` layers them.

## Data

```mermaid
erDiagram
  workspaces ||--o{ claims : has
  claims ||--o{ runs : "analysed by"
  runs ||--o{ run_steps : "recorded as"
  claims ||--o| decisions : "closed by"
  claims ||--o{ payments : "paid as"
  runs ||--o{ decisions : "answered by"
```

- **Money is integer cents.** Percentages round half up, with integers only.
- **`run_steps` and `decisions` are append only.** Database triggers refuse updates.
- **Policies are JSON files in the repository**, with a version and dates of validity. The version in
  force on the date of care applies. If none was, the claim is refused and a person looks at it. A
  published version is never edited.
- **Workspaces** isolate visitors. Each has its own copy of the claims and closes after
  24 hours. Closed ones are erased the next time someone opens the demo. "Reset the demo" erases the current one at once.

## Running twice, and running at the same time

- *Same request sent twice.* An analysis carries an `Idempotency-Key`. The second request replays the
  stored steps and says whether that run finished. A decision sent twice returns the first one.
- *Two tabs.* A partial unique index allows one running analysis per claim, and a claim cannot be signed
  while it is being analysed.
- *Two claims, one yearly limit.* Signing takes an advisory lock on the member, then assesses again. If
  another claim used the limit since, or anything else changed the answer, the signature is refused and a new analysis is
  needed.
- *A closed tab or a crash.* The run is marked interrupted. If the server itself died, the run stops
  blocking the claim after two minutes.

## Deployment

One Vercel project with two [services](https://vercel.com/docs/services) on one origin: the static
interface, and FastAPI under `/api`. One origin means no CORS and a plain `HttpOnly` cookie. Postgres is
external and in the same region as the API, North Virginia, because one request makes several queries.
Real claims would need both in Europe. See [`vercel.json`](vercel.json).

`pnpm build` also writes the first page, "How it works", the privacy page and the 404 page as HTML
(`scripts/prerender.ts`), so they can be read before the code arrives, or without it. The other pages open `app.html`.
An address that matches nothing answers 404. `pnpm preview` serves the build with the same headers and rewrites, and the
browser tests run against it.

## Decisions

1. [The rules decide the amount, not the model](docs/adr/0001-rules-decide.md)
2. [A bounded loop instead of an agent framework](docs/adr/0002-bounded-loop.md)
3. [Keyword search over the policy instead of embeddings](docs/adr/0003-keyword-search.md)
4. [A scripted provider for the public demo](docs/adr/0004-scripted-provider.md)
5. [Run the analysis inside the request](docs/adr/0005-run-in-the-request.md)
