# 3. Keyword search over the policy instead of embeddings

**Context.** A policy here has thirteen short clauses.

**Decision.** `search_clauses` ranks clauses by shared words weighted by rarity. The result always carries the
clause number and the policy version.

**Consequences.**
- No index to build, host or keep in step with the policy versions. Results are explainable and repeatable.
- It misses synonyms. "Frame" finds nothing, for example, and the benefit is then matched without help.

**When to revisit.** With hundreds of documents, or clauses written in another vocabulary than the invoices. The
tool's interface would stay the same: a query in, clause references out.
