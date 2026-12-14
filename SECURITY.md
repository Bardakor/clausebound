# Security

Clausebound is an experimental demo with invented data. Do not give it real invoices or medical documents.

## What is protected, and how

| Threat | Protection |
| --- | --- |
| An invoice that gives orders to the model | The model has no tool that writes, and amounts come only from `rules.assess`. Suspicious lines are shown to the reviewer and cannot serve as evidence. |
| A model that invents, cuts or inflates a value | Each value and quantity must be found, word for word, in the passage it quotes. One line cannot become two items. Otherwise the value counts as missing. |
| A model that reaches for other people's data | Tools take at most a search text. They are bound to one claim and one member before the run starts. |
| Reading another visitor's claims | Every query is filtered by the workspace in an `HttpOnly`, `SameSite=Lax`, `Secure` cookie holding a random UUID. |
| Script in a pasted invoice | React escapes it, there is no `dangerouslySetInnerHTML`, and a Content Security Policy allows only same-origin scripts. |
| Large or malformed input | Every field a visitor can send has a limit. Reading takes linear time, so a crafted line cannot hold the server. Only plain text is accepted, so no document parser is exposed. |
| Abuse of the public demo | Limits per visitor and per hour, stored in Postgres so that they hold across server instances. |
| A surprise bill | The public demo calls no model and holds no key. In live mode a daily limit for all visitors is counted before each analysis. |
| Rewriting history | Database triggers refuse updates to recorded steps and decisions. |
| Personal data in logs | Logs hold request ids, paths and timings. SQL parameters are hidden. Visitor addresses are stored only as keyed hashes. Those older than two days are erased when someone opens a new workspace. |

## What is not

- **There is no sign-in.** Whoever holds the cookie holds the workspace. A real product needs accounts, roles,
  and a signature tied to a person.
- **Instruction detection is a tripwire, not a defence.** It misses 6 of the 9 attacks in the evaluation set. The
  amounts are still right, because nothing relies on it.
- **An attacker can make a claim fail.** Text that confuses reading leads to a question to the member.
- **A vague treatment is the model's call.** If "dental work" fits two benefits equally well in the policy, the one the
  model picks stands unless it lists the other. The amount still follows the limits of that benefit.
- **A summary can mislead with true numbers.** The check refuses unknown numbers, not bad faith. That is why code
  writes the first sentence, and why the amount to sign never comes from the text.
- **A forged invoice looks like a real one.** Nothing here detects fraud in a coherent document.
- **A person who signs can pay up to the billed amount.** The reason is recorded. A real product would add limits
  by role or a second signature.

## Secrets

None are in the repository. [`.env.example`](.env.example) lists the settings. On Vercel the API refuses to
start with the default secret.

## Reporting a problem

Please use [private vulnerability reporting](https://github.com/Bardakor/clausebound/security/advisories/new).
