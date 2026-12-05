"""FastAPI application for Closet Kaki."""

import json
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import (
    FAST_MODEL,
    SMART_MODEL,
    DEEP_MODEL,
    FALLBACK_MODEL,
    IMAGE_MODEL,
    STATIC_DIR,
    TAGS_PATH,
    THUMBS_DIR,
)

app = FastAPI(title="Closet Kaki", version="0.1.0")

# Ensure directories exist before mounting
STATIC_DIR.mkdir(parents=True, exist_ok=True)
THUMBS_DIR.mkdir(parents=True, exist_ok=True)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
app.mount("/thumbs", StaticFiles(directory=str(THUMBS_DIR)), name="thumbs")


def load_wardrobe_items() -> list[dict]:
    if not TAGS_PATH.exists():
        return []
    with TAGS_PATH.open("r", encoding="utf-8") as f:
        data = json.load(f)
    items = data if isinstance(data, list) else data.get("items", [])
    enriched = []
    for item in items:
        item_copy = dict(item)
        item_id = item_copy.get("id", "")
        item_copy["thumb_url"] = f"/thumbs/{item_id}.jpg"
        enriched.append(item_copy)
    return enriched


@app.get("/")
def index():
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/health")
def health():
    items = load_wardrobe_items()
    return {
        "status": "ok",
        "items_count": len(items),
        "models": {
            "fast": FAST_MODEL,
            "smart": SMART_MODEL,
            "deep": DEEP_MODEL,
            "fallback": FALLBACK_MODEL,
            "image": IMAGE_MODEL,
        },
    }


@app.get("/api/wardrobe")
def get_wardrobe():
    items = load_wardrobe_items()
    buckets = {"Travel OOTD": 0, "Daily": 0, "Work": 0}
    for item in items:
        for b in item.get("buckets", []):
            if b in buckets:
                buckets[b] += 1
    return {
        "count": len(items),
        "buckets": buckets,
        "items": items,
    }
