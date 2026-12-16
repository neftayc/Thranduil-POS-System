"""Remote access control: who may call the MCP endpoint and which systems they may use.

This is NOT seller identity (each system establishes that). The gate only needs a
``verify(bearer) -> AccessKey | None`` callable, so fixed keys can be replaced by an OAuth
token verifier without touching the rest of the connector.
"""
from __future__ import annotations

import hashlib
import json
import logging
import re
import secrets
import sys
import time
from collections import deque
from collections.abc import Callable, Collection
from contextvars import ContextVar
from dataclasses import dataclass

from starlette.datastructures import Headers
from starlette.responses import PlainTextResponse

logger = logging.getLogger("yachay")
KEY_ID = re.compile(r"^[a-z0-9][a-z0-9_-]{0,39}$")
SHA256 = re.compile(r"^[0-9a-f]{64}$")
CALLS_PER_MINUTE = 60


@dataclass(frozen=True)
class AccessKey:
    id: str
    sha256: str
    systems: frozenset[str]


# Set per request by RemoteGate. In remote mode the connector refuses to work without it.
current_access: ContextVar[AccessKey | None] = ContextVar("yachay_access", default=None)


def load_access_keys(raw: str, system_ids: Collection[str]) -> list[AccessKey]:
    """Parse YACHAY_ACCESS_KEYS. Error messages never include the configured value."""
    try:
        items = json.loads(raw)
        keys = [AccessKey(i["id"], i["sha256"], frozenset(i["systems"])) for i in items]
        valid = bool(keys) and all(
            KEY_ID.fullmatch(k.id) and SHA256.fullmatch(k.sha256) and k.systems and k.systems <= set(system_ids)
            for k in keys
        )
    except (ValueError, TypeError, KeyError):
        valid = False
    if not valid:
        raise RuntimeError("YACHAY_ACCESS_KEYS debe ser una lista JSON de {id, sha256, systems} con sistemas habilitados")
    if len({k.id for k in keys}) != len(keys) or len({k.sha256 for k in keys}) != len(keys):
        raise RuntimeError("YACHAY_ACCESS_KEYS tiene claves repetidas")
    return keys


def fixed_key_verifier(keys: list[AccessKey]) -> Callable[[str], AccessKey | None]:
    def verify(bearer: str) -> AccessKey | None:
        digest = hashlib.sha256(bearer.encode("utf-8")).hexdigest()
        return next((k for k in keys if secrets.compare_digest(k.sha256, digest)), None)
    return verify


class RemoteGate:
    """HTTPS, access and rate limit in front of the MCP app. Counters live in memory: run ONE instance."""

    def __init__(self, app, verify: Callable[[str], AccessKey | None]):
        self.app = app
        self.verify = verify
        self.calls: dict[str, deque[float]] = {}

    def _allowed(self, key_id: str) -> bool:
        now = time.monotonic()
        calls = self.calls.setdefault(key_id, deque())
        while calls and calls[0] <= now - 60:
            calls.popleft()
        if len(calls) >= CALLS_PER_MINUTE:
            return False
        calls.append(now)
        return True

    async def __call__(self, scope, receive, send):
        if scope["type"] == "lifespan":
            return await self.app(scope, receive, send)
        if scope["type"] != "http":
            return await send({"type": "websocket.close", "code": 1008})
        if scope["path"] == "/health":
            return await PlainTextResponse("ok")(scope, receive, send)
        headers = Headers(scope=scope)
        if headers.get("x-forwarded-proto") != "https":
            return await PlainTextResponse("HTTPS required", 403)(scope, receive, send)
        scheme, _, bearer = headers.get("authorization", "").partition(" ")
        access = self.verify(bearer) if scheme.lower() == "bearer" and bearer else None
        if access is None:
            logger.info("access denied")
            return await PlainTextResponse("Unauthorized", 401, {"WWW-Authenticate": "Bearer"})(scope, receive, send)
        if not self._allowed(access.id):
            logger.info("rate limited key=%s", access.id)
            return await PlainTextResponse("Too many requests", 429, {"Retry-After": "60"})(scope, receive, send)
        token = current_access.set(access)
        try:
            await self.app(scope, receive, send)
        finally:
            current_access.reset(token)


def main() -> None:
    """``python -m yachay_connector.access <id> <system>...``: create a key and its server entry."""
    if len(sys.argv) < 3 or not KEY_ID.fullmatch(sys.argv[1]):
        raise SystemExit("Uso: python -m yachay_connector.access <nombre-de-la-clave> <sistema> [<sistema>...]")
    key = f"yck_{secrets.token_urlsafe(32)}"
    entry = {"id": sys.argv[1], "sha256": hashlib.sha256(key.encode()).hexdigest(), "systems": sys.argv[2:]}
    print(f"Clave para Claude (se muestra una sola vez):\n{key}\n\nEntrada para YACHAY_ACCESS_KEYS:\n{json.dumps(entry)}")


if __name__ == "__main__":
    main()
