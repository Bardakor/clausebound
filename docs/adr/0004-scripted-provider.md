# 4. A scripted provider for the public demo

**Context.** The demo is public, has no sign-up and no budget. It should also behave the same in a test, in a
video and in front of a visitor.

**Decision.** `Provider` is a small interface with three methods. The public demo uses `ScriptedProvider`, a few
regular expressions that read one invoice layout. `LiveProvider` calls a real model and is off by default. The
interface says which one ran, and the results page keeps the two apart.

**Consequences.**
- No key on the server, no cost, no abuse to fear.
- The demo shows the rules, the checks and the review. It does **not** show how well a model reads. That is
  measured apart, by running the evaluation cases with a real model and publishing its worst run.
- The scripted reader fails on unfamiliar layouts. Those failures are kept in the results, because they show what
  the system does when reading goes wrong.
