"""Tests for the Rule Checker against the real tags.json.

Run:  .venv\\Scripts\\python.exe tests\\test_checks.py     (or pytest, if installed)
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.checks import failure_notes, has_failures, mark_fixed, run_checks  # noqa: E402
from app.schemas import OutfitDay, OutfitPlan, WeatherContext  # noqa: E402

_raw = json.loads((ROOT / "data" / "tags.json").read_text(encoding="utf-8"))
ITEMS = {i["id"]: i for i in (_raw if isinstance(_raw, list) else _raw["items"])}

SG = {"location": "Singapore", "dates": "Today", "temp_c_min": 27, "temp_c_max": 33,
      "rain_chance": "40%", "humidity": "high", "indoor": "aircon", "notes": ""}
TOKYO_WINTER = {**SG, "location": "Tokyo", "temp_c_min": 4, "temp_c_max": 11, "indoor": "heated"}


def first(pred):
    return next(i["id"] for i in ITEMS.values() if pred(i))


TOP_SC = first(lambda i: i["category"] == "top" and i["formality"] == "smart-casual" and not i["aircon_layer"])
TOP_SC2 = [i["id"] for i in ITEMS.values() if i["category"] == "top" and i["formality"] == "smart-casual"
           and not i["aircon_layer"] and i["id"] != TOP_SC][0]
TOP_CASUAL = first(lambda i: i["category"] == "top" and i["formality"] == "casual")
BOTTOM_SC = first(lambda i: i["category"] == "bottom" and i["formality"] == "smart-casual")
SHOES = first(lambda i: i["category"] == "shoes")
CARDIGAN = first(lambda i: i["category"] == "outerwear")


def status(checks, cid):
    return next(c for c in checks if c["id"] == cid)["status"]


def plan(*days, gaps=None, packing=None):
    return {"request_summary": "t", "gaps": gaps or [], "packing_list": packing or [],
            "days": [{"label": f"Day {n + 1}", "occasion": occ, "items": items, "why": ""}
                     for n, (occ, items) in enumerate(days)]}


def test_good_singapore_workday_passes():
    c = run_checks(plan(("client meeting", [TOP_SC, BOTTOM_SC, SHOES, CARDIGAN])), ITEMS, SG)
    assert not has_failures(c), failure_notes(c)
    assert status(c, "work_formality") == "pass"
    assert status(c, "no_repeat") == "skip"


def test_accepts_pydantic_models():
    p = OutfitPlan(request_summary="t", days=[OutfitDay(label="Mon", occasion="office", items=[TOP_SC, BOTTOM_SC, SHOES, CARDIGAN], why="")])
    assert not has_failures(run_checks(p, ITEMS, WeatherContext(**SG)))


def test_unknown_item_and_incomplete_outfit_fail():
    c = run_checks(plan(("brunch", ["item-99", TOP_SC])), ITEMS, SG)
    assert status(c, "items_exist") == "fail"
    assert status(c, "complete_outfit") == "fail"
    assert status(c, "shoes") == "fail"


def test_missing_aircon_layer_fails():
    c = run_checks(plan(("office", [TOP_SC, BOTTOM_SC, SHOES])), ITEMS, SG)
    assert status(c, "aircon_layer") == "fail"


def test_casual_top_at_work_fails_but_casual_cardigan_is_ok():
    c = run_checks(plan(("Work", [TOP_CASUAL, BOTTOM_SC, SHOES, CARDIGAN])), ITEMS, SG)
    assert status(c, "work_formality") == "fail"
    assert TOP_CASUAL in next(x for x in c if x["id"] == "work_formality")["detail"]


def test_consecutive_repeat_fails_but_shoes_and_cardigan_may_repeat():
    p = plan(("office", [TOP_SC, BOTTOM_SC, SHOES, CARDIGAN]), ("office", [TOP_SC2, BOTTOM_SC, SHOES, CARDIGAN]))
    c = run_checks(p, ITEMS, SG)
    assert status(c, "no_repeat") == "fail"
    detail = next(x for x in c if x["id"] == "no_repeat")["detail"]
    assert BOTTOM_SC in detail and SHOES not in detail and CARDIGAN not in detail


def test_cold_trip_needs_layer_and_honest_gap():
    p = plan(("sightseeing", [TOP_SC, BOTTOM_SC, SHOES]))
    c = run_checks(p, ITEMS, TOKYO_WINTER)
    assert status(c, "warm_layer") == "fail" and status(c, "cold_gap") == "fail"
    assert status(c, "aircon_layer") == "skip"
    p2 = plan(("sightseeing", [TOP_SC, BOTTOM_SC, SHOES, CARDIGAN]), gaps=["No winter coat owned: buy or borrow one"])
    c2 = run_checks(p2, ITEMS, TOKYO_WINTER)
    assert status(c2, "warm_layer") == "pass" and status(c2, "cold_gap") == "pass"


def test_packing_limit():
    p = plan(("flight", [TOP_SC, BOTTOM_SC, SHOES, CARDIGAN]))
    assert status(run_checks(p, ITEMS, SG, item_limit=3), "packing_limit") == "fail"
    assert status(run_checks(p, ITEMS, SG, item_limit=4), "packing_limit") == "pass"


def test_mark_fixed_after_repair():
    before = run_checks(plan(("office", [TOP_SC, BOTTOM_SC, SHOES])), ITEMS, SG)
    after = mark_fixed(before, run_checks(plan(("office", [TOP_SC, BOTTOM_SC, SHOES, CARDIGAN])), ITEMS, SG))
    assert status(after, "aircon_layer") == "fixed"
    assert status(after, "items_exist") == "pass"
    assert failure_notes(before) == ["Aircon layer: Will be cold indoors, no aircon layer: Day 1"]


if __name__ == "__main__":
    tests = [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_")]
    for name, fn in tests:
        fn()
        print(f"PASS {name}")
    print(f"\n{len(tests)} tests passed")
