#!/usr/bin/env python3
"""Read the tables of tools/traffic_log.py (`stats/`) as a short report: how many
LuNetka servers are running, on which version and how they were installed, next
to the repository's visitors.

    tools/traffic_report.py             # the last 14 days
    tools/traffic_report.py --days 30

**How running servers are counted.** Every server with the daily version check
on (backend/updates.py) downloads `update-<install>.json` of the newest release
once a day; a server on an older version also downloads the same file of its
own release. `stats/downloads.csv` holds each file's download counter as it
stood on the day of a reading, so for one day:

- what the newest release's files gained = all checking servers, by install kind;
- what an older release's files gained = the servers still on that version;
- servers on the newest version = the first minus the second.

When readings are more than a day apart the gain is spread evenly over the days
in between. The numbers are approximate: a server that restarts checks again,
one behind a firewall or with the check off is not counted, the Mac app and
`:edge` builds never ask, and on a release day both the old and the new newest
release are hit. A file's first reading counts everything since its release.

Standard library only (it runs under the system Python, like traffic_log.py).
"""
from __future__ import annotations

import csv
import re
import sys
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "stats"
REPO = "oskar-stierand/LuNetka"
KINDS = {"update-docker.json": "docker", "update-truenas.json": "truenas",
         "update-ha.json": "ha", "update-unraid.json": "unraid"}
TAG = re.compile(r"^v(\d+)\.(\d+)\.(\d+)$")


def version(tag: str) -> tuple[int, ...] | None:
    m = TAG.match(tag)
    return tuple(int(g) for g in m.groups()) if m else None


def daily_gains(rows: list[dict]) -> dict[date, dict[tuple[str, str], float]]:
    """day → {(release tag, file): downloads gained that day}, from the counters'
    readings. A gap between readings is spread evenly over its days."""
    series: dict[tuple[str, str], list[tuple[date, int]]] = defaultdict(list)
    for r in rows:
        if r.get("repo") != REPO or r.get("file") not in KINDS or version(r.get("release", "")) is None:
            continue
        try:
            series[(r["release"], r["file"])].append((date.fromisoformat(r["read_on"]), int(r["downloads_total"])))
        except (KeyError, ValueError):
            continue
    out: dict[date, dict[tuple[str, str], float]] = defaultdict(dict)
    for key, readings in series.items():
        readings.sort()
        prev_day, prev_total = None, 0
        for day, total in readings:
            gain = max(0, total - prev_total)   # a counter never falls; a lower reading is noise
            days = (day - prev_day).days if prev_day else 1
            for i in range(max(1, days)):
                out[day - timedelta(days=i)][key] = gain / max(1, days)
            prev_day, prev_total = day, total
    return out


def servers(rows: list[dict]) -> dict[date, dict]:
    """day → {"total", "kinds": {kind: n}, "versions": {"0.9.21": n}, "latest": "0.9.21"}."""
    result = {}
    for day, gains in sorted(daily_gains(rows).items()):
        tags = sorted({tag for tag, _ in gains}, key=version)
        latest = tags[-1]
        kinds = {kind: gains.get((latest, name), 0.0) for name, kind in KINDS.items()}
        total = sum(kinds.values())
        versions = {tag[1:]: sum(n for (t, _), n in gains.items() if t == tag) for tag in tags[:-1]}
        versions[latest[1:]] = max(0.0, total - sum(versions.values()))
        result[day] = {"total": total, "kinds": kinds, "latest": latest[1:],
                       "versions": {v: n for v, n in versions.items() if n > 0}}
    return result


def read(name: str) -> list[dict]:
    path = OUT / name
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def num(n: float) -> str:
    return str(int(n)) if abs(n - round(n)) < 0.05 else f"{n:.1f}"


def report(days: int = 14, today: date | None = None) -> str:
    today = today or date.today()
    since = today - timedelta(days=days - 1)
    lines = [f"LuNetka: the last {days} days (to {today.isoformat()})", ""]

    running = {d: s for d, s in servers(read("downloads.csv")).items() if d >= since}
    lines.append("Running servers a day (from the version check)")
    if not running:
        lines.append("  no reading yet: stats/downloads.csv has no update-*.json counters")
    else:
        lines.append(f"  {'day':<10}  {'all':>4}  {'docker':>6} {'truenas':>7} {'ha':>4} {'unraid':>6}   versions")
        for d, s in sorted(running.items()):
            k = s["kinds"]
            vers = ", ".join(f"{v}: {num(n)}" for v, n in sorted(s["versions"].items(), key=lambda x: version("v" + x[0]),
                                                                reverse=True))
            lines.append(f"  {d.isoformat():<10}  {num(s['total']):>4}  {num(k['docker']):>6} {num(k['truenas']):>7} "
                         f"{num(k['ha']):>4} {num(k['unraid']):>6}   {vers}")
        lines.append("  (the first day of a release counts everything since it was published)")

    lines += ["", "Repository visitors a day (github.com/" + REPO + ")"]
    visits = [r for r in read("daily.csv") if r.get("repo") == REPO and r.get("date", "") >= since.isoformat()]
    if not visits:
        lines.append("  no reading yet")
    else:
        lines.append(f"  {'day':<10}  {'visitors':>8} {'views':>6} {'cloners':>8}")
        for r in sorted(visits, key=lambda r: r["date"]):
            lines.append(f"  {r['date']:<10}  {r['unique_visitors']:>8} {r['views']:>6} {r['unique_cloners']:>8}")

    totals = sorted((r for r in read("totals.csv") if r.get("repo") == REPO), key=lambda r: r["read_on"])
    if totals:
        first = next((r for r in totals if r["read_on"] >= since.isoformat()), totals[-1])
        last = totals[-1]
        lines += ["", f"Stars {last['stars']} (was {first['stars']} on {first['read_on']}), forks {last['forks']}, "
                      f"watchers {last['watchers']}, open issues {last['open_issues']}"]

    private = sorted({r["referrer"] for r in read("referrers.csv") if r.get("repo") == REPO
                      and re.match(r"^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|[^.]+$|.*\.(local|lan|internal|home\.arpa)$)",
                                   r.get("referrer", ""))})
    if private:
        lines += ["", f"Referrers from private networks seen so far: {len(private)} (a sign of real installs; "
                      "the addresses stay in stats/referrers.csv)"]
    return "\n".join(lines)


if __name__ == "__main__":
    args = sys.argv[1:]
    n = int(args[args.index("--days") + 1]) if "--days" in args else 14
    print(report(n))
