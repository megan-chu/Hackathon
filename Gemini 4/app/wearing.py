"""Phase 5: "What am I wearing?" (Outfit Scanner + Rule Checker + critics).

Live photo + numbered contact sheet -> matched wardrobe item ids -> checks + 3 critics -> one-line advice.
The uploaded photo is kept in memory only, never written to disk.

Wire-up in app/main.py (one line):
    from app.wearing import router as wearing_router; app.include_router(wearing_router)
"""

from __future__ import annotations

import json
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.checks import run_checks
from app.config import CONTACT_SHEET_PATH, FAST_MODEL, SINGAPORE_DEFAULT_CONTEXT, TAGS_PATH
from app.gemini import generate_json
from app.pipeline import _short_wardrobe_lines, run_context_agent, run_critics
from app.prompts import WEARING_PROMPT
from app.schemas import WearingScanResult, WeatherContext

MATCH_MIN_CONF = 0.6   # at or above: "you're wearing"; below: "maybe" (shown, but not judged)
MAX_UPLOAD_BYTES = 15 * 1024 * 1024
DEFAULT_OCCASION = "a normal Singapore workday: hot outside, cold aircon inside"

router = APIRouter()


def _load_items() -> list[dict]:
    raw = json.loads(TAGS_PATH.read_text(encoding="utf-8"))
    return raw if isinstance(raw, list) else raw.get("items", [])


def _card(item: dict, match: Any) -> dict:
    return {
        "id": item["id"],
        "label": f"{item.get('colour_main', '')} {item.get('subtype', '')}".strip(),
        "category": item.get("category"),
        "thumb_url": f"/thumbs/{item['id']}.jpg",
        "confidence": round(match.confidence, 2),
        "evidence": match.evidence,
    }


def match_wardrobe(photo: bytes, items: list[dict]) -> tuple[WearingScanResult, dict]:
    """Outfit Scanner: which numbered wardrobe items are visible in the photo."""
    id_map = ", ".join(f"{int(i['id'].split('-')[1])}={i['id']}" for i in items)
    prompt = WEARING_PROMPT.format(id_map=id_map, wardrobe_short=_short_wardrobe_lines(items))
    return generate_json("Outfit Scanner", prompt, WearingScanResult, model=FAST_MODEL,
                         images=[photo, CONTACT_SHEET_PATH])


def _suggest_layer(worn: list[dict], items: list[dict], ctx: dict) -> dict | None:
    """If indoor is aircon and nothing worn is an aircon layer, suggest one from the wardrobe."""
    if ctx.get("indoor") != "aircon" or any(i.get("aircon_layer") or i.get("category") == "outerwear" for i in worn):
        return None
    worn_ids = {i["id"] for i in worn}
    smart = any(i.get("formality") != "casual" for i in worn if i.get("category") in ("top", "bottom", "dress"))
    options = [i for i in items if (i.get("aircon_layer") or i.get("category") == "outerwear") and i["id"] not in worn_ids]
    # Prefer a matching formality, then real outerwear, then warmth.
    options.sort(key=lambda i: ((i.get("formality") != "casual") != smart, i.get("category") != "outerwear", -(i.get("warmth") or 0)))
    return options[0] if options else None


