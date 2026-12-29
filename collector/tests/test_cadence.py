"""Rules that must cover about the same time with runs every other day as with weekly runs (spec 4.6, 6.3, 7.4)."""

from __future__ import annotations

from datetime import date as Date
from datetime import timedelta
from typing import Any

import pytest

from collector.analytics import week_reference, weekly_indices
from collector.config import Settings, load_settings
from collector.io import read_json
from collector.lifecycle import build_directory
from collector.pipeline import process_raw
from collector.rules import Rules

from .sim import ROOT, make_item, simulate

DATES = ["2026-10-13", "2026-10-22", "2026-10-29", "2026-11-16", "2026-11-22", "2026-12-07", "2026-12-21",
         "2026-12-29"]
EVERY_OTHER_DAY = [*DATES, "2026-12-31", "2027-01-02", "2027-01-04", "2027-01-06"]


def days(start: str, step: int, n: int) -> list[str]:
    return [(Date.fromisoformat(start) + timedelta(days=step * i)).isoformat() for i in range(n)]


def directory(dates: list[str], with_cars: set[str], rules: Rules) -> tuple[dict[str, Any], dict[str, Any]]:
    """One model, listed on every run and with offers only on the dates in `with_cars`."""
    obs = {"model": "Audi A8", "engine_group": "TDI", "code": "4N2AAA"}
    models, events = build_directory([(d, ["Audi A8"], [obs] if d in with_cars else []) for d in dates], rules)
    return models[0], events


def retired_on_dates(events: dict[str, Any]) -> list[str]:
    return [d for d, ev in events.items() if ev["models_retired"]]


def test_retirement_with_runs_every_other_day(rules: Rules) -> None:
    dates = days("2026-10-01", 2, 14)  # 10-01 ... 10-27
    m, events = directory(dates[:11], {dates[0]}, rules)  # up to 10-21, 20 days after last seen
    assert m["status"] == "active" and m["empty_runs"] == 10 and retired_on_dates(events) == []
    m, events = directory(dates, {dates[0]}, rules)
    assert m["status"] == "retired" and m["retired_on"] == "2026-10-23"  # first run >= 21 days
    assert retired_on_dates(events) == ["2026-10-23"]
    m, events = directory(dates, {dates[0], dates[-1]}, rules)
    assert m["status"] == "active" and m["empty_runs"] == 0 and m["retired_on"] is None
    assert events[dates[-1]]["models_returned"][0]["model"] == "Audi A8"


def test_retirement_with_weekly_runs_is_unchanged(rules: Rules) -> None:
    dates = days("2026-10-01", 7, 4)
    assert directory(dates[:3], {dates[0]}, rules)[0]["status"] == "active"
    assert directory(dates, {dates[0]}, rules)[0]["retired_on"] == dates[3]  # third empty run, day 21


def test_retirement_needs_three_empty_runs_too(rules: Rules) -> None:
    assert directory(["2026-10-01", "2026-11-01", "2026-12-01"], {"2026-10-01"}, rules)[0]["status"] == "active"


def test_retirement_of_a_model_never_seen_with_offers(rules: Rules) -> None:
    dates = days("2026-10-01", 2, 12)  # 10-01 ... 10-23
    m, _ = directory(dates[:11], set(), rules)
    assert m["last_seen"] is None and m["status"] == "active"
    assert directory(dates, set(), rules)[0]["retired_on"] == "2026-10-23"  # counted from first_seen


def test_week_reference() -> None:
    assert week_reference(DATES, 0, 6) is None
    assert week_reference(DATES, 7, 6) == 6
    assert week_reference(DATES, 4, 6) == 3  # exactly six days
    assert week_reference(EVERY_OTHER_DAY, 8, 6) == 6  # 12-31: 12-29 is only two days older
    assert week_reference(EVERY_OTHER_DAY, 11, 6) == 8
    assert week_reference(days("2026-10-01", 2, 3), 2, 6) == 1  # no run is a week old: the run before


