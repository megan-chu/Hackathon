"""Try-On helper (Agent 9) using Gemini Nano Banana 2.1.

Body photos and generated results are kept strictly in memory and NEVER written to disk,
unless the user explicitly clicks 'Save as demo fallback' (stored in git-ignored data/demo_cache.json).
"""

from __future__ import annotations

import base64
import json
from pathlib import Path
from typing import Any

from app.config import DEMO_CACHE_PATH, IMAGE_MODEL, THUMBS_DIR
from app.gemini import generate_image
from app.prompts import TRYON_PROMPT


def load_demo_cache() -> dict[str, Any]:
    if not DEMO_CACHE_PATH.exists():
        return {}
    try:
        return json.loads(DEMO_CACHE_PATH.read_text(encoding="utf-8"))
    except Exception:
        return {}


def save_tryon_fallback(image_data_url: str, item_ids: list[str], label: str = "") -> dict[str, Any]:
    cache = load_demo_cache()
    cache["tryon"] = {
        "image_data_url": image_data_url,
        "item_ids": item_ids,
        "label": label,
    }
    DEMO_CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    DEMO_CACHE_PATH.write_text(json.dumps(cache, indent=2), encoding="utf-8")
    return {"saved": True, "item_ids": item_ids}


def run_try_on(body_photo_bytes: bytes, item_ids: list[str], *, allow_cache_fallback: bool = False) -> dict[str, Any]:
    """Generate a virtual try-on image in memory; only fall back to demo_cache.json if explicitly allowed."""
    item_paths: list[Path] = []
    for iid in item_ids:
        p = THUMBS_DIR / f"{iid}.jpg"
        if p.exists():
            item_paths.append(p)

    if not item_paths:
        raise ValueError(f"No valid wardrobe item thumbnails found for IDs: {item_ids}")

    try:
        img_bytes, mime_type, meta = generate_image(
            step_name="Try-On",
            prompt=TRYON_PROMPT,
            images=[body_photo_bytes, *item_paths],
            model=IMAGE_MODEL,
            store=False,
        )
        b64 = base64.b64encode(img_bytes).decode("ascii")
        return {
            "image_data_url": f"data:{mime_type};base64,{b64}",
            "cached": False,
            "item_ids": item_ids,
            "timing": meta,
        }
    except Exception as exc:
        if allow_cache_fallback:
            cache = load_demo_cache()
            cached_tryon = cache.get("tryon")
            if cached_tryon and cached_tryon.get("image_data_url"):
                print(f"[TRYON] Live generation failed ({exc}); serving cached demo fallback.", flush=True)
                return {
                    "image_data_url": cached_tryon["image_data_url"],
                    "cached": True,
                    "item_ids": cached_tryon.get("item_ids", item_ids),
                    "timing": {
                        "step": "Try-On (Cached Fallback)",
                        "model": "demo_cache",
                        "latency_ms": 0,
                        "status": "cached",
                    },
                    "error_detail": str(exc),
                }
        raise
