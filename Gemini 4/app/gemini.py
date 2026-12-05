"""Thin wrappers around google-genai (>= 3.2.0) Interactions API.

All Gemini calls log step name, model, latency in ms, and status.
"""

from __future__ import annotations

import base64
import io
import json
import time
from pathlib import Path
from typing import Any, Type, TypeVar

from google import genai
from PIL import Image, ImageOps
from pydantic import BaseModel

from app.config import (
    FALLBACK_MODEL,
    FAST_MODEL,
    FAST_THINKING_LEVEL,
    GEMINI_API_KEY,
    IMAGE_MODEL,
    MAX_IMAGE_PX,
    SMART_MODEL,
    SMART_THINKING_LEVEL,
)

T = TypeVar("T", bound=BaseModel)

_client: genai.Client | None = None


def get_client() -> genai.Client:
    global _client
    if _client is None:
        if GEMINI_API_KEY:
            _client = genai.Client(api_key=GEMINI_API_KEY)
        else:
            _client = genai.Client()
    return _client


def prepare_image_b64(source: Path | bytes | Image.Image, max_px: int = MAX_IMAGE_PX) -> tuple[str, str]:
    """Load an image, fix EXIF orientation, resize to <= max_px, return (base64_str, mime_type)."""
    if isinstance(source, Image.Image):
        img = source.copy()
    elif isinstance(source, (bytes, bytearray)):
        img = Image.open(io.BytesIO(source))
    else:
        img = Image.open(source)

    img = ImageOps.exif_transpose(img)
    if img.mode not in ("RGB", "L"):
        img = img.convert("RGB")
    elif img.mode == "L":
        img = img.convert("RGB")

    img.thumbnail((max_px, max_px), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=88, optimize=True)
    return base64.b64encode(buf.getvalue()).decode("ascii"), "image/jpeg"


def _build_input(prompt: str, images: list[Path | bytes | Image.Image] | None = None) -> Any:
    if not images:
        return prompt
    blocks: list[dict[str, Any]] = [{"type": "text", "text": prompt}]
    for img_src in images:
        b64, mime = prepare_image_b64(img_src)
        blocks.append({"type": "image", "data": b64, "mime_type": mime})
    return blocks


def _default_thinking(model: str) -> str | None:
    if model == FAST_MODEL:
        return FAST_THINKING_LEVEL
    if model == SMART_MODEL:
        return SMART_THINKING_LEVEL
    return None


def _strip_json_fences(raw: str) -> str:
    text = (raw or "").strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    return text


def _log_call(step: str, model: str, latency_ms: int, status: str, detail: str = "") -> dict[str, Any]:
    suffix = f" detail={detail}" if detail else ""
    print(f"[GEMINI] step={step} model={model} latency={latency_ms}ms status={status}{suffix}", flush=True)
    return {
        "step": step,
        "model": model,
        "latency_ms": latency_ms,
        "status": status,
    }


def generate_json(
    step_name: str,
    prompt: str,
    schema: Type[T],
    *,
    model: str = FAST_MODEL,
    images: list[Path | bytes | Image.Image] | None = None,
    thinking_level: str | None = None,
    store: bool = False,
) -> tuple[T, dict[str, Any]]:
    """Call Gemini Interactions API with structured JSON schema, 1 JSON retry + fallback model."""
    client = get_client()
    json_schema = schema.model_json_schema()
    input_payload = _build_input(prompt, images)

    models_to_try = [model]
    if model != FALLBACK_MODEL:
        models_to_try.append(FALLBACK_MODEL)

    last_err: Exception | None = None
    for candidate_model in models_to_try:
        t_level = thinking_level if thinking_level is not None else _default_thinking(candidate_model)
        gen_cfg: dict[str, Any] = {}
        if t_level and candidate_model.startswith("gemini-4-"):
            gen_cfg["thinking_level"] = t_level

        for attempt in range(2):
            t0 = time.perf_counter()
            try:
                kwargs: dict[str, Any] = {
                    "model": candidate_model,
                    "input": input_payload,
                    "response_format": json_schema,
                    "store": store,
                }
                if gen_cfg:
                    kwargs["generation_config"] = gen_cfg

                interaction = client.interactions.create(**kwargs)
                latency_ms = int((time.perf_counter() - t0) * 1000)
                raw_text = _strip_json_fences(interaction.output_text or "")
                parsed = schema.model_validate_json(raw_text)
                meta = _log_call(step_name, candidate_model, latency_ms, "ok")
                return parsed, meta
            except (json.JSONDecodeError, ValueError) as parse_err:
                latency_ms = int((time.perf_counter() - t0) * 1000)
                _log_call(step_name, candidate_model, latency_ms, f"bad_json_attempt_{attempt + 1}", str(parse_err)[:120])
                last_err = parse_err
                continue
            except Exception as api_err:
                latency_ms = int((time.perf_counter() - t0) * 1000)
                _log_call(step_name, candidate_model, latency_ms, "error", str(api_err)[:160])
                last_err = api_err
                break  # move to fallback model

    raise RuntimeError(f"Gemini generate_json failed for step '{step_name}': {last_err}") from last_err


def generate_grounded(
    step_name: str,
    prompt: str,
    *,
    model: str = FAST_MODEL,
    store: bool = False,
) -> tuple[str, dict[str, Any]]:
    """Call Gemini Interactions API with Google Search grounding enabled."""
    client = get_client()
    t0 = time.perf_counter()
    try:
        interaction = client.interactions.create(
            model=model,
            input=prompt,
            tools=[{"type": "google_search"}],
            store=store,
        )
        latency_ms = int((time.perf_counter() - t0) * 1000)
        text = (interaction.output_text or "").strip()
        meta = _log_call(step_name, model, latency_ms, "ok")
        return text, meta
    except Exception as api_err:
        latency_ms = int((time.perf_counter() - t0) * 1000)
        _log_call(step_name, model, latency_ms, "error", str(api_err)[:160])
        raise


def generate_image(
    step_name: str,
    prompt: str,
    images: list[Path | bytes | Image.Image],
    *,
    model: str = IMAGE_MODEL,
    store: bool = False,
) -> tuple[bytes, str, dict[str, Any]]:
    """Generate/edit an image using Nano Banana 2 Lite / 2.1 with 768px reference images."""
    client = get_client()
    blocks: list[dict[str, Any]] = [{"type": "text", "text": prompt}]
    for img_src in images:
        b64, mime = prepare_image_b64(img_src, max_px=768)
        blocks.append({"type": "image", "data": b64, "mime_type": mime})
    t0 = time.perf_counter()
    try:
        interaction = client.interactions.create(
            model=model,
            input=blocks,
            response_modalities=["image"],
            api_version="v1beta",
            store=store,
        )
        latency_ms = int((time.perf_counter() - t0) * 1000)
        out_img = interaction.output_image
        if not out_img or not out_img.data:
            raise RuntimeError("No image returned by model")
        raw_bytes = base64.b64decode(out_img.data) if isinstance(out_img.data, str) else out_img.data
        mime_type = out_img.mime_type or "image/png"
        meta = _log_call(step_name, model, latency_ms, "ok")
        return raw_bytes, mime_type, meta
    except Exception as api_err:
        latency_ms = int((time.perf_counter() - t0) * 1000)
        _log_call(step_name, model, latency_ms, "error", str(api_err)[:160])
        raise
