"""Core outfit planning pipeline for Closet Kaki.

Optimized for <40s live latency:
- Skips Google Search grounding for Singapore/today requests (uses SINGAPORE_DEFAULT_CONTEXT)
- Uses thinking_level="low" for Neon Planner/Fixer
- Runs deterministic Rule Checker FIRST (fixes hard rules before calling critics)
- Runs 3 Fashion Critics on Hydrogen (fast) — re-runs only if a critic scores < 6
- Serves pre-cached demo chip results instantaneously from data/demo_cache.json
"""

from __future__ import annotations

import copy
import datetime as dt
import json
import re
import time
from typing import Any

from app.checks import failure_notes, has_failures, mark_fixed, run_checks
from app.config import (
    CRITIC_PASS_SCORE,
    DEEP_MODEL,
    DEMO_CACHE_PATH,
    FAST_MODEL,
    MAX_REPAIR_ROUNDS,
    SINGAPORE_DEFAULT_CONTEXT,
    SMART_MODEL,
)
from app.gemini import generate_grounded, generate_json
from app.prompts import (
    CONTEXT_PARSE_PROMPT,
    CONTEXT_PROMPT,
    CRITICS_PROMPT,
    PLANNER_PROMPT,
    REPAIR_PROMPT,
)
from app.schemas import CriticsPanel, OutfitPlan, WeatherContext

HARD_TRIP_RE = re.compile(r"\b([5-9]|\d{2,})\s*days?\b|\bweek\b|\bweeks\b", re.I)
ITEM_LIMIT_RE = re.compile(r"\b(?:max|under|limit|only|within|<=|at most)?\s*(\d{1,2})\s*(?:items?|pieces?|clothes)\b", re.I)
FOREIGN_TRIP_RE = re.compile(
    r"\b(tokyo|japan|osaka|kyoto|hokkaido|seoul|korea|bali|bangkok|thailand|london|paris|europe|"
    r"new york|usa|sydney|melbourne|australia|taipei|taiwan|hong kong|vietnam|hanoi|switzerland|"
    r"italy|rome|milan|china|shanghai|beijing|malaysia|kl|penang|jb|trip|flight|cabin bag|pack for|days in)\b",
    re.I,
)


def is_hard_trip(request: str) -> bool:
    return bool(HARD_TRIP_RE.search(request or ""))


def is_singapore_local(request: str) -> bool:
    """Return True if the request is local Singapore / today (skip slow Search grounding)."""
    return not bool(FOREIGN_TRIP_RE.search(request or ""))


def extract_item_limit(request: str) -> int | None:
    m = ITEM_LIMIT_RE.search(request or "")
    if m:
        val = int(m.group(1))
        if 2 <= val <= 34:
            return val
    return None


def _norm_key(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip().lower())


def _load_cached_plan(request: str) -> dict[str, Any] | None:
    if not DEMO_CACHE_PATH.exists():
        return None
    try:
        cache = json.loads(DEMO_CACHE_PATH.read_text(encoding="utf-8"))
        plans = cache.get("plans") or {}
        hit = plans.get(_norm_key(request))
        if hit:
            res = copy.deepcopy(hit)
            res["cached"] = True
            return res
    except Exception:
        return None
    return None


def _load_any_cached_plan() -> dict[str, Any] | None:
    if not DEMO_CACHE_PATH.exists():
        return None
    try:
        cache = json.loads(DEMO_CACHE_PATH.read_text(encoding="utf-8"))
        plans = cache.get("plans") or {}
        if plans:
            res = copy.deepcopy(next(iter(plans.values())))
            res["cached"] = True
            return res
    except Exception:
        return None
    return None


def save_cached_plan(request: str, result: dict[str, Any]) -> None:
    cache: dict[str, Any] = {}
    if DEMO_CACHE_PATH.exists():
        try:
            cache = json.loads(DEMO_CACHE_PATH.read_text(encoding="utf-8"))
        except Exception:
            cache = {}
    plans = cache.setdefault("plans", {})
    plans[_norm_key(request)] = result
    DEMO_CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    DEMO_CACHE_PATH.write_text(json.dumps(cache, indent=2, ensure_ascii=False), encoding="utf-8")


