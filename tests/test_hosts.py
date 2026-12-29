"""The Host header check (backend/hosts.py): DNS rebinding gets only the login."""
import json

import pytest

from backend import hosts

from .test_admin_api import H, PW, make, setup_admin
from .test_config import minimal


@pytest.mark.parametrize("header,name", [
    ("192.168.1.5:8467", "192.168.1.5"), ("192.168.1.5", "192.168.1.5"), ("[::1]:8467", "::1"),
    ("[fe80::1%25en0]", "fe80::1"), ("LuNetka.Local:8467", "lunetka.local"), ("nas.", "nas"),
    ("", ""), (None, ""), ("[::1", None), ("[::1]x", None), (":8467", None),
])
def test_host_name(header, name):
    assert hosts.host_name(header) == name


@pytest.mark.parametrize("name", [
    "127.0.0.1", "192.168.0.10", "10.1.2.3", "100.101.102.103", "203.0.113.7", "::1", "fd7a:115c:a1e0::5",
    "localhost", "truenas", "homeassistant", "homeassistant.local", "lunetka.local", "nas.lan", "nas.home.arpa",
    "nas.tail1234.ts.net", "app.localhost", "lunetka.default.svc.cluster.local", "host.docker.internal",
])
def test_local_names_are_answered(name):
    assert hosts.local_name(name)


@pytest.mark.parametrize("name", [
    "evil.example", "map.example.com", "192.168.1.5.nip.io", "ts.net.evil.example", "a b", "evil.example/x",
    "local.example.com", "1.2.3.4.5", "", "evil.example:8467", "-x.local",
])
def test_foreign_names_are_not(name):
    assert not hosts.local_name(name)


def test_extra_hosts_patterns():
    extra = hosts.extra_hosts("map.example.com, *.home.example.org  Other.Example.NET.")
    assert extra == ("map.example.com", "*.home.example.org", "other.example.net")
    assert hosts.matches("map.example.com", extra) and hosts.matches("a.b.home.example.org", extra)
    assert hosts.matches("home.example.org", extra) and hosts.matches("other.example.net", extra)
    assert not hosts.matches("xmap.example.com", extra) and not hosts.matches("evilhome.example.org", extra)
    assert hosts.matches("anything.example", hosts.extra_hosts("*")) and hosts.extra_hosts("") == ()


def test_guarded_paths():
    for path in ("/api/config", "/api/status", "/api/setup/password", "/api/admin/config", "/metrics",
                 "/api/history/x", "/api/speedtest", "/api/demo/config"):
        assert hosts.guarded(path), path
    for path in ("/", "/assets/index.js", "/favicon.svg", "/api/healthz", "/api/auth", "/api/login",
                 "/api/password-reset", "/api/password-reset/confirm", "/api/logout"):
        assert not hosts.guarded(path), path


EVIL = {"Host": "evil.example:8467"}


def test_rebinding_cannot_read_the_map_or_claim_a_fresh_instance(tmp_path):
    with make(tmp_path, minimal()) as c:
        for path in ("/api/config", "/api/status", "/metrics"):
            r = c.get(path, headers=EVIL)
            assert r.status_code == 403 and r.json() == {"error": "unknown_host", "host": "evil.example"}, path
        r = c.post("/api/setup/password", json={"password": PW}, headers={**H, **EVIL})
        assert r.status_code == 403 and r.json()["error"] == "unknown_host"
        assert c.get("/api/auth").json()["password_set"] is False
        # what stays open: the health check and the page that explains it
        assert c.get("/api/healthz", headers=EVIL).status_code == 200
        a = c.get("/api/auth", headers=EVIL).json()
        assert a["host_ok"] is False and a["host"] == "evil.example"
        assert "host_ok" not in c.get("/api/auth").json()


