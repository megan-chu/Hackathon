"""FastAPI application for Closet Kaki."""

from __future__ import annotations

import asyncio
import base64
import json
from pathlib import Path
from typing import Any, Callable, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app.audio import router as audio_router      # Phase 6: POST /api/voice/*
from app.chat import handle_chat_turn
from app.config import (
    DEEP_MODEL,
    FALLBACK_MODEL,
    FAST_MODEL,
    IMAGE_MODEL,
    SMART_MODEL,
    STATIC_DIR,
    STT_MODEL,
    TAGS_PATH,
    THUMBS_DIR,
    TTS_MODEL,
)
from app.pipeline import run_plan_pipeline
from app.tryon import run_try_on, save_tryon_fallback
from app.wearing import router as wearing_router  # Phase 5: POST /api/wearing

app = FastAPI(title="Closet Kaki", version="0.6.0")


@app.middleware("http")
async def revalidate_page_files(request, call_next):
    """Cloud Run builds stamp files as 1980, so browsers cache 304 forever. Force fresh fetch."""
    response = await call_next(request)
    if request.url.path == "/" or request.url.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-store, must-revalidate"
    return response

# Ensure directories exist before mounting
STATIC_DIR.mkdir(parents=True, exist_ok=True)
THUMBS_DIR.mkdir(parents=True, exist_ok=True)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
app.mount("/thumbs", StaticFiles(directory=str(THUMBS_DIR)), name="thumbs")
app.include_router(wearing_router)
app.include_router(audio_router)


class PlanRequest(BaseModel):
    text: str
    use_cache: bool = True


class ChatRequest(BaseModel):
    session_id: str = "default"
    message: str = ""
    image_base64: Optional[str] = None


class TryOnCacheRequest(BaseModel):
    image_data_url: str
    item_ids: list[str]
    label: str = ""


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
            "tts": TTS_MODEL,
            "stt": STT_MODEL,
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


@app.get("/api/demo-cache/plans")
def get_demo_cache_plans():
    """Return non-sensitive cached demo chip plans for <50ms client preload."""
    from app.tryon import load_demo_cache
    plans = load_demo_cache().get("plans") or {}
    return {"plans": plans}


def _stream_json_keepalive(
    work_fn: Callable[[], dict[str, Any]],
    error_builder: Callable[[Exception], dict[str, Any]],
) -> StreamingResponse:
    """Run work_fn in a worker thread, yielding a keepalive space every 5s so long requests never drop."""
    async def event_stream():
        loop = asyncio.get_running_loop()
        fut = loop.run_in_executor(None, work_fn)
        while not fut.done():
            try:
                result = await asyncio.wait_for(asyncio.shield(fut), timeout=5.0)
                yield json.dumps(result, ensure_ascii=False)
                return
            except asyncio.TimeoutError:
                yield " "
            except Exception as exc:
                yield json.dumps(error_builder(exc), ensure_ascii=False)
                return
        try:
            result = await fut
            yield json.dumps(result, ensure_ascii=False)
        except Exception as exc:
            yield json.dumps(error_builder(exc), ensure_ascii=False)

    return StreamingResponse(event_stream(), media_type="application/json")


@app.post("/api/plan")
def create_plan(req: PlanRequest):
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Request text cannot be empty")
    wardrobe = load_wardrobe_items()
    if not wardrobe:
        raise HTTPException(status_code=500, detail="Wardrobe tags.json not loaded")
    return _stream_json_keepalive(
        lambda: run_plan_pipeline(req.text.strip(), wardrobe, use_cache=req.use_cache),
        lambda exc: {"error": f"Sorry, that didn't work: {str(exc)[:180]}"},
    )


@app.post("/api/chat")
def chat_endpoint(req: ChatRequest):
    wardrobe = load_wardrobe_items()
    if not wardrobe:
        raise HTTPException(status_code=500, detail="Wardrobe tags.json not loaded")
    image_bytes = None
    if req.image_base64:
        raw = req.image_base64.split(",", 1)[-1]
        try:
            image_bytes = base64.b64decode(raw)
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Invalid base64 image") from exc
    return _stream_json_keepalive(
        lambda: handle_chat_turn(
            session_id=req.session_id or "default",
            message=req.message,
            base_wardrobe=wardrobe,
            image_bytes=image_bytes,
        ),
        lambda exc: {
            "reply": f"Sorry, that didn't work: {str(exc)[:180]}",
            "cards": [],
            "tool_calls": [],
            "timings": [],
        },
    )


DEFAULT_BODY_PATH = Path(__file__).resolve().parent.parent / "data" / "default_body.jpg"


@app.get("/api/tryon/default-photo")
def default_body_photo(demo: str = ""):
    """The 'Before' image for the private demo link. Hidden from the public page."""
    if demo != "kaki" or not DEFAULT_BODY_PATH.exists():
        raise HTTPException(status_code=404, detail="Not found")
    return FileResponse(DEFAULT_BODY_PATH, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=3600"})


@app.post("/api/tryon")
async def tryon_endpoint(
    body_photo: Optional[UploadFile] = File(None),
    item_ids: str = Form(...),
    demo: str = Form("0"),
):
    try:
        parsed_ids = json.loads(item_ids) if item_ids.strip().startswith("[") else [x.strip() for x in item_ids.split(",") if x.strip()]
    except Exception:
        parsed_ids = [x.strip() for x in item_ids.split(",") if x.strip()]
    if not parsed_ids:
        raise HTTPException(status_code=400, detail="No item_ids provided")

    is_demo = demo == "1"
    body_bytes = await body_photo.read() if body_photo is not None else b""
    if not body_bytes and is_demo and DEFAULT_BODY_PATH.exists():
        # Private demo link only: dress Megan's default full-body photo (never served to the public page)
        body_bytes = DEFAULT_BODY_PATH.read_bytes()
    if not body_bytes:
        if is_demo:
            from app.tryon import load_demo_cache
            cached_tryon = load_demo_cache().get("tryon")
            if cached_tryon and cached_tryon.get("image_data_url"):
                return {
                    "image_data_url": cached_tryon["image_data_url"],
                    "cached": True,
                    "item_ids": cached_tryon.get("item_ids", parsed_ids),
                    "timing": {
                        "step": "Try-On (Demo Fallback)",
                        "model": "demo_cache",
                        "latency_ms": 0,
                        "status": "cached",
                    },
                }
        raise HTTPException(status_code=400, detail="Please upload a body photo first.")

    try:
        return run_try_on(body_bytes, parsed_ids, allow_cache_fallback=is_demo)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/tryon/cache")
def cache_tryon_endpoint(req: TryOnCacheRequest):
    if not req.image_data_url.startswith("data:image/"):
        raise HTTPException(status_code=400, detail="Invalid image_data_url")
    return save_tryon_fallback(req.image_data_url, req.item_ids, req.label)
