"""Fixes from the review of 28 Dec 2026 (docs/NAPADY.md, section E, items 74-84):
credentials stay with the address they were saved for, imports that would lose data
fail instead, answers stay codes (never a 500), and one bad packet or one stranger
on the network cannot spoil a search or a password reset."""
import asyncio
import copy
import datetime
import struct

import httpx
import pytest
import yaml

from backend import assistant, clients, main, proposals
from backend import names as n
from backend.auth import RESET_ATTEMPTS, RESET_SECONDS, Auth
from backend.migrate import migrate
from backend.schema import ConfigError, Issue, parse_config

from .test_admin_api import H, make, setup_admin
from .test_config import codes, minimal
from .test_names import answer, enc, rr
from .test_proposals import apply, base
from .test_proposals import codes as op_codes
from .test_proposals import node


# ------------------------------------------------------------------ 74: stored credentials and typed addresses
@pytest.fixture
def no_env(monkeypatch):
    for k in ("HA_URL", "HA_TOKEN", "TRUENAS_URL", "TRUENAS_KEY", "SUPERVISOR_TOKEN"):
        monkeypatch.delenv(k, raising=False)


def _spy_integration(monkeypatch):
    seen = []

    async def fake(kind, url, credential, verify_tls):
        seen.append((kind, url, credential))
        return {"state": "online", "reason": "integration_ok", "params": {}, "latency_ms": 1}
    monkeypatch.setattr(main, "test_integration", fake)
    return seen


def test_stored_token_is_only_tested_against_its_own_address(tmp_path, monkeypatch, no_env):
    seen = _spy_integration(monkeypatch)
    with make(tmp_path) as c:
        setup_admin(c)
        c.put("/api/admin/secrets", headers=H, json={
            "home_assistant": {"url": "http://ha.lan:8123", "token": "ha-secret"},
            "truenas": {"url": "https://nas.lan", "api_key": "tn-secret"}})
        test = lambda **data: c.post("/api/admin/integrations/test", headers=H, json=data).json()  # noqa: E731
        # no address typed, the stored one typed again, or another path on it: the stored token
        assert test(integration="home_assistant")["reason"] == "integration_ok"
        assert test(integration="home_assistant", url="http://HA.lan:8123/")["reason"] == "integration_ok"
        assert test(integration="truenas", url="https://nas.lan:443/ui")["reason"] == "integration_ok"
        assert [x[2] for x in seen] == ["ha-secret", "ha-secret", "tn-secret"]
        del seen[:]
        # another host, port or scheme: the stored token stays home
        for kind, url in (("home_assistant", "http://evil.example:8123"), ("home_assistant", "http://ha.lan:9"),
                          ("home_assistant", "https://ha.lan:8123"), ("truenas", "http://nas.lan"),
                          ("truenas", "https://nas.lan.evil.example"), ("truenas", "https://nas.lan@evil.example")):
            r = test(integration=kind, url=url)
            assert (r["state"], r["reason"]) == ("unknown", "integration_credential_needed"), url
            assert r["params"]["integration"] == kind
        assert seen == []
        # a token typed with the new address is the user's own business
        assert test(integration="truenas", url="http://other.lan", token="typed")["reason"] == "integration_ok"
        assert seen == [("truenas", "http://other.lan", "typed")]


def test_supervisor_token_is_not_sent_to_a_typed_address(tmp_path, monkeypatch, no_env):
    from .test_hassio import INGRESS, USER, client
    monkeypatch.setenv("LUNETKA_INSTALL", "homeassistant")
    monkeypatch.setenv("SUPERVISOR_TOKEN", "supervisor-secret")
    seen = _spy_integration(monkeypatch)
    with client(tmp_path, INGRESS) as c:
        test = lambda **data: c.post("/api/admin/integrations/test", headers={**USER, **H},  # noqa: E731
                                     json={"integration": "home_assistant", **data}).json()
        assert test(url="http://evil.example")["reason"] == "integration_credential_needed" and seen == []
        assert test()["reason"] == "integration_ok"
        assert test(url="http://supervisor/core/")["reason"] == "integration_ok"
        assert [x[2] for x in seen] == ["supervisor-secret"] * 2


