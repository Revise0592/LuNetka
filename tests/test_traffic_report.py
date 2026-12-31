"""tools/traffic_report.py: running servers from the release files' download counters.
All numbers here are made up."""
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import traffic_report as tr  # noqa: E402

sys.path.pop(0)
R = tr.REPO


def row(day, tag, name, total, repo=R):
    return {"read_on": day, "repo": repo, "release": tag, "file": name, "downloads_total": str(total)}


def test_servers_by_kind_and_version():
    rows = [
        # day 1: only 0.9.21 exists; 5 docker + 2 ha servers checked
        row("2027-01-01", "v0.9.21", "update-docker.json", 5), row("2027-01-01", "v0.9.21", "update-ha.json", 2),
        # day 2: 6 docker, 2 ha, 1 truenas
        row("2027-01-02", "v0.9.21", "update-docker.json", 11), row("2027-01-02", "v0.9.21", "update-ha.json", 4),
        row("2027-01-02", "v0.9.21", "update-truenas.json", 1),
        # day 3: 0.9.22 is out. 10 servers ask the newest release; 4 of them are still on 0.9.21
        row("2027-01-03", "v0.9.22", "update-docker.json", 7), row("2027-01-03", "v0.9.22", "update-ha.json", 2),
        row("2027-01-03", "v0.9.22", "update-truenas.json", 1),
        row("2027-01-03", "v0.9.21", "update-docker.json", 14), row("2027-01-03", "v0.9.21", "update-ha.json", 5),
        row("2027-01-03", "v0.9.21", "update-truenas.json", 1),
        # not counted: the Mac app's file, another repository, a tag that is not a version
        row("2027-01-03", "v0.9.22", "update.json", 50), row("2027-01-03", "v0.9.22", "update-docker.json", 99, "x/y"),
        row("2027-01-03", "macos-dev", "update-docker.json", 99),
    ]
    s = tr.servers(rows)
    assert s[date(2027, 1, 1)] == {"total": 7, "kinds": {"docker": 5, "truenas": 0, "ha": 2, "unraid": 0},
                                   "latest": "0.9.21", "versions": {"0.9.21": 7}}
    assert s[date(2027, 1, 2)]["total"] == 9 and s[date(2027, 1, 2)]["kinds"]["truenas"] == 1
    d3 = s[date(2027, 1, 3)]
    assert d3["latest"] == "0.9.22" and d3["total"] == 10
    assert d3["kinds"] == {"docker": 7, "truenas": 1, "ha": 2, "unraid": 0}
    assert d3["versions"] == {"0.9.21": 4, "0.9.22": 6}


def test_a_gap_between_readings_is_spread_over_its_days():
    rows = [row("2027-01-01", "v0.9.21", "update-docker.json", 4),
            row("2027-01-04", "v0.9.21", "update-docker.json", 16)]   # 12 in three days
    s = tr.servers(rows)
    assert [s[date(2027, 1, d)]["total"] for d in (1, 2, 3, 4)] == [4, 4, 4, 4]


def test_odd_rows_do_not_break_it():
    rows = [row("2027-01-02", "v0.9.21", "update-docker.json", 3), row("2027-01-03", "v0.9.21", "update-docker.json", 1),
            {"read_on": "nonsense", "repo": R, "release": "v0.9.21", "file": "update-ha.json", "downloads_total": "x"}, {}]
    s = tr.servers(rows)
    assert s[date(2027, 1, 2)]["total"] == 3 and s[date(2027, 1, 3)]["total"] == 0   # a counter never falls
    assert tr.servers([]) == {}


def test_report_reads_the_tables(tmp_path, monkeypatch):
    monkeypatch.setattr(tr, "OUT", tmp_path)
    assert "no reading yet" in tr.report(7, date(2027, 1, 3))
    (tmp_path / "downloads.csv").write_text(
        "read_on,repo,release,file,downloads_total\n"
        f"2027-01-02,{R},v0.9.21,update-docker.json,5\n2027-01-03,{R},v0.9.21,update-docker.json,12\n"
        f"2027-01-03,{R},v0.9.21,update-ha.json,2\n")
    (tmp_path / "daily.csv").write_text(
        "date,repo,clones,unique_cloners,views,unique_visitors\n"
        f"2027-01-03,{R},40,12,90,18\n2026-01-01,{R},1,1,1,1\n")
    (tmp_path / "totals.csv").write_text(
        f"read_on,repo,stars,forks,watchers,open_issues\n2027-01-02,{R},3,0,1,0\n2027-01-03,{R},5,1,1,0\n")
    (tmp_path / "referrers.csv").write_text(
        f"read_on,repo,referrer,views_14d,unique_14d\n2027-01-03,{R},192.168.1.10,3,1\n2027-01-03,{R},github.com,9,4\n")
    text = tr.report(7, date(2027, 1, 3))
    fields = [line.split() for line in text.splitlines() if line.strip().startswith("2027-01-03")]
    assert fields == [["2027-01-03", "9", "7", "0", "2", "0", "0.9.21:", "9"], ["2027-01-03", "18", "90", "12"]]
    assert "2026-01-01" not in text
    assert "Stars 5 (was 3 on 2027-01-02), forks 1" in text
    assert "private networks seen so far: 1" in text and "192.168.1.10" not in text
