"""Host and Origin guard: only this machine's own page may use the app."""

from __future__ import annotations

import re

from starlette.datastructures import Headers
from starlette.types import ASGIApp, Receive, Scope, Send

from app.api.errors import error_response

LOCAL_HOST = re.compile(r"(localhost|127\.0\.0\.1)(:\d{1,5})?")
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


class LocalOnly:
    """Pure ASGI middleware that holds no state, so SSE bodies pass untouched.

    A Host other than localhost or 127.0.0.1 (any numeric port, never an empty one) is a DNS-rebinding
    attempt: 400. A non-safe request whose Origin differs from its own Host is
    a cross-site write: 403. The Origin is compared as text, never parsed.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            rejection = self.reject(scope)
            if rejection is not None:
                await rejection(scope, receive, send)
                return
        await self.app(scope, receive, send)

    @staticmethod
    def reject(scope: Scope):
        headers = Headers(scope=scope)
        host = headers.get("host", "").lower()
        if LOCAL_HOST.fullmatch(host) is None:
            return error_response(400, "invalid host")
        origin = headers.get("origin")
        if scope["method"] not in SAFE_METHODS and origin is not None:
            if origin.lower().partition("://")[2] != host:
                return error_response(403, "foreign origin")
        return None
