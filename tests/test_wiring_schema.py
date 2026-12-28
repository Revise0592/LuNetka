"""Configs made by the map's wiring mode (frontend/src/lib/wiring.js) must pass the schema.

The frontend tests are node tests and cannot call the schema, so
frontend/tests/wiring-walk.test.js repeats its rules and keeps
tests/fixtures/wiring_walk.json equal to what wiring.js gives; here the real
`parse_config` reads the same outputs. A wiring step once wrote `link.socket` to a
device on an `internet` link and the save failed with `socket_not_cable`.
"""
import json
from pathlib import Path

import pytest

from backend.layout import build_view
from backend.schema import ConfigError, parse_config

SCENARIOS = json.loads((Path(__file__).parent / "fixtures" / "wiring_walk.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("name", sorted(SCENARIOS))
def test_wiring_output_is_a_valid_config(name):
    try:
        cfg = parse_config(SCENARIOS[name])
    except ConfigError as e:
        pytest.fail(f"{name}: {[(i["code"], i["path"]) for i in e.issues]}")
    build_view(cfg)  # and the map can be laid out from it


def test_the_scenarios_cover_the_cases():
    """The fixture is not an empty or cut file: the cases the rules were written for are in it."""
    assert {"internet_child_not_pinned", "fiber_stays_in_sfp", "cable_into_sfp_is_fiber", "walk"} <= set(SCENARIOS)
    links = {n["id"]: n.get("link") or {} for n in SCENARIOS["internet_child_not_pinned"]["nodes"]}
    assert links["r2"] == {"kind": "internet"}
    assert links["ont"]["uplink_socket"] == 4


def test_the_schema_refuses_what_wiring_used_to_write():
    bad = json.loads(json.dumps(SCENARIOS["internet_child_not_pinned"]))
    next(n for n in bad["nodes"] if n["id"] == "r2")["link"]["socket"] = 2
    with pytest.raises(ConfigError) as e:
        parse_config(bad)
    assert [i["code"] for i in e.value.issues] == ["socket_not_cable"]
