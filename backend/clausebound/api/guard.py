"""What is refused before a request reaches the application."""

from starlette.datastructures import Headers
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from clausebound.api.errors import error_response

# The longest invoice, in the widest characters, is under 100 kB once written as JSON.
MAX_BODY_BYTES = 128 * 1024


class Guard:
    """Refuse a write that another site sent, and a body that no form of this product can produce.

    Bytes are counted as they arrive, because a sender can lie about `Content-Length`. Parsing a
    few megabytes of invalid JSON costs a hundred times its size in memory.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] in ("GET", "HEAD", "OPTIONS"):
            return await self.app(scope, receive, send)
        if _from_another_site(Headers(scope=scope)):
            refused = error_response(403, "cross_site", "This request came from another site.")
            return await refused(scope, receive, send)

        body = b""
        more = True
        while more:
            message = await receive()
            if message["type"] == "http.disconnect":
                return None
            body += message.get("body", b"")
            more = message.get("more_body", False)
            if len(body) > MAX_BODY_BYTES:
                refused = error_response(413, "too_large", "This is too long. Send less text.")
                return await refused(scope, receive, send)

        read = False

        async def replay() -> Message:
            nonlocal read
            if read:
                return await receive()
            read = True
            return {"type": "http.request", "body": body, "more_body": False}

        return await self.app(scope, replay, send)


def _from_another_site(headers: Headers) -> bool:
    """Browsers say where a request comes from. A program that is not a browser says nothing."""
    if site := headers.get("sec-fetch-site"):
        return site != "same-origin"
    origin = headers.get("origin")
    return origin is not None and origin.split("://")[-1] != headers.get("host")
