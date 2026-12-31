#!/usr/bin/env python3
"""Keep GitHub's traffic numbers, which GitHub itself drops after 14 days.

Reads the traffic of the project's repositories with the `gh` CLI (it needs
the owner's login) and merges it into CSV tables in `stats/`, which is in
.gitignore: the referrers include addresses from other people's networks, so
the tables must stay off the public repository.

It also keeps the download counter of every file of every release
(`stats/downloads.csv`). The counters only grow, so the difference between two
days is what was downloaded in between. For the `update-<install>.json` files
that is the servers' daily version check (backend/updates.py): every server
that has the check on downloads the newest release's file once a day, and a
server on an older version also the file of its own release. So, per day,
the newest release's files count all checking servers by install kind, and an
older release's files count the servers still on that version. `update.json`
is the Mac app's own check, the .dmg files are downloads of the Mac app.

Run it at least once every two weeks; a daily run loses nothing. Days already
in the tables are overwritten with the newer numbers, because GitHub keeps
counting the current day.

    tools/traffic_log.py            # merge today's reading into stats/
    tools/traffic_log.py --dry-run  # read and report, write nothing
"""

from __future__ import annotations

import csv
import json
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

REPOS = ["oskar-stierand/LuNetka", "oskar-stierand/unraid-templates"]
OUT = Path(__file__).resolve().parent.parent / "stats"
GH = shutil.which("gh") or "/opt/homebrew/bin/gh"


def gh(path: str):
    result = subprocess.run(
        [GH, "api", path], capture_output=True, text=True, timeout=60
    )
    if result.returncode != 0:
        raise RuntimeError(f"gh api {path}: {result.stderr.strip()}")
    return json.loads(result.stdout)


def merge(name: str, header: list[str], key_len: int, rows: list[list], dry: bool) -> int:
    """Merge rows into a table; the first key_len columns identify a row."""
    path = OUT / name
    table: dict[tuple, list] = {}
    if path.exists():
        with path.open(newline="", encoding="utf-8") as f:
            reader = csv.reader(f)
            next(reader, None)
            for row in reader:
                table[tuple(row[:key_len])] = row
    before = len(table)
    for row in rows:
        row = [str(v) for v in row]
        table[tuple(row[:key_len])] = row
    if not dry:
        OUT.mkdir(exist_ok=True)
        tmp = path.with_suffix(".tmp")
        with tmp.open("w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow(header)
            writer.writerows(table[k] for k in sorted(table))
        tmp.replace(path)
    return len(table) - before


def main() -> int:
    dry = "--dry-run" in sys.argv[1:]
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    daily, referrers, paths, totals, downloads = [], [], [], [], []
    for repo in REPOS:
        clones = {c["timestamp"][:10]: c for c in gh(f"repos/{repo}/traffic/clones")["clones"]}
        views = {v["timestamp"][:10]: v for v in gh(f"repos/{repo}/traffic/views")["views"]}
        for day in sorted(set(clones) | set(views)):
            c, v = clones.get(day, {}), views.get(day, {})
            daily.append([day, repo, c.get("count", 0), c.get("uniques", 0),
                          v.get("count", 0), v.get("uniques", 0)])
        for r in gh(f"repos/{repo}/traffic/popular/referrers"):
            referrers.append([today, repo, r["referrer"], r["count"], r["uniques"]])
        for p in gh(f"repos/{repo}/traffic/popular/paths"):
            paths.append([today, repo, p["path"], p["count"], p["uniques"]])
        info = gh(f"repos/{repo}")
        totals.append([today, repo, info["stargazers_count"], info["forks_count"],
                       info["subscribers_count"], info["open_issues_count"]])
        for release in gh(f"repos/{repo}/releases?per_page=100"):
            for asset in release.get("assets", []):
                downloads.append([today, repo, release["tag_name"], asset["name"],
                                  asset["download_count"]])

    added = {
        "daily.csv": merge("daily.csv", ["date", "repo", "clones", "unique_cloners",
                                         "views", "unique_visitors"], 2, daily, dry),
        "referrers.csv": merge("referrers.csv", ["read_on", "repo", "referrer",
                                                 "views_14d", "unique_14d"], 3, referrers, dry),
        "paths.csv": merge("paths.csv", ["read_on", "repo", "path",
                                         "views_14d", "unique_14d"], 3, paths, dry),
        "totals.csv": merge("totals.csv", ["read_on", "repo", "stars", "forks",
                                           "watchers", "open_issues"], 2, totals, dry),
        "downloads.csv": merge("downloads.csv", ["read_on", "repo", "release", "file",
                                                 "downloads_total"], 4, downloads, dry),
    }
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    note = " (dry run, nothing written)" if dry else ""
    print(f"{stamp} traffic log{note}: " +
          ", ".join(f"{name} +{count}" for name, count in added.items()))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:  # shown in the launchd log
        print(f"traffic log failed: {exc}", file=sys.stderr)
        sys.exit(1)
