"""Which names LuNetka answers to: the check of the `Host` header.

The attack it stops is DNS rebinding. A foreign web page is opened under a name
its author controls (`evil.example:8467`), and that name is then pointed at
LuNetka's address in the LAN. To the browser the page and LuNetka are now one
origin, so the page's script reads the map and, on an instance with no password
yet, sets one (the `X-LuNetka` header is no obstacle to a same-origin script).
The request gives itself away by one thing only: its `Host` header is the
attacker's name.

A name a stranger cannot point at this machine is answered as before:

- an IP address (any: private, loopback, Tailscale, public, IPv6),
- `localhost` and a name without a dot (`truenas`, `homeassistant`),
- names under suffixes that public DNS does not serve (`.local`, `.lan`,
  `.home.arpa`, `.internal`, …) and Tailscale's MagicDNS (`.ts.net`),
- names from `LUNETKA_ALLOWED_HOSTS` (comma separated; `*.example.com` covers
  the subdomains and the name itself; `*` turns the check off),
- names an admin has used: a request that carries a valid session cookie proves
  its name (cookies are per name, and a stranger cannot log in), so the name is
  remembered in `<DATA_DIR>/hosts.json`. A reverse proxy with the user's own
  domain therefore needs no setup: the admin logs in once under that name.

Under any other name only what is needed to get in is answered: the frontend's
files, `/api/healthz`, `/api/auth` (which says `host_ok: false`) and the login
and password-reset endpoints. The rest is refused with 403 `unknown_host`.
"""
from __future__ import annotations

import ipaddress
import json
import logging
import os
import re
import threading
from pathlib import Path

log = logging.getLogger("lunetka")

FILE = "hosts.json"
MAX_KNOWN = 30   # names remembered; the oldest goes first
ENV = "LUNETKA_ALLOWED_HOSTS"

# Suffixes a public resolver gives no answer for, so nobody outside can point such a
# name anywhere: mDNS (RFC 6762), special-use names (RFC 6761, 8375), ICANN's reserved
# .internal / .home / .corp, and what home routers hand out. `.ts.net` is Tailscale's:
# its names resolve to tailnet addresses (or Tailscale's own Funnel servers), never
# to an address its owner picks.
LOCAL_SUFFIXES = (".local", ".localhost", ".lan", ".home", ".home.arpa", ".internal", ".intranet",
                  ".private", ".corp", ".localdomain", ".ts.net")

# what an unknown name may still reach: enough to see why and to log in
OPEN_PATHS = frozenset({"/api/healthz", "/api/auth", "/api/login", "/api/logout",
                        "/api/password-reset", "/api/password-reset/confirm"})

_NAME = re.compile(r"[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?(\.[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?)*")


def host_name(header: str | None) -> str | None:
    """The name or address in a Host header, lower case, without the port.
    '' when there is no header (not a browser); None when it cannot be read."""
    h = (header or "").strip().lower()
    if not h:
        return ""
    if h.startswith("["):   # [IPv6]:port
        end = h.find("]")
        rest = h[end + 1:]
        if end < 0 or (rest and not re.fullmatch(r":\d*", rest)):
            return None
        return h[1:end].split("%")[0] or None
    name, sep, port = h.rpartition(":")
    if sep and port.isdigit() and ":" not in name:
        h = name
    h = h.rstrip(".")
    return h or None


def is_ip(name: str) -> bool:
    try:
        ipaddress.ip_address(name)
    except ValueError:
        return False
    return True


def local_name(name: str) -> bool:
    """A name nobody outside can point at this machine (see the module docstring)."""
    if is_ip(name):
        return True
    if not _NAME.fullmatch(name):
        return False
    return "." not in name or name.endswith(LOCAL_SUFFIXES)


def extra_hosts(value: str | None = None) -> tuple[str, ...]:
    """LUNETKA_ALLOWED_HOSTS as patterns: 'map.example.com', '*.example.com', '*'."""
    raw = os.environ.get(ENV, "") if value is None else value
    return tuple(p.strip().lower().rstrip(".") for p in re.split(r"[,\s]+", raw) if p.strip())


def matches(name: str, patterns: tuple[str, ...]) -> bool:
    for p in patterns:
        if p == "*" or p == name:
            return True
        if p.startswith("*.") and (name == p[2:] or name.endswith(p[1:])):
            return True
    return False


def guarded(path: str) -> bool:
    """Is this path refused under an unknown name? The API and the metrics; not the
    frontend's files (nothing of the user's is in them) and not `OPEN_PATHS`."""
    return (path.startswith("/api/") or path == "/metrics") and path not in OPEN_PATHS


class KnownHosts:
    """Names an admin has used, kept in <DATA_DIR>/hosts.json."""

    def __init__(self, data_dir: Path):
        self.path = Path(data_dir) / FILE
        self._lock = threading.Lock()
        self.names: list[str] = []
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            self.names = [n for n in data.get("hosts", []) if isinstance(n, str)][-MAX_KNOWN:]
        except (OSError, ValueError, AttributeError):
            pass

    def __contains__(self, name: str) -> bool:
        return name in self.names

    def learn(self, name: str) -> None:
        with self._lock:
            if name in self.names or not _NAME.fullmatch(name):
                return
            self.names = [*self.names, name][-MAX_KNOWN:]
            try:
                tmp = self.path.with_suffix(".tmp")
                tmp.write_text(json.dumps({"hosts": self.names}, indent=1), encoding="utf-8")
                tmp.replace(self.path)
            except OSError as e:   # still known until the restart
                log.warning("cannot write %s: %s", self.path, e)
        log.info("an admin is logged in under the name %s: it is answered from now on", name)


class HostCheck:
    """`allowed(header)` → (ok, name). `trust(name)`: an admin used it."""

    def __init__(self, data_dir: Path, extra: tuple[str, ...] | None = None):
        self.extra = extra_hosts() if extra is None else extra
        self.known = KnownHosts(data_dir)

    def allowed(self, header: str | None) -> tuple[bool, str | None]:
        name = host_name(header)
        if name == "":
            return True, name   # no Host header: not a browser, so not this attack
        if name is None:
            return False, None
        return local_name(name) or matches(name, self.extra) or name in self.known, name

    def trust(self, name: str | None) -> None:
        if name:
            self.known.learn(name)
