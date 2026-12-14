# 5. Run the analysis inside the request

**Context.** An analysis takes milliseconds with the scripted provider and some seconds with a model.

**Decision.** The API runs it inside the HTTP request and streams each step as a line of JSON. Each step is
committed before it is sent.

**Consequences.**
- No queue and no worker to operate. What the visitor sees is what is stored.
- If the visitor leaves, the analysis stops and is marked interrupted. It starts again from the beginning.

**When to revisit.** Analyses that last minutes, wait for a person halfway, or must survive a deployment. Each
stage would then become an activity of a durable workflow engine such as Temporal. The stages already have
typed inputs and outputs, and their steps are already stored one by one.
