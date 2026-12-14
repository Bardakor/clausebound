# Security

Clausebound is an experimental demo with invented data. Do not give it real invoices or medical documents.

## What is protected, and how

| Threat | Protection |
| --- | --- |
| An invoice that gives orders to the model | The model has no tool that writes, and amounts come only from `rules.assess`. Suspicious lines are shown to the reviewer and cannot serve as evidence. |
| A model that invents a value | Each value must be found in the passage it quotes. Otherwise it counts as missing. |
| A model that reaches for other people's data | Tools take at most a search text. They are bound to one claim and one member before the run starts. |
| Reading another visitor's claims | Every query is filtered by the workspace in an `HttpOnly`, `SameSite=Lax`, `Secure` cookie holding a random UUID. |
| Script in a pasted invoice | React escapes it, there is no `dangerouslySetInnerHTML`, and a Content Security Policy allows only same-origin scripts. |
| Large or malformed input | Pydantic limits on every field. Only plain text is accepted, so no document parser is exposed. |
| Abuse of the public demo | Limits per visitor and per hour, stored in Postgres so that they hold across server instances. |
| A surprise bill | The public demo calls no model and holds no key. In live mode a daily limit for all visitors is counted before each analysis. |
| Rewriting history | Database triggers refuse updates to recorded steps and decisions. |
| Personal data in logs | Logs hold request ids, paths and timings. SQL parameters are hidden. Visitor addresses are stored only as keyed hashes, for at most two days. |

## What is not

- **There is no sign-in.** Whoever holds the cookie holds the workspace. A real product needs accounts, roles,
  and a signature tied to a person.
- **Instruction detection is a tripwire, not a defence.** It misses 6 of the 9 attacks in the evaluation set. The
  amounts are still right, because nothing relies on it.
- **An attacker can make a claim fail.** Text that confuses reading leads to a question to the member.
- **A forged invoice looks like a real one.** Nothing here detects fraud in a coherent document.
- **A person who signs can pay up to the billed amount.** The reason is recorded. A real product would add limits
  by role or a second signature.

## Secrets

None are in the repository. [`.env.example`](.env.example) lists the settings. On Vercel the API refuses to
start with the default secret.

## Reporting a problem

Please use [private vulnerability reporting](https://github.com/Bardakor/clausebound/security/advisories/new).