def _compact_wardrobe_for_planner(items: list[dict]) -> str:
    compact = []
    for i in items:
        compact.append({
            "id": i["id"],
            "category": i.get("category"),
            "subtype": i.get("subtype"),
            "colour": i.get("colour_main"),
            "pattern": i.get("pattern"),
            "material": i.get("material_guess"),
            "breathability": i.get("breathability"),
            "warmth": i.get("warmth"),
            "packable": i.get("packable"),
            "fit": i.get("fit"),
            "formality": i.get("formality"),
            "occasions": i.get("occasions", []),
            "climate": i.get("climate", []),
            "layer_role": i.get("layer_role"),
            "aircon_layer": i.get("aircon_layer"),
            "rain_ok": i.get("rain_ok"),
            "walk_ok": i.get("walk_ok"),
            "buckets": i.get("buckets", []),
            "desc": i.get("description"),
        })
    return json.dumps(compact, ensure_ascii=False)


def _short_wardrobe_lines(items: list[dict]) -> str:
    lines = []
    for i in items:
        ac = " [aircon layer]" if i.get("aircon_layer") else ""
        lines.append(
            f"- {i['id']}: {i.get('description', i.get('subtype'))} "
            f"({i.get('category')}, {i.get('formality')}, warmth={i.get('warmth')}){ac}"
        )
    return "\n".join(lines)


def _describe_outfits(plan: dict, items_by_id: dict[str, dict]) -> str:
    out = []
    for day in plan.get("days", []):
        detailed_items = []
        for iid in day.get("items", []):
            it = items_by_id.get(iid)
            if it:
                detailed_items.append({
                    "id": iid,
                    "category": it.get("category"),
                    "subtype": it.get("subtype"),
                    "colour": it.get("colour_main"),
                    "material": it.get("material_guess"),
                    "breathability": it.get("breathability"),
                    "warmth": it.get("warmth"),
                    "formality": it.get("formality"),
                    "aircon_layer": it.get("aircon_layer"),
                    "rain_ok": it.get("rain_ok"),
                    "walk_ok": it.get("walk_ok"),
                    "description": it.get("description"),
                })
            else:
                detailed_items.append({"id": iid, "unknown": True})
        out.append({
            "label": day.get("label"),
            "occasion": day.get("occasion"),
            "why": day.get("why"),
            "items": detailed_items,
        })
    return json.dumps(out, ensure_ascii=False)


def run_context_agent(request: str) -> tuple[WeatherContext, list[dict]]:
    """Agent 2 (Weather Scout): fast SG default for local requests, Google Search for trips."""
    if is_singapore_local(request):
        return WeatherContext(**SINGAPORE_DEFAULT_CONTEXT), [{
            "step": "Weather Scout (SG Fast Default)",
            "model": "singapore-default",
            "latency_ms": 0,
            "status": "ok",
        }]

    timings: list[dict] = []
    today_str = dt.date.today().strftime("%d %B %Y")
    try:
        summary, m1 = generate_grounded(
            "Weather Scout (Search)",
            CONTEXT_PROMPT.format(request=request, today=today_str),
            model=FAST_MODEL,
        )
        timings.append(m1)
        ctx, m2 = generate_json(
            "Weather Scout (Parse)",
            CONTEXT_PARSE_PROMPT.format(summary=summary),
            WeatherContext,
            model=FAST_MODEL,
        )
        timings.append(m2)
        return ctx, timings
    except Exception as exc:
        print(f"[PIPELINE] Weather Scout fallback to SG defaults: {exc}", flush=True)
        timings.append({
            "step": "Weather Scout (SG Fallback)",
            "model": "default",
            "latency_ms": 0,
            "status": "fallback",
        })
        return WeatherContext(**SINGAPORE_DEFAULT_CONTEXT), timings


def run_planner(
    request: str,
    context: WeatherContext,
    wardrobe_items: list[dict],
    *,
    use_deep: bool = False,
) -> tuple[OutfitPlan, dict]:
    """Agent 3 (Outfit Planner): builds daily outfits & packing list from owned items only."""
    model = DEEP_MODEL if use_deep else SMART_MODEL
    prompt = PLANNER_PROMPT.format(
        wardrobe_tags=_compact_wardrobe_for_planner(wardrobe_items),
        context=context.model_dump_json(),
        request=request,
    )
    return generate_json(
        "Outfit Planner",
        prompt,
        OutfitPlan,
        model=model,
    )


