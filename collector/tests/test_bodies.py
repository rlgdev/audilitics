"""Body types and the public series of the "When to buy" page (spec 4.6, 6.1)."""

from __future__ import annotations

from dataclasses import replace
from typing import Any

import pytest

from collector.config import Settings, load_settings
from collector.io import read_json, read_json_gz
from collector.lifecycle import BODIES, body_of, build_directory
from collector.pipeline import process_raw
from collector.rules import Rules

from .sim import ROOT, SYNTHETIC_RAWS

# Model names seen in the feed up to 2026-12-21.
EXPECTED = {
    "Sportback": ("A3 Sportback", "A3 Sportback TFSI e", "A3 Sportback e-hybrid", "A6 Sportback e-tron",
                  "RS 3 Sportback", "S3 Sportback", "S6 Sportback e-tron"),
    "Limousine": ("A3 Limousine", "A5 Limousine", "A5 Limousine e-hybrid", "A6 Limousine", "A6 Limousine e-hybrid",
                  "A8", "RS 3 Limousine", "RS 5 Limousine", "S3 Limousine", "S5 Limousine"),
    "Avant": ("A5 Avant", "A5 Avant e-hybrid", "A6 Avant", "A6 Avant e-hybrid", "A6 Avant e-tron", "RS 5 Avant",
              "S5 Avant", "S6 Avant e-tron"),
    "allroad / allstreet": ("A3 allstreet", "A3 allstreet e-hybrid", "A6 allroad", "A6 allroad e-hybrid"),
    "SUV": ("Q3", "Q3 e-hybrid", "Q4 e-tron", "Q5", "Q5 e-hybrid", "Q6 e-tron", "Q7", "Q7 TFSI e", "Q8",
            "Q8 TFSI e", "Q8 e-hybrid", "Q9", "RS Q8", "SQ5", "SQ6 e-tron", "SQ8"),
    "SUV Sportback": ("Q3 Sportback", "Q3 Sportback e-hybrid", "Q4 Sportback e-tron", "Q5 Sportback",
                      "Q5 Sportback e-hybrid", "Q6 Sportback e-tron", "SQ5 Sportback", "SQ6 Sportback e-tron"),
    "GT": ("RS e-tron GT", "RS e-tron GT performance", "S e-tron GT", "e-tron GT quattro"),
    "Other": ("A2 e-tron",),
}


def test_body_of_real_model_names() -> None:
    expected = {f"Audi {n}": body for body, names in EXPECTED.items() for n in names}
    for name, body in expected.items():
        assert body_of(name) == body, name
    assert body_of("Audi S8") == "Limousine"
    assert tuple(EXPECTED) == BODIES


def test_body_override(rules: Rules) -> None:
    obs = [{"model": "Audi Q5", "engine_group": "TDI", "code": "ABC123"}]
    runs = [("2026-09-15", ["Audi Q5"], obs)]
    assert build_directory(runs, rules)[0][0]["body"] == "SUV"
    over = replace(rules, models={"overrides": {"Audi Q5": {"body": "Other"}}})
    assert build_directory(runs, over)[0][0]["body"] == "Other"
    typo = replace(rules, models={"overrides": {"Audi Q5": {"body": "Suv"}}})
    with pytest.raises(ValueError, match="unknown body"):
        build_directory(runs, typo)


@pytest.fixture(scope="module")
def built(tmp_path_factory: pytest.TempPathFactory) -> Settings:
    s = load_settings(ROOT, data=tmp_path_factory.mktemp("bodies") / "data")
    for p in SYNTHETIC_RAWS:
        assert process_raw(s, read_json_gz(p))["status"] == "ok"
    return s


def test_bodies_of_the_public_tree(built: Settings) -> None:
    root = built.public_dir
    t = read_json(root / "dashboard" / "trends.json")
    directory = read_json(root / "meta" / "models.json")
    present = {m["body"] for m in directory}
    assert list(t["bodies"]) == [b for b in BODIES if b in present]
    for key in ("offers", "priced"):
        assert [sum(v) for v in zip(*(s[key] for s in t["bodies"].values()), strict=True)] == t["totals"][key]
    latest = read_json(root / "dashboard" / "latest.json")
    by_slug = {m["slug"]: m["body"] for m in directory}
    assert {m["slug"]: m["body"] for m in latest["models"]} == by_slug
    for slug, body in by_slug.items():
        assert read_json(root / "models" / f"{slug}.json")["model"]["body"] == body
    assert all("body" not in c for c in read_json(root / "dashboard" / "deals.json")["configs"])


def test_lfl_index_null_below_the_minimum_group(built: Settings) -> None:
    root = built.public_dir
    groups: list[dict[str, Any]] = list(read_json(root / "dashboard" / "trends.json")["bodies"].values())
    for p in sorted((root / "models").glob("*.json")):
        m = read_json(p)
        groups.extend(m["engines"].values())
        if len(m["engines"]) == 1:
            # one engine group: the same configurations as the model, so the same index
            assert next(iter(m["engines"].values()))["lfl_index"] == m["timeline"]["lfl_index"], p.name
    below = 0
    for g in groups:
        for priced, v in zip(g["priced"], g["lfl_index"], strict=True):
            assert (v is None) == (priced < built.min_group)
            below += v is None
    assert below > 0
    assert any(v is not None and v != 100.0 for g in groups for v in g["lfl_index"])