def test_unifi_test_keeps_stored_credentials_home(tmp_path, monkeypatch, no_env):
    seen = []

    async def fake(u):
        seen.append((u.url, u.api_key, u.username, u.password))
        return {"state": "online", "reason": "clients_ok", "params": {}, "latency_ms": 1}
    monkeypatch.setattr(main, "test_unifi", fake)
    with make(tmp_path) as c:
        setup_admin(c)
        c.put("/api/admin/secrets", headers=H, json={"unifi": {
            "url": "https://unifi.lan", "api_key": "uf-key", "username": "ro", "password": "uf-pass"}})
        test = lambda **data: c.post("/api/admin/integrations/test", headers=H,  # noqa: E731
                                     json={"integration": "unifi", **data}).json()
        assert test(url="https://unifi.lan/")["reason"] == "clients_ok"
        assert seen.pop() == ("https://unifi.lan/", "uf-key", "ro", "uf-pass")
        r = test(url="https://evil.example")
        assert (r["reason"], r["params"]["integration"]) == ("integration_credential_needed", "unifi")
        assert seen == []
        assert test(url="https://evil.example", token="typed")["reason"] == "clients_ok"
        assert seen.pop() == ("https://evil.example", "typed", "ro", None)


def test_ntfy_test_does_not_send_the_stored_token_elsewhere(tmp_path, monkeypatch, no_env):
    seen = []

    async def fake(cfg, channel, secrets):
        seen.append(dict(secrets.alerts.get("ntfy") or {}))
        return {"state": "online", "reason": "alert_sent", "params": {}, "latency_ms": 1}
    with make(tmp_path) as c:
        setup_admin(c)
        monkeypatch.setattr(c.app.state.runtime.alerts, "test", fake)
        c.put("/api/admin/secrets", headers=H,
              json={"alerts": {"ntfy": {"url": "https://ntfy.lan/topic", "token": "tk-secret"}}})
        test = lambda **ntfy: c.post("/api/admin/alerts/test", headers=H,  # noqa: E731
                                     json={"channel": "ntfy", "secrets": {"ntfy": ntfy}})
        test()
        test(url="ntfy.lan/other-topic")  # no scheme = https, as the channel itself reads it
        assert [x.get("token") for x in seen] == ["tk-secret", "tk-secret"]
        test(url="https://evil.example/topic")
        assert seen[-1] == {"url": "https://evil.example/topic"}
        test(url="https://evil.example/topic", token="typed")
        assert seen[-1]["token"] == "typed"


def test_saving_a_new_address_forgets_the_credential_of_the_old_one(tmp_path, no_env):
    with make(tmp_path) as c:
        setup_admin(c)
        put = lambda **data: c.put("/api/admin/secrets", headers=H, json=data).json()  # noqa: E731
        put(home_assistant={"url": "http://ha.lan:8123", "token": "ha-secret"},
            truenas={"url": "https://nas.lan", "api_key": "tn-secret"},
            unifi={"url": "https://unifi.lan", "api_key": "uf-key", "username": "ro", "password": "uf-pass"},
            alerts={"ntfy": {"url": "https://ntfy.lan/topic", "token": "tk-secret"}})
        # the same origin (another path, the form sending everything again): nothing is lost
        r = put(home_assistant={"url": "http://ha.lan:8123/"}, truenas={"url": "https://nas.lan/api"},
                unifi={"url": "https://unifi.lan:443"}, alerts={"ntfy": {"url": "https://ntfy.lan/other"}})
        assert r["home_assistant"]["token_set"] and r["truenas"]["api_key_set"]
        assert r["unifi"]["api_key_set"] and r["unifi"]["password_set"] and r["alerts"]["ntfy"]["token_set"]
        # a new origin without the credential: the old credential goes
        r = put(home_assistant={"url": "http://evil.example"}, truenas={"url": "https://evil.example"},
                unifi={"url": "https://evil.example"}, alerts={"ntfy": {"url": "https://evil.example/topic"}})
        assert not r["home_assistant"]["token_set"] and not r["truenas"]["api_key_set"]
        assert not r["unifi"]["api_key_set"] and not r["unifi"]["password_set"]
        assert r["unifi"]["username"] == "ro" and not r["alerts"]["ntfy"]["token_set"]
        text = (tmp_path / "secrets.yaml").read_text()
        assert not any(x in text for x in ("ha-secret", "tn-secret", "uf-key", "uf-pass", "tk-secret"))
        # a new origin together with its credential
        r = put(home_assistant={"url": "http://ha2.lan", "token": "new"})
        assert r["home_assistant"] == {"url": "http://ha2.lan", "token_set": True}
        # clearing the address and setting another one later is a new origin too
        put(home_assistant={"url": ""})
        assert not put(home_assistant={"url": "http://evil.example"})["home_assistant"]["token_set"]