def test_weekly_indices() -> None:
    assert weekly_indices([], 6) == []
    assert weekly_indices(DATES[:1], 6) == [0]
    assert weekly_indices(DATES, 6) == list(range(8))
    assert weekly_indices(EVERY_OTHER_DAY, 6) == [*range(8), 10, 11]  # 01-04 is kept, 01-06 is the newest


def test_weekly_indices_kept_points_do_not_move() -> None:
    dates = days("2026-10-01", 2, 30)
    full = weekly_indices(dates, 6)
    for n in range(1, len(dates) + 1):
        kept = weekly_indices(dates[:n], 6)[:-1]  # all but the appended newest
        assert kept == full[:len(kept)]


@pytest.fixture(scope="module")
def two_day(tmp_path_factory: pytest.TempPathFactory, synthetic: list[dict[str, Any]]) -> tuple[Settings, int]:
    """Six runs two days apart: one more Q5 offer on each, and Q7 4MQCN2 cheaper from the fifth."""
    s = load_settings(ROOT, data=tmp_path_factory.mktemp("cadence") / "data")
    base = synthetic[-1]
    q5 = next(it for it in base["feed"]["items"] if it["model"] == "Audi Q5")
    for i, d in enumerate(days("2026-10-13", 2, 6)):
        raw = simulate(base, d, add_items=[make_item(q5) for _ in range(i)],
                       price_factor={"4MQCN2": 0.9} if i >= 4 else None)
        assert process_raw(s, raw)["status"] == "ok"
    return s, len(base["feed"]["items"])


def test_momentum_uses_the_week_reference(two_day: tuple[Settings, int]) -> None:
    table = read_json(two_day[0].private_dir / "deals.json")
    offers = [dict(zip(table["columns"], r, strict=True)) for r in table["rows"]]
    m = [o["M"] for o in offers if o["code"] == "4MQCN2"]
    # 10-23 against 10-17: a 10 % fall; against the run before (10-21) it would be 0
    assert m and set(m) == {100.0}


def test_latest_deltas_and_sparks(two_day: tuple[Settings, int]) -> None:
    settings, n = two_day
    latest = read_json(settings.public_dir / "dashboard" / "latest.json")
    assert latest["run"]["compared_with"] == "2026-10-17"
    kpi = latest["kpis"]["offers"]
    assert kpi["value"] == n + 5 and kpi["delta"] == 3
    assert kpi["spark"] == [n, n + 3, n + 5]  # 10-13, 10-19 and the newest
    assert latest["kpis"]["models"]["delta"] == 0 and len(latest["kpis"]["models"]["spark"]) == 3
    q5 = next(t for t in latest["models"] if t["slug"] == "q5")
    assert q5["delta"] == 3
    assert len(q5["spark"]["special_median"]) == len(q5["spark"]["priced"]) == 3
    assert q5["spark"]["priced"][-1] == q5["priced"]


def test_sparks_cover_84_days(settings: Settings, synthetic: list[dict[str, Any]]) -> None:
    last = synthetic[-1]
    runs = [synthetic[0], synthetic[1], simulate(last, "2026-10-06"), simulate(last, "2026-12-29", keep_ratio=0.9)]
    for raw in runs:
        assert process_raw(settings, raw)["status"] == "ok"
    latest = read_json(settings.public_dir / "dashboard" / "latest.json")
    n = len(last["feed"]["items"])
    assert latest["kpis"]["offers"]["spark"] == [n, int(n * 0.9)]  # 10-06 is 84 days old, 09-29 is 91
    assert latest["run"]["compared_with"] == "2026-10-06"


def test_first_run_has_nothing_to_compare_with(settings: Settings, synthetic: list[dict[str, Any]]) -> None:
    process_raw(settings, synthetic[0])
    latest = read_json(settings.public_dir / "dashboard" / "latest.json")
    assert latest["run"]["compared_with"] is None and latest["kpis"]["offers"]["delta"] is None
    assert len(latest["kpis"]["offers"]["spark"]) == 1
