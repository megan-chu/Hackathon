"""Rule Checker: plain Python, NOT AI. Verifies an outfit plan against hard rules.

Usage (Phase 3 pipeline):
    checks = run_checks(plan, items_by_id, context, item_limit=None)
    if has_failures(checks): ... send failure_notes(checks) to the Fixer ...
    new_checks = mark_fixed(checks, run_checks(repaired_plan, items_by_id, context))

`plan` and `context` may be the Pydantic models from app/schemas.py or plain dicts.
Each check is {"id", "name", "status": "pass" | "fail" | "fixed" | "skip", "detail"}.
"""

from __future__ import annotations

import re
from typing import Any

# Garments that make up "the outfit". Shoes, bags, accessories and outerwear are judged separately.
CORE = {"top", "bottom", "dress", "jumpsuit"}
# These may be worn on consecutive days (you pack one cardigan, one pair of shoes).
REPEAT_OK = {"outerwear", "shoes", "bag", "accessory"}
WORK_WORDS = re.compile(r"\b(work|office|meeting|client|business|pitch|interview|conference)\b", re.I)


def _d(obj: Any) -> dict:
    return obj.model_dump() if hasattr(obj, "model_dump") else dict(obj or {})


def _check(cid: str, name: str, ok: bool | None, detail: str) -> dict:
    status = "skip" if ok is None else ("pass" if ok else "fail")
    return {"id": cid, "name": name, "status": status, "detail": detail}


def _is_warm_layer(item: dict) -> bool:
    return item.get("category") == "outerwear" or (
        item.get("layer_role") in ("mid", "outer") and item.get("category") != "accessory"
    )


def _is_aircon_layer(item: dict) -> bool:
    return bool(item.get("aircon_layer")) or item.get("category") == "outerwear"


