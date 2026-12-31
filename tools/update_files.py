#!/usr/bin/env python3
"""Write the small files a release carries for the servers' daily version check
(backend/updates.py): one per install kind, all with the same content.

    python3 tools/update_files.py v0.9.21 out/
    → out/update-docker.json, update-truenas.json, update-ha.json, update-unraid.json
      each: {"version": "0.9.21"}

The release workflow uploads them to the tag's GitHub release. A server asks for
`releases/latest/download/update-<install>.json`; GitHub's download counter of
each file is the only number the project gets (tools/traffic_log.py keeps it).
The names must match backend.updates.FILES (tests/test_updates.py checks).
Standard library only: the workflow runs it with the runner's Python.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

NAMES = ("update-docker.json", "update-truenas.json", "update-ha.json", "update-unraid.json")


def write(tag: str, out: Path) -> list[Path]:
    version = tag.strip().removeprefix("v")
    if not re.fullmatch(r"\d{1,4}\.\d{1,4}\.\d{1,4}", version):
        raise SystemExit(f"not a release version: {tag!r}")   # a pre-release (v1.0.0-rc1) offers nothing
    out.mkdir(parents=True, exist_ok=True)
    paths = []
    for name in NAMES:
        path = out / name
        path.write_text(json.dumps({"version": version}) + "\n", encoding="utf-8")
        paths.append(path)
    return paths


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    for p in write(sys.argv[1], Path(sys.argv[2])):
        print(p)