# ------------------------------------------------------------------ 75: a v2 file that says version 1
def test_v2_file_declared_as_v1_is_not_flattened():
    data = minimal(version=1)
    with pytest.raises(ValueError):
        migrate(data)
    # the same with the v1 `groups` next to v2 keys: mixed, not converted
    with pytest.raises(ValueError):
        migrate({**minimal(version=1), "groups": [{"id": "home", "levels": [["net"], ["router"]]}]})
    # no version at all and no groups: v2 as before
    plain = minimal()
    del plain["version"]
    assert migrate(plain) == (plain, False)


def test_import_of_a_v2_file_declared_as_v1_fails_with_a_code(tmp_path):
    with make(tmp_path) as c:
        setup_admin(c)
        c.put("/api/admin/config", json=minimal(), headers=H)
        r = c.post("/api/admin/config/import", headers=H,
                   json={"yaml": yaml.safe_dump(minimal(version=1)), "apply": True})
        assert r.status_code == 422 and r.json()["issues"][0]["code"] == "migration_failed"
        saved = c.get("/api/admin/config").json()["config"]
        assert saved["nodes"][1]["parent"] == "net" and saved["nodes"][1]["address"] == "192.168.1.1"
        assert c.put("/api/admin/config", json=minimal(version=1), headers=H).status_code == 422


def test_a_real_v1_file_still_converts():
    v1 = {"version": 1, "groups": [{"id": "home", "label": "Home", "levels": [["net"], ["router"]]}],
          "nodes": [{"id": "net", "type": "internet", "name": "Internet"},
                    {"id": "router", "type": "router", "name": "Router", "monitor": {"type": "ping", "host": "1.1.1.1"}}],
          "links": [{"a": "net", "b": "router", "k": "net"}]}
    for src in (v1, {k: v for k, v in v1.items() if k != "version"}):
        data, migrated = migrate(copy.deepcopy(src))
        assert migrated and parse_config(data).node_map()["router"].parent == "net"


# ------------------------------------------------------------------ 76: issue params are always JSON
def test_a_name_that_yaml_read_as_a_date_does_not_break_the_api(tmp_path):
    (tmp_path / "config.yaml").write_text(
        "version: 2\nsites: [{id: home, name: Home}]\n"
        "nodes:\n  - {id: a, name: 2024-01-01, site: home, monitor: {type: home_assistant}}\n")
    with make(tmp_path) as c:
        r = c.get("/api/config")
        assert r.status_code == 200 and r.json()["state"] == "error"
        missing = next(i for i in r.json()["issues"] if i["code"] == "field_required")
        assert missing["params"]["node"] == "2024-01-01"


def test_issue_params_are_text_and_capped():
    i = Issue("x", a=datetime.date(2024, 1, 1), b={"k": "v" * 2000}, c="y" * 2000, d=3, e=None, f=True, g=1.5)
    p = i["params"]
    assert p["a"] == "2024-01-01" and isinstance(p["b"], str) and len(p["b"]) <= 500 and len(p["c"]) <= 500
    assert (p["d"], p["e"], p["f"], p["g"]) == (3, None, True, 1.5)


# ------------------------------------------------------------------ 77: request body limit
def test_large_bodies_are_refused(tmp_path):
    with make(tmp_path) as c:
        big = b'{"password": "' + b"a" * 3_000_000 + b'"}'
        r = c.post("/api/login", content=big, headers={**H, "Content-Type": "application/json"})
        assert r.status_code == 413 and r.json()["error"] == "request_too_large"

        def chunks():  # no Content-Length: counted while it is read
            for _ in range(30):
                yield b"a" * 100_000
        r = c.post("/api/login", content=chunks(), headers={**H, "Content-Type": "application/json"})
        assert r.status_code == 413 and r.json()["error"] == "request_too_large"
        setup_admin(c)
        # ordinary requests and the import's own 1 MB answer are as before
        assert c.put("/api/admin/config", json=minimal(), headers=H).status_code == 200
        r = c.post("/api/admin/config/import", headers=H, json={"yaml": "#" * 1_200_000})
        assert r.status_code == 422 and r.json()["issues"][0]["code"] == "yaml_error"