def run_critics(
    plan: OutfitPlan | dict,
    context: WeatherContext | dict,
    request: str,
    wardrobe_items: list[dict],
) -> tuple[CriticsPanel, dict]:
    """Agents 4-6 (Style, Climate, Dress Code Critics) on Hydrogen for fast <4s scoring."""
    plan_dict = plan.model_dump() if hasattr(plan, "model_dump") else dict(plan)
    ctx_dict = context.model_dump() if hasattr(context, "model_dump") else dict(context)
    items_by_id = {i["id"]: i for i in wardrobe_items}

    prompt = CRITICS_PROMPT.format(
        context=json.dumps(ctx_dict, ensure_ascii=False),
        request=request,
        outfits=_describe_outfits(plan_dict, items_by_id),
        wardrobe_short=_short_wardrobe_lines(wardrobe_items),
    )
    panel, meta = generate_json(
        "Fashion Critics (Style / Climate / Dress Code)",
        prompt,
        CriticsPanel,
        model=FAST_MODEL,
    )
    if panel.critics:
        panel.overall = round(sum(c.score for c in panel.critics) / len(panel.critics), 1)
    return panel, meta


def run_repair(
    plan: OutfitPlan | dict,
    failed_checks: list[str],
    critic_notes: list[str],
    wardrobe_items: list[dict],
    context: WeatherContext | dict,
) -> tuple[OutfitPlan, dict]:
    """Agent 7 (Fixer): repairs failed hard rules or critic scores < 6."""
    plan_dict = plan.model_dump() if hasattr(plan, "model_dump") else dict(plan)
    ctx_dict = context.model_dump() if hasattr(context, "model_dump") else dict(context)
    prompt = REPAIR_PROMPT.format(
        plan=json.dumps(plan_dict, ensure_ascii=False),
        failed_checks="\n".join(f"- {f}" for f in failed_checks) or "None",
        critic_notes="\n".join(f"- {n}" for n in critic_notes) or "None",
        wardrobe_tags=_compact_wardrobe_for_planner(wardrobe_items),
        context=json.dumps(ctx_dict, ensure_ascii=False),
    )
    return generate_json(
        "Fixer",
        prompt,
        OutfitPlan,
        model=SMART_MODEL,
    )


def _low_critic_notes(panel: CriticsPanel) -> list[str]:
    notes = []
    for c in panel.critics:
        if c.score < CRITIC_PASS_SCORE:
            notes.append(f"{c.name} ({c.score}/10): {c.verdict} Suggestion: {c.suggestion}")
    return notes


