# 1. The rules decide the amount, not the model

**Context.** A reimbursement is a calculation over a contract: rates, caps, dates, history. It has one right
answer, and the member can ask why. A model is good at reading an invoice nobody has seen before, and bad at
giving the same answer twice.

**Decision.** `rules.assess` is a pure function and the only code that produces an outcome or an amount. Its
input is an invoice whose values were each found in the document. Model output is untrusted input to it, like
a form field.

**Consequences.**
- The same facts give the same cent, so the engine is tested with ordinary and property-based tests.
- Text in an invoice has no way to state an amount to pay. At worst a value looks missing, or the model picks the
  wrong benefit when the policy wording allows several.
- Every rule has to be written and versioned by hand. A policy that needs judgement ends as a question to a
  person, which is slower and intended.

**Rejected.** Letting the model decide and validating afterwards: the validator would have to compute the right
answer anyway.