def test_speed_test_upload_is_not_limited(tmp_path):
    with make(tmp_path) as c:
        token = c.post("/api/speedtest", headers=H).json()["token"]
        r = c.post(f"/api/speedtest/{token}/up", content=b"\0" * 3_000_000, headers=H)
        assert r.status_code == 200 and r.json()["bytes"] == 3_000_000


# ------------------------------------------------------------------ 78: password reset and strangers
def _auth(tmp_path):
    a = Auth(tmp_path)
    a.set_password("first password")
    return a, a.create_reset_code(now=1000)[0]


def test_wrong_guesses_lock_only_the_client_that_made_them(tmp_path):
    a, code = _auth(tmp_path)
    for _ in range(RESET_ATTEMPTS + 3):
        with pytest.raises(ValueError, match="reset_code_invalid"):
            a.use_reset_code("WRONGONE", "second password", now=1001, client="10.0.0.66")
    with pytest.raises(ValueError, match="reset_code_invalid"):  # that client is out, even with the code
        a.use_reset_code(code, "second password", now=1002, client="10.0.0.66")
    assert a.reset_pending(now=1003) and (tmp_path / "password-reset-code.txt").exists() is False
    a.use_reset_code(code, "second password", now=1004, client="10.0.0.2")
    assert a.verify_password("second password")


def test_a_new_request_keeps_a_valid_code(tmp_path):
    a, code = _auth(tmp_path)
    assert a.create_reset_code(now=1000 + RESET_SECONDS - 1) == (None, 1000 + RESET_SECONDS)
    a.use_reset_code(code, "second password", now=1000 + RESET_SECONDS - 1, client="10.0.0.2")
    assert a.verify_password("second password")
    # once it has expired (or was used), a request makes a new one
    newer = a.create_reset_code(now=5000)[0]
    assert newer and newer != code


def test_reset_code_cannot_be_guessed_forever(tmp_path):
    from backend.auth import RESET_TOTAL_ATTEMPTS
    a, code = _auth(tmp_path)
    for i in range(RESET_TOTAL_ATTEMPTS):
        with pytest.raises(ValueError):
            a.use_reset_code("WRONGONE", "second password", now=1001, client=f"c{i}")
    assert not a.reset_pending(now=1002)


def test_reset_survives_a_stranger_on_the_network(tmp_path):
    with make(tmp_path) as c:
        setup_admin(c)
        c.cookies.clear()
        c.post("/api/password-reset", headers=H)
        code = next(x for x in (tmp_path / "password-reset-code.txt").read_text().split() if len(x) == 9 and "-" in x)
        auth = c.app.state.auth
        for _ in range(RESET_ATTEMPTS + 1):  # somebody else guesses
            with pytest.raises(ValueError):
                auth.use_reset_code("AAAAAAAA", "x" * 10, client="10.0.0.66")
        assert auth.create_reset_code()[0] is None  # and asks again: the code stays
        r = c.post("/api/password-reset/confirm", json={"code": code, "password": "brand new pass"}, headers=H)
        assert r.status_code == 200


# ------------------------------------------------------------------ 79: the proposal card shows every change
def test_link_diff_sees_labels_and_duplicates():
    old = base()
    relabelled = copy.deepcopy(old)
    relabelled["links"][0]["label"] = "backup"
    assert proposals.diff(old, relabelled) == [
        {"kind": "add_link", "a": "nas", "b": "lte", "link": "tailscale", "label": "backup"},
        {"kind": "remove_link", "a": "nas", "b": "lte", "link": "tailscale"}]
    doubled = copy.deepcopy(old)
    doubled["links"].append(dict(old["links"][0]))
    assert proposals.diff(old, doubled) == [{"kind": "add_link", "a": "nas", "b": "lte", "link": "tailscale"}]
    assert proposals.diff(doubled, old) == [{"kind": "remove_link", "a": "nas", "b": "lte", "link": "tailscale"}]
    assert proposals.diff(old, copy.deepcopy(old)) == []