def run_checks(plan: Any, items_by_id: dict[str, dict], context: Any, item_limit: int | None = None) -> list[dict]:
    plan, ctx = _d(plan), _d(context)
    days = [_d(day) for day in plan.get("days", [])]
    tmin = ctx.get("temp_c_min")
    indoor = ctx.get("indoor")
    wardrobe_has_shoes = any(i.get("category") == "shoes" for i in items_by_id.values())

    def label(i: int, day: dict) -> str:
        return day.get("label") or f"Day {i + 1}"

    def day_items(day: dict) -> list[dict]:
        return [items_by_id[x] for x in day.get("items", []) if x in items_by_id]

    def cats(day: dict) -> set[str]:
        return {it.get("category") for it in day_items(day)}

    checks: list[dict] = []

    # 1. Every item id exists in the wardrobe.
    unknown = sorted({x for d in days for x in d.get("items", []) if x not in items_by_id})
    checks.append(_check("items_exist", "Only owned items", not unknown,
                         f"Unknown item ids: {', '.join(unknown)}" if unknown else "All items are in the wardrobe"))

    # 2. Each outfit is complete: top + bottom, or a dress / jumpsuit.
    bad = [label(i, d) for i, d in enumerate(days)
           if not ({"top", "bottom"} <= cats(d) or cats(d) & {"dress", "jumpsuit"})]
    checks.append(_check("complete_outfit", "Complete outfit", bool(days) and not bad,
                         "No days in plan" if not days else
                         (f"Missing top+bottom or dress: {', '.join(bad)}" if bad else "Every day has top+bottom or a dress")))

    # 3. Shoes on every day (only if the wardrobe has shoes).
    if wardrobe_has_shoes:
        bad = [label(i, d) for i, d in enumerate(days) if "shoes" not in cats(d)]
        checks.append(_check("shoes", "Shoes included", not bad,
                             f"No shoes: {', '.join(bad)}" if bad else "Every day has shoes"))
    else:
        checks.append(_check("shoes", "Shoes included", None, "No shoes in wardrobe"))

    # 4. Warm layer when it is cool.
    if tmin is not None and tmin < 15:
        bad = [label(i, d) for i, d in enumerate(days) if not any(_is_warm_layer(it) for it in day_items(d))]
        checks.append(_check("warm_layer", f"Layer for {tmin}°C", not bad,
                             f"No warm layer: {', '.join(bad)}" if bad else "Every day has a layer"))
    else:
        checks.append(_check("warm_layer", "Layer for cold", None, f"Min temp {tmin}°C, no layer needed"))

    # 5. Below 10°C the wardrobe has no real winter wear: the plan must say so honestly.
    if tmin is not None and tmin < 10:
        gaps = plan.get("gaps") or []
        checks.append(_check("cold_gap", "Honest about winter gap", bool(gaps),
                             f"Gap flagged: {gaps[0]}" if gaps else f"{tmin}°C but no 'gaps' warning about missing winter wear"))
    else:
        checks.append(_check("cold_gap", "Honest about winter gap", None, "Not below 10°C"))

    # 6. Aircon layer when indoors is air-conditioned.
    if indoor == "aircon":
        bad = [label(i, d) for i, d in enumerate(days) if not any(_is_aircon_layer(it) for it in day_items(d))]
        checks.append(_check("aircon_layer", "Aircon layer", not bad,
                             f"Will be cold indoors, no aircon layer: {', '.join(bad)}" if bad else "Aircon layer on every day"))
    else:
        checks.append(_check("aircon_layer", "Aircon layer", None, f"Indoor is '{indoor}'"))

    # 7. Work occasions: core garments must be smart-casual or formal.
    work_days = [(i, d) for i, d in enumerate(days) if WORK_WORDS.search(f"{d.get('occasion', '')} {d.get('label', '')}")]
    if work_days:
        bad = []
        for i, d in work_days:
            casual = [it["id"] for it in day_items(d) if it.get("category") in CORE and it.get("formality") == "casual"]
            if casual:
                bad.append(f"{label(i, d)} ({', '.join(casual)})")
        checks.append(_check("work_formality", "Work dress code", not bad,
                             f"Too casual for work: {'; '.join(bad)}" if bad else "Work outfits are smart-casual or better"))
    else:
        checks.append(_check("work_formality", "Work dress code", None, "No work occasion"))

    # 8. No top/bottom/dress repeated on consecutive days.
    repeats = []
    for i in range(1, len(days)):
        prev = {it["id"] for it in day_items(days[i - 1]) if it.get("category") not in REPEAT_OK}
        same = sorted(prev & {it["id"] for it in day_items(days[i]) if it.get("category") not in REPEAT_OK})
        if same:
            repeats.append(f"{label(i - 1, days[i - 1])} → {label(i, days[i])}: {', '.join(same)}")
    checks.append(_check("no_repeat", "No back-to-back repeats",
                         None if len(days) < 2 else not repeats,
                         "Single day" if len(days) < 2 else
                         (f"Repeated: {'; '.join(repeats)}" if repeats else "No garment worn two days running")))

    # 9. Packing list within the user's item limit.
    if item_limit:
        packed = {x for x in plan.get("packing_list") or [] if x in items_by_id} or {x for d in days for x in d.get("items", [])}
        checks.append(_check("packing_limit", f"≤ {item_limit} items packed", len(packed) <= item_limit,
                             f"{len(packed)} items packed (limit {item_limit})"))
    else:
        checks.append(_check("packing_limit", "Packing limit", None, "No limit given"))

    return checks


def has_failures(checks: list[dict]) -> bool:
    return any(c["status"] == "fail" for c in checks)


def failure_notes(checks: list[dict]) -> list[str]:
    """One line per failed check, ready to paste into REPAIR_PROMPT."""
    return [f"{c['name']}: {c['detail']}" for c in checks if c["status"] == "fail"]


def mark_fixed(before: list[dict], after: list[dict]) -> list[dict]:
    """Return `after`, with any check that failed in `before` and passes now marked 'fixed'."""
    failed_before = {c["id"] for c in before if c["status"] in ("fail", "fixed")}
    return [{**c, "status": "fixed"} if c["status"] == "pass" and c["id"] in failed_before else c for c in after]
