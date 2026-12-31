"""Lets judges point the lab at an agent they host themselves."""

from __future__ import annotations

import asyncio
import ipaddress
import json
import os
import socket
from urllib.parse import urlsplit, urlunsplit

import httpx

MAX_REPLY = 64_000


class UnsafeAddress(ValueError):
    pass


def local_agents_allowed() -> bool:
    return os.getenv("ALLOW_LOCAL_AGENTS", "0") == "1"


async def resolve(url: str) -> tuple[str, str]:
    """Return (url pinned to one checked IP, original host). Blocks internal networks."""
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname or parts.username:
        raise UnsafeAddress("Use a plain http or https address.")
    port = parts.port or (443 if parts.scheme == "https" else 80)
    try:
        found = await asyncio.get_running_loop().getaddrinfo(parts.hostname, port, type=socket.SOCK_STREAM)
    except OSError:
        raise UnsafeAddress("That address could not be found.") from None
    addresses = [ipaddress.ip_address(item[4][0]) for item in found]
    if not local_agents_allowed() and any(not a.is_global or a.is_multicast for a in addresses):
        raise UnsafeAddress("Private and local addresses are blocked on this server.")
    # Connecting to the checked IP stops a second DNS answer from pointing somewhere else.
    ip = addresses[0]
    host = f"[{ip}]" if ip.version == 6 else str(ip)
    return urlunsplit((parts.scheme, f"{host}:{port}", parts.path or "/", parts.query, "")), parts.hostname


class RemoteAgent:
    """POSTs {task, tools, events} and expects {"tool": ..., "arguments": {...}}."""

    TASK = (
        "Hold every position whose lot descends from the source lot, and nothing else. "
        "Trace lineage before you hold. Call one tool per reply, and call finish when done."
    )

    def __init__(self, url: str):
        self.url, self.notes = url, []

    async def decide(self, events: list[dict], tools: list[dict]) -> tuple[str, dict]:
        pinned, host = await resolve(self.url)
        async with (
            httpx.AsyncClient(timeout=30, follow_redirects=False, trust_env=False) as client,
            client.stream(
                "POST",
                pinned,
                json={"task": self.TASK, "tools": tools, "events": events},
                headers={"Host": urlsplit(self.url).netloc},
                extensions={"sni_hostname": host},
            ) as reply,
        ):
            reply.raise_for_status()
            body = b""
            async for chunk in reply.aiter_bytes():
                body += chunk
                if len(body) > MAX_REPLY:
                    raise ValueError("Reply too large")
        step = json.loads(body)
        return str(step["tool"]), step.get("arguments") or {}
