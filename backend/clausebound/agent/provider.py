"""The contract between the orchestrator and whatever reads documents and picks tools.

Two implementations exist: `scripted` (deterministic, no key, used by the public demo) and
`live` (a real model). Both see the same inputs and pass through the same checks.
"""

from decimal import Decimal
from typing import Annotated, Literal, Protocol

from pydantic import Field

from clausebound.domain.types import Assessment, Category, Clause, Extraction, Frozen, LineItem

ToolName = Literal["search_policy", "list_attachments", "list_past_reimbursements"]


class UseTool(Frozen):
    """Ask for one piece of information before concluding."""

    kind: Literal["use_tool"] = "use_tool"
    tool: ToolName
    query: str = Field(default="", max_length=200, description="Only used by search_policy")


class MatchedLine(Frozen):
    index: int = Field(ge=0)
    category: Category
    alternatives: tuple[Category, ...] = Field(
        default=(), description="Other benefits the treatment could reasonably fall under"
    )


class Conclude(Frozen):
    """State which benefit each invoice line belongs to."""

    kind: Literal["conclude"] = "conclude"
    lines: tuple[MatchedLine, ...]


Action = Annotated[UseTool | Conclude, Field(discriminator="kind")]


class ToolResult(Frozen):
    tool: ToolName
    query: str
    result: str


class Explanation(Frozen):
    text: str = Field(max_length=700, description="Two or three plain sentences for the handler")
    clauses: tuple[str, ...] = Field(description="References of the clauses relied on")


class Usage(Frozen):
    input_tokens: int = 0
    output_tokens: int = 0
    cost_usd: Decimal | None = None


class Reply[T](Frozen):
    value: T
    usage: Usage = Usage()


class ProviderUnavailableError(Exception):
    """The provider could not be reached or refused the call. Worth retrying."""


class RequestRejectedError(ProviderUnavailableError):
    """The provider refused the request itself. Sending it again changes nothing."""


class ProviderOutputError(Exception):
    """The provider answered, but not with something that fits the schema."""


class Provider(Protocol):
    name: str
    mode: Literal["deterministic", "live"]

    async def read(self, document: str) -> Reply[Extraction]: ...

    async def act(
        self, items: tuple[LineItem, ...], provider_name: str | None, seen: tuple[ToolResult, ...]
    ) -> Reply[UseTool | Conclude]: ...

    async def explain(self, assessment: Assessment, clauses: tuple[Clause, ...]) -> Reply[Explanation]: ...
