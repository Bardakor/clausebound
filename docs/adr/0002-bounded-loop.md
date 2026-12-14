# 2. A bounded loop instead of an agent framework

**Context.** Most of the work has a known order: read, check, look up, assess, explain. Only the lookups depend
on what the invoice says.

**Decision.** The stages are plain Python. Inside one stage the provider picks the next read-only tool, within a
budget. PydanticAI is used for a single thing, typed structured output from a real model, and each call is one
turn. The loop, retries and budgets belong to `orchestrator.py`.

**Consequences.**
- Every model call, tool call and retry becomes one audited step, whichever provider runs.
- The steps can be streamed and stored with no framework callbacks.
- There is no automatic parallel tool use and no memory across claims. Neither is needed here.

**Rejected.** A free agent with tools: nothing guarantees that it checks for duplicates. A pure workflow with no
choice: it would search the policy for every item in the same way, whatever the first result said.