def scan_outfit(photo: bytes, occasion: str = DEFAULT_OCCASION, live_weather: bool = False) -> dict:
    t0 = time.perf_counter()
    items = _load_items()
    by_id = {i["id"]: i for i in items}
    timings: list[dict] = []

    # Scanner and (optional, slow ~20s) Weather Scout run in parallel.
    with ThreadPoolExecutor(max_workers=2) as pool:
        scan_f = pool.submit(match_wardrobe, photo, items)
        ctx_f = pool.submit(run_context_agent, f"What to wear today in Singapore for {occasion}") if live_weather else None
        scan, meta = scan_f.result()
        timings.append(meta)
        if ctx_f:
            ctx_model, ctx_t = ctx_f.result()
            timings.extend(ctx_t)
        else:
            ctx_model = WeatherContext(**SINGAPORE_DEFAULT_CONTEXT)
            timings.append({"step": "Weather Scout (SG defaults)", "model": "default", "latency_ms": 0, "status": "ok"})
    ctx = ctx_model.model_dump()

    best: dict[str, Any] = {}
    for m in scan.items:  # drop unknown ids, keep the highest-confidence duplicate
        if m.id in by_id and (m.id not in best or m.confidence > best[m.id].confidence):
            best[m.id] = m
    matched = [m for m in best.values() if m.confidence >= MATCH_MIN_CONF]
    maybe = [m for m in best.values() if m.confidence < MATCH_MIN_CONF]
    worn = [by_id[m.id] for m in matched]

    plan = {"request_summary": occasion, "gaps": [], "packing_list": [],
            "days": [{"label": "Right now", "occasion": occasion, "items": [m.id for m in matched], "why": "Scanned from photo"}]}
    checks = run_checks(plan, by_id, ctx)
    if scan.not_in_wardrobe:
        # Clothes we can't see in tags.json may complete the outfit; don't fail what we can't judge.
        checks = [{**c, "status": "skip", "detail": "Wearing clothes not in the wardrobe: " + ", ".join(scan.not_in_wardrobe)}
                  if c["id"] in ("complete_outfit", "shoes") and c["status"] == "fail" else c for c in checks]

    critics = None
    if worn or scan.not_in_wardrobe:
        extra = f" Also wearing (not in wardrobe): {', '.join(scan.not_in_wardrobe)}." if scan.not_in_wardrobe else ""
        try:
            panel, cmeta = run_critics(plan, ctx, f"Judge what I'm wearing right now for {occasion}.{extra}", items)
            critics = panel.model_dump()
            timings.append(cmeta)
        except Exception as exc:  # critics are a bonus; never fail the scan because of them
            timings.append({"step": "Fashion Critics", "model": "-", "latency_ms": 0, "status": f"error: {str(exc)[:80]}"})

    layer = _suggest_layer(worn, items, ctx)
    # Short stylist voice: what you're wearing, then one tip. Item ids live on the cards, not in the sentence.
    def _name(i: dict[str, Any]) -> str:
        return f"{i.get('colour_main', '')} {i.get('subtype', '')}".strip().lower()

    names = [_name(i) for i in worn]
    look = " + ".join(names)
    look = (look[0].upper() + look[1:]) if look else "Couldn't spot your closet pieces"
    aircon = ctx.get("indoor") == "aircon"
    if layer:
        tip = f"{ctx['temp_c_max']}°C out{', icy aircon in' if aircon else ''}: throw on your {_name(layer)}."
    elif names:
        tip = "Good to go."
    else:
        tip = "Try a full-length photo in good light."
    summary = f"{look}. {tip}"

    return {
        "summary": summary,
        "matched": [_card(by_id[m.id], m) for m in matched],
        "maybe": [_card(by_id[m.id], m) for m in maybe],
        "not_in_wardrobe": scan.not_in_wardrobe,
        "suggested_layer": ({"id": layer["id"], "label": f"{layer.get('colour_main', '')} {layer.get('subtype', '')}".strip(),
                             "thumb_url": f"/thumbs/{layer['id']}.jpg"} if layer else None),
        "context": ctx,
        "checks": checks,
        "critics": critics,
        "timings": timings,
        "total_ms": int((time.perf_counter() - t0) * 1000),
    }


@router.post("/api/wearing")
def api_wearing(
    photo: UploadFile = File(...),
    occasion: str = Form(DEFAULT_OCCASION),
    live_weather: bool = Form(False),
) -> dict:
    data = photo.file.read(MAX_UPLOAD_BYTES + 1)  # in memory only
    if not data:
        raise HTTPException(400, "Empty photo")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Photo too large (max 15 MB)")
    try:
        return scan_outfit(data, occasion or DEFAULT_OCCASION, live_weather)
    except Exception as exc:
        raise HTTPException(502, f"Outfit Scanner failed: {str(exc)[:200]}") from exc