def run_plan_pipeline(
    request: str,
    wardrobe_items: list[dict],
    *,
    existing_plan: dict | None = None,
    existing_context: dict | None = None,
    feedback: str | None = None,
    use_cache: bool = True,
) -> dict[str, Any]:
    """Fast plan -> Rule Checker first -> Fixer (if needed) -> 3 Critics -> optional critic repair."""
    if use_cache and not existing_plan and not feedback:
        cached = _load_cached_plan(request)
        if cached:
            print(f"[PIPELINE] Served cached demo plan for: {request[:60]}", flush=True)
            return cached

    t_total = time.perf_counter()
    items_by_id = {i["id"]: i for i in wardrobe_items}
    timings: list[dict] = []
    item_limit = extract_item_limit(request)

    # Step 1: Context (Weather Scout — instant SG default for local requests, Search for trips)
    if existing_context:
        context = WeatherContext(**existing_context)
    else:
        context, ctx_timings = run_context_agent(request)
        timings.extend(ctx_timings)

    # Step 2: Plan (Outfit Planner) OR direct Fixer tweak (swap_item)
    if existing_plan and feedback:
        plan_obj, m_plan = run_repair(
            existing_plan,
            failed_checks=[],
            critic_notes=[f"User feedback (apply this change): {feedback}"],
            wardrobe_items=wardrobe_items,
            context=context,
        )
        m_plan["step"] = "Fixer (User Swap)"
        timings.append(m_plan)
    else:
        try:
            plan_obj, m_plan = run_planner(
                request,
                context,
                wardrobe_items,
                use_deep=is_hard_trip(request),
            )
            timings.append(m_plan)
        except Exception as exc:
            # Fallback to cached plan if live Gemini fails (e.g. Today's Outfit resilience)
            fallback = _load_cached_plan(request) or _load_any_cached_plan()
            if fallback:
                print(f"[PIPELINE] Live planner failed ({exc}); serving cached fallback.", flush=True)
                return fallback
            raise

    # Step 3: Deterministic Rule Checker FIRST (0ms, no LLM)
    t_rc = time.perf_counter()
    checks = run_checks(plan_obj, items_by_id, context, item_limit=item_limit)
    timings.append({
        "step": "Rule Checker (Python)",
        "model": "deterministic",
        "latency_ms": int((time.perf_counter() - t_rc) * 1000),
        "status": "fail" if has_failures(checks) else "ok",
    })

    rounds: list[dict[str, Any]] = [{"round": 0, "checks": checks, "critics": None}]
    repaired_rounds = 0

    # Repair hard rule failures BEFORE calling critics (saves an entire critics call!)
    while has_failures(checks) and repaired_rounds < MAX_REPAIR_ROUNDS:
        repaired_rounds += 1
        plan_obj, m_fix = run_repair(
            plan_obj,
            failed_checks=failure_notes(checks),
            critic_notes=[],
            wardrobe_items=wardrobe_items,
            context=context,
        )
        m_fix["step"] = f"Fixer (Rule Repair Round {repaired_rounds})"
        timings.append(m_fix)

        t_rc2 = time.perf_counter()
        raw_checks = run_checks(plan_obj, items_by_id, context, item_limit=item_limit)
        checks = mark_fixed(checks, raw_checks)
        timings.append({
            "step": f"Rule Checker (Round {repaired_rounds})",
            "model": "deterministic",
            "latency_ms": int((time.perf_counter() - t_rc2) * 1000),
            "status": "fail" if has_failures(checks) else "fixed",
        })
        rounds.append({"round": repaired_rounds, "checks": checks, "critics": None})

    # Step 4: Call 3 Fashion Critics (Hydrogen, fast) on the rule-checked plan
    critics, m_crit = run_critics(plan_obj, context, request, wardrobe_items)
    timings.append(m_crit)
    rounds[-1]["critics"] = critics.model_dump()
    initial_critics = critics.model_dump()
    before_critics = None

    # Only run a critic repair round if a critic scored < 6 and repair budget remains
    low_notes = _low_critic_notes(critics)
    if low_notes and repaired_rounds < MAX_REPAIR_ROUNDS:
        before_critics = initial_critics
        repaired_rounds += 1
        plan_obj, m_fix = run_repair(
            plan_obj,
            failed_checks=failure_notes(checks),
            critic_notes=low_notes,
            wardrobe_items=wardrobe_items,
            context=context,
        )
        m_fix["step"] = f"Fixer (Critic Repair Round {repaired_rounds})"
        timings.append(m_fix)

        t_rc3 = time.perf_counter()
        raw_checks = run_checks(plan_obj, items_by_id, context, item_limit=item_limit)
        checks = mark_fixed(checks, raw_checks)
        timings.append({
            "step": f"Rule Checker (Round {repaired_rounds})",
            "model": "deterministic",
            "latency_ms": int((time.perf_counter() - t_rc3) * 1000),
            "status": "fail" if has_failures(checks) else "fixed",
        })

        critics, m_crit2 = run_critics(plan_obj, context, request, wardrobe_items)
        m_crit2["step"] = f"Fashion Critics (Round {repaired_rounds})"
        timings.append(m_crit2)
        rounds.append({"round": repaired_rounds, "checks": checks, "critics": critics.model_dump()})

    # Enrich plan days with item thumbnails & descriptions for UI rendering
    plan_dict = plan_obj.model_dump()
    for day in plan_dict.get("days", []):
        day["item_details"] = [
            {
                "id": iid,
                "subtype": items_by_id[iid].get("subtype", iid),
                "colour_main": items_by_id[iid].get("colour_main", ""),
                "category": items_by_id[iid].get("category", ""),
                "aircon_layer": items_by_id[iid].get("aircon_layer", False),
                "thumb_url": items_by_id[iid].get("thumb_url", f"/thumbs/{iid}.jpg"),
            }
            for iid in day.get("items", [])
            if iid in items_by_id
        ]

    packing_details = [
        {
            "id": iid,
            "subtype": items_by_id[iid].get("subtype", iid),
            "colour_main": items_by_id[iid].get("colour_main", ""),
            "thumb_url": items_by_id[iid].get("thumb_url", f"/thumbs/{iid}.jpg"),
        }
        for iid in plan_dict.get("packing_list", [])
        if iid in items_by_id
    ]
    plan_dict["packing_details"] = packing_details

    return {
        "plan": plan_dict,
        "context": context.model_dump(),
        "checks": checks,
        "critics": critics.model_dump(),
        "before_critics": before_critics,
        "rounds": rounds,
        "repaired_rounds": repaired_rounds,
        "timings": timings,
        "total_latency_ms": int((time.perf_counter() - t_total) * 1000),
        "cached": False,
    }
