"""A model reached through a local Claude Code sign-in, to run the evaluation without an API key.

The prompts and schemas are those of live mode. Only the transport differs: `claude -p` gets the
instructions as its whole system prompt, no tools, no settings and no memory of other calls.
Used by the evaluation only. The application never starts a process.
"""

import asyncio
import json
from typing import Any

from pydantic_ai.exceptions import ModelHTTPError
from pydantic_ai.messages import ModelMessage, ModelRequest, ModelResponse, ToolCallPart, UserPromptPart
from pydantic_ai.models.function import AgentInfo, FunctionModel
from pydantic_ai.usage import RequestUsage


def claude_code(model: str) -> FunctionModel:
    async def call(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        prompt = "\n".join(
            str(part.content)
            for message in messages
            if isinstance(message, ModelRequest)
            for part in message.parts
            if isinstance(part, UserPromptPart)
        )
        process = await asyncio.create_subprocess_exec(
            "claude", "-p", "--model", model, "--system-prompt", info.instructions or "",
            "--json-schema", json.dumps(_schema(info)), "--output-format", "json", "--tools", "",
            "--strict-mcp-config", "--setting-sources", "", "--disable-slash-commands",
            "--no-session-persistence",
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
        )  # fmt: skip
        try:
            out, err = await process.communicate(prompt.encode())
        except asyncio.CancelledError:
            process.kill()
            raise
        reply = json.loads(out) if out.strip() else {}
        if reply.get("is_error") or "structured_output" not in reply:
            raise ModelHTTPError(503, model, reply.get("result") or err.decode()[-300:])
        used = reply["usage"]
        cached = used["cache_creation_input_tokens"] + used["cache_read_input_tokens"]
        return ModelResponse(
            parts=[_answer(info, reply["structured_output"]["answer"])],
            usage=RequestUsage(
                input_tokens=used["input_tokens"] + cached, output_tokens=used["output_tokens"]
            ),
        )

    return FunctionModel(call, model_name=model)


def _schema(info: AgentInfo) -> dict[str, Any]:
    """One answer, in the shape of any of the tools the model may answer with."""
    defs: dict[str, Any] = {}
    options = []
    for index, tool in enumerate(info.output_tools):
        schema = dict(tool.parameters_json_schema)
        defs |= schema.pop("$defs", {})
        properties = {"option": {"const": index}, **schema["properties"]}
        options.append(schema | {"properties": properties, "required": [*schema["required"], "option"]})
    answer = options[0] if len(options) == 1 else {"anyOf": options}
    return {
        "type": "object",
        "properties": {"answer": answer},
        "required": ["answer"],
        "additionalProperties": False,
        "$defs": defs,
    }


def _answer(info: AgentInfo, answer: dict[str, Any]) -> ToolCallPart:
    return ToolCallPart(info.output_tools[answer.pop("option")].name, answer)