def test_add_link_refuses_a_pair_that_is_already_linked():
    for a, b in (("nas", "lte"), ("lte", "nas")):
        assert op_codes({"op": "add_link", "a": a, "b": b}) == ["proposal_link_exists"]
        assert op_codes({"op": "add_link", "a": a, "b": b, "label": "x"}) == ["proposal_link_exists"]
    assert op_codes({"op": "add_link", "a": "nas", "b": "nas"}) == ["proposal_bad_value"]
    # replacing it is remove + add, and the card shows both
    new = apply({"op": "remove_link", "a": "nas", "b": "lte"},
                {"op": "add_link", "a": "nas", "b": "lte", "label": "backup"})
    assert [c["kind"] for c in proposals.diff(base(), new)] == ["add_link", "remove_link"]
    assert "proposal_link_exists" in proposals.CODE_MEANINGS


def test_a_proposal_never_has_an_empty_change_list():
    store = proposals.ProposalStore()
    cfg = parse_config(base())
    p = store.propose("c1", cfg, [{"op": "remove_link", "a": "nas", "b": "lte"},
                                  {"op": "add_link", "a": "lte", "b": "nas", "label": "x"}])
    assert p.changes


def test_moving_and_removing_drop_the_port_of_the_old_parent():
    b = base()
    node(b, "nas")["link"]["port"] = "Gi1/0/2"
    node(b, "cam")["link"] = {"port": "eth3", "label": "PoE"}
    moved = proposals.apply_operations(b, [{"op": "move_node", "id": "nas", "parent": "router"}])
    assert node(moved, "nas")["link"] == {"kind": "cable"}  # neither the old socket nor the old port
    kept = proposals.apply_operations(b, [{"op": "move_node", "id": "nas", "parent": "router",
                                           "link": {"port": "5"}}])
    assert node(kept, "nas")["link"] == {"kind": "cable", "port": "5"}
    same = proposals.apply_operations(b, [{"op": "move_node", "id": "nas", "parent": "switch",
                                           "link": {"label": "x"}}])
    assert node(same, "nas")["link"]["port"] == "Gi1/0/2"
    gone = proposals.apply_operations(b, [{"op": "remove_node", "id": "nas"}])
    assert node(gone, "cam")["parent"] == "switch" and node(gone, "cam")["link"] == {"kind": "cable", "label": "PoE"}


# ------------------------------------------------------------------ 80: what the model is told
def test_monitor_urls_reach_the_model_without_credentials():
    data = minimal()
    data["nodes"][2]["monitor"] = {"type": "http", "url": "https://admin:hunter2@nas.lan:8443/health?token=abc#x"}
    data["nodes"][1]["monitor"] = {"type": "http", "url": "http://192.168.1.1/status"}
    cfg = parse_config(data)
    out = assistant.config_json(cfg)
    assert out["nodes"][2]["monitor"]["url"] == "https://nas.lan:8443/health"
    assert out["nodes"][1]["monitor"]["url"] == "http://192.168.1.1/status"
    assert "hunter2" not in str(out) and "abc" not in str(out)
    assert cfg.nodes[2].monitor.url.startswith("https://admin:hunter2@")  # the config itself is untouched
    assert assistant.config_json(None) == {}


# ------------------------------------------------------------------ 81: nonsense in the config
def test_self_links_and_repeated_links_are_dropped_on_load():
    cfg = parse_config(minimal(links=[
        {"a": "nas", "b": "nas", "kind": "tailscale"},
        {"a": "nas", "b": "router", "kind": "tailscale"},
        {"a": "nas", "b": "router", "kind": "tailscale"},
        {"a": "router", "b": "nas", "kind": "tailscale"},
        {"a": "nas", "b": "router", "kind": "tailscale", "label": "second"},
        {"a": "nas", "b": "router"}]))
    assert [(x.a, x.b, x.kind, x.label) for x in cfg.links] == [
        ("nas", "router", "tailscale", None), ("nas", "router", "tailscale", "second"),
        ("nas", "router", "cable", None)]


def test_empty_names_fall_back_to_the_id():
    data = minimal(sites=[{"id": "home", "name": "  "}])
    data["nodes"][2]["name"] = ""
    cfg = parse_config(data)
    assert cfg.sites[0].name == "home" and cfg.nodes[2].name == "nas"