@pytest.mark.parametrize("host", [
    "192.168.1.5:8467", "127.0.0.1:8467", "localhost:8467", "[::1]:8467", "100.101.102.103:8467",
    "homeassistant.local:8467", "lunetka.local", "nas.tail1234.ts.net", "truenas:30688", "[fd00::5]:8467",
])
def test_usual_addresses_work(tmp_path, host):
    with make(tmp_path, minimal()) as c:
        assert c.get("/api/config", headers={"Host": host}).status_code == 200
        assert c.post("/api/setup/password", json={"password": PW}, headers={**H, "Host": host}).status_code == 200


def test_a_request_without_a_host_header_is_answered(tmp_path):
    with make(tmp_path, minimal()) as c:
        assert c.get("/api/config", headers={"Host": ""}).status_code == 200


def test_own_domain_is_learned_by_an_admin_login(tmp_path):
    """A reverse proxy with the user's domain: the admin logs in once under that name
    and from then on everybody (the public map too) is answered there."""
    proxy = {"Host": "map.example.com"}
    with make(tmp_path, minimal()) as c:
        setup_admin(c)
        c.cookies.clear()
        assert c.get("/api/config", headers=proxy).status_code == 403
        assert c.post("/api/login", json={"password": "wrong password"}, headers={**H, **proxy}).status_code == 401
        assert c.get("/api/config", headers=proxy).status_code == 403
        assert c.post("/api/login", json={"password": PW}, headers={**H, **proxy}).status_code == 200
        assert c.get("/api/config", headers=proxy).status_code == 200   # the session cookie proves the name
        c.cookies.clear()
        assert c.get("/api/config", headers=proxy).status_code == 200   # remembered: a visitor without a login
        assert c.get("/api/config", headers=EVIL).status_code == 403
        assert json.loads((tmp_path / "hosts.json").read_text()) == {"hosts": ["map.example.com"]}
    with make(tmp_path) as c:   # and after a restart
        assert c.get("/api/config", headers=proxy).status_code == 200


def test_a_session_from_before_the_check_keeps_working(tmp_path):
    """An existing install behind a proxy: the admin's cookie from before the upgrade
    is enough, no new login."""
    with make(tmp_path, minimal()) as c:
        setup_admin(c)   # under the test client's own name: a cookie
        r = c.get("/api/admin/config", headers={"Host": "map.example.com"})
        assert r.status_code == 200
        assert "map.example.com" in c.app.state.hosts.known


def test_allowed_hosts_variable(tmp_path, monkeypatch):
    monkeypatch.setenv("LUNETKA_ALLOWED_HOSTS", "*.example.com")
    with make(tmp_path, minimal()) as c:
        assert c.get("/api/config", headers={"Host": "map.example.com:443"}).status_code == 200
        assert c.get("/api/config", headers=EVIL).status_code == 403
    monkeypatch.setenv("LUNETKA_ALLOWED_HOSTS", "*")
    with make(tmp_path, minimal()) as c:
        assert c.get("/api/config", headers=EVIL).status_code == 200


def test_home_assistant_ingress_carries_any_name(tmp_path, monkeypatch):
    """The Supervisor proxies the panel under Home Assistant's own name (a Nabu Casa
    address, the user's domain): never refused."""
    from backend import hassio
    monkeypatch.setenv("LUNETKA_INSTALL", "homeassistant")
    with make(tmp_path, minimal()) as c:
        nabu = {"Host": "abcdef.ui.nabu.casa"}
        assert c.get("/api/config", headers=nabu).status_code == 403   # not from the Supervisor
        monkeypatch.setattr(hassio, "INGRESS_PEER", "testclient")      # the test client's peer address
        assert c.get("/api/config", headers=nabu).status_code == 200


def test_public_demo_is_not_checked(tmp_path):
    from fastapi.testclient import TestClient

    from backend.main import create_app
    from backend.store import Store
    with TestClient(create_app(Store(tmp_path), start_polling=False, demo_only=True)) as c:
        assert c.get("/api/config", headers={"Host": "demo.example.com"}).status_code == 200