def test_a_socket_without_a_parent_or_as_yes_is_ignored():
    data = minimal()
    data["nodes"][1]["ports"] = {"lan": 4, "wan": 1}
    data["nodes"][0]["link"] = {"kind": "cable", "socket": 3}   # nothing to plug into
    data["nodes"][2]["link"] = {"socket": True, "uplink_socket": False}
    cfg = parse_config(data)
    assert cfg.nodes[0].link.socket is None
    assert cfg.nodes[2].link.socket is None and cfg.nodes[2].link.uplink_socket is None
    data["nodes"][2]["link"] = {"socket": 2}
    assert parse_config(data).nodes[2].link.socket == 2
    data["nodes"][2]["link"] = {"socket": "two"}
    assert codes(data) == ["invalid_field"]


def test_a_site_and_a_device_may_share_an_id():
    # the wizard numbers the two apart (a location "NAS" and a device "NAS"): such files exist
    data = minimal(sites=[{"id": "nas", "name": "NAS"}])
    for x in data["nodes"]:
        if x.get("site"):
            x["site"] = "nas"
    assert parse_config(data).site_of("nas") == "nas"


# ------------------------------------------------------------------ 83: codes instead of a 500
def test_unifi_test_with_a_malformed_address_or_reply_answers_a_code():
    bad = clients.UnifiSettings(url="http://[", api_key="k")
    r = asyncio.run(main.test_unifi(bad))
    assert (r["state"], r["reason"]) == ("down", "integration_unreachable")

    for body in ([], [1, 2], {"data": "nope"}, {"data": [1]}, "text", None):
        def handler(request, body=body):
            return httpx.Response(200, json=body)

        async def read(user=None):
            u = clients.UnifiSettings(url="https://unifi.lan", api_key="k", username=user,
                                      password="p" if user else None)
            async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
                return await clients.unifi_sightings(u, client)
        for user in (None, "ro"):  # the official API (a key) and the classic one (an account)
            try:
                found = asyncio.run(read(user))
            except clients.SourceError as e:
                assert e.code == "clients_bad_reply", (body, user)
            else:  # an object with nothing usable in it: no clients, but never an exception
                assert found == [] and isinstance(body, dict), (body, user)


def test_secrets_with_a_model_that_is_not_text(tmp_path):
    with make(tmp_path) as c:
        setup_admin(c)
        for model in ({"a": 1}, ["claude"], 5, "no-such-model"):
            assert c.put("/api/admin/secrets", headers=H, json={"assistant": {"model": model}}).status_code == 400


def test_import_of_deeply_nested_yaml_answers_a_code(tmp_path):
    with make(tmp_path) as c:
        setup_admin(c)
        for text in ("[" * 5000, "a: " + "{b: " * 3000 + "1" + "}" * 3000):
            r = c.post("/api/admin/config/import", headers=H, json={"yaml": text})
            assert r.status_code == 422 and r.json()["issues"][0]["code"] == "yaml_error"


# ------------------------------------------------------------------ 84: one bad mDNS packet
def test_a_malformed_answer_does_not_discard_the_other_names():
    good = answer(rr(enc("5", "0", "168", "192", "in-addr", "arpa"), n.PTR, enc("nas", "local")))
    nameless = answer(rr(enc(), n.A, bytes([192, 168, 0, 7])),          # an A record of the root name
                      rr(enc("tv", "local"), n.A, bytes([192, 168, 0, 8])))
    out = n.names_from_answers([("192.168.0.7", nameless), ("192.168.0.5", good)])
    assert out == {"192.168.0.5": ["nas"], "192.168.0.8": ["tv"]}
    assert n.types_from_answers([("192.168.0.7", nameless), ("192.168.0.5", good)]) == {}


def test_each_packet_is_read_on_its_own(monkeypatch):
    good = answer(rr(enc("5", "0", "168", "192", "in-addr", "arpa"), n.PTR, enc("nas", "local")))
    real = n.parse_dns

    def flaky(data):
        if data == b"boom":
            raise IndexError("a record nobody thought of")
        return real(data)
    monkeypatch.setattr(n, "parse_dns", flaky)
    assert n.names_from_answers([("x", b"boom"), ("192.168.0.5", good)]) == {"192.168.0.5": ["nas"]}
    assert struct.calcsize(">6H") == 12
