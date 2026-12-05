"""Phase 6: Gemini Audio — Voice Input (gemini-3.5-transcribe) & 3-Voice Critics (gemini-3.8-flash-tts).

- POST /api/voice/transcribe: audio clip -> clean transcript via gemini-3.5-transcribe
- POST /api/voice/critics: 3 critic verdicts -> multi-speaker WAV dialogue via gemini-3.8-flash-tts
"""

from __future__ import annotations

import base64
import time
from typing import Any

from fastapi import APIRouter, File, HTTPException, UploadFile
from pydantic import BaseModel

from app.config import FAST_MODEL, FAST_THINKING_LEVEL, STT_MODEL, TTS_MODEL
from app.gemini import get_client

router = APIRouter()

MAX_AUDIO_BYTES = 15 * 1024 * 1024

CRITIC_VOICES = [
    {"speaker": "Style Critic", "voice": "Kore", "style": "chic, witty fashion editor, warm and encouraging"},
    {"speaker": "Climate Critic", "voice": "Puck", "style": "practical, lively Singaporean friend giving weather advice"},
    {"speaker": "Dress Code Critic", "voice": "Charon", "style": "composed, crisp corporate etiquette advisor"},
]


class CriticLine(BaseModel):
    name: str
    score: int
    verdict: str
    suggestion: str = "none"


class CriticsAudioRequest(BaseModel):
    critics: list[CriticLine]


def transcribe_audio(audio_bytes: bytes, mime_type: str = "audio/webm") -> dict[str, Any]:
    """Transcribe a spoken stylist request: Gemini 3.5 Transcribe first, Gemini 4 Hydrogen as fallback."""
    client = get_client()
    b64 = base64.b64encode(audio_bytes).decode("ascii")
    clean_mime = (mime_type or "audio/webm").split(";")[0].strip().lower()
    if clean_mime not in ("audio/webm", "audio/mp4", "audio/mpeg", "audio/wav", "audio/ogg", "audio/flac", "audio/aac"):
        clean_mime = "audio/webm"

    # Vocabulary hints: Singapore places, Singlish and fashion words that generic speech-to-text gets wrong.
    prompt = (
        "Transcribe this short voice message to a personal outfit stylist in Singapore, word for word, in English. "
        "The speaker may have a Singaporean or other Asian accent and may use Singlish (lah, leh, can or not). "
        "Likely words: OOTD, outfit, aircon, cardigan, blazer, slingbacks, loafers, maxi dress, linen, polo, "
        "hawker, CBD, MRT, Jewel, Orchard, Marina Bay, Sentosa, Bali, Tokyo, Seoul, Bangkok, 3D2N, 4D3N, "
        "date night, wedding, brunch, client meeting, cabin bag, try on. "
        "Write numbers as digits (3D2N, 18 degrees). Return only the words spoken: no quotes, no commentary. "
        "If the audio is silent or unintelligible, return an empty string."
    )
    blocks = [{"type": "text", "text": prompt}, {"type": "audio", "data": b64, "mime_type": clean_mime}]

    # 1) Gemini 3.5 Transcribe (dedicated speech model, v1beta only, ~1.6s)  2) Gemini 4 Hydrogen as a fallback
    attempts = [
        (STT_MODEL, dict(api_version="v1beta")),
        (FAST_MODEL, dict(generation_config={"thinking_level": FAST_THINKING_LEVEL})),
    ]
    last_err: Exception | None = None
    for model, extra in attempts:
        t0 = time.perf_counter()
        try:
            interaction = client.interactions.create(model=model, input=blocks, store=False, **extra)
        except Exception as exc:
            last_err = exc
            lat_ms = int((time.perf_counter() - t0) * 1000)
            print(f"[GEMINI] step=Voice Input model={model} latency={lat_ms}ms status=error detail={str(exc)[:120]}", flush=True)
            continue
        lat_ms = int((time.perf_counter() - t0) * 1000)
        transcript = (interaction.output_text or "").strip().strip('"').strip("'")
        print(f"[GEMINI] step=Voice Input model={model} latency={lat_ms}ms status=ok", flush=True)
        return {
            "transcript": transcript,
            "timing": {"step": "Voice Input", "model": model, "latency_ms": lat_ms, "status": "ok"},
        }
    raise RuntimeError(f"Transcription failed: {last_err}")


def synthesize_critics_dialogue(critics: list[CriticLine]) -> dict[str, Any]:
    """Generate a 3-speaker WAV audio dialogue of the critics using gemini-3.8-flash-tts."""
    client = get_client()
    voice_by_name = {v["speaker"]: v for v in CRITIC_VOICES}

    input_blocks: list[dict[str, Any]] = []
    speakers_cfg: list[dict[str, str]] = []
    seen_speakers: set[str] = set()

    for idx, c in enumerate(critics):
        meta = voice_by_name.get(c.name) or CRITIC_VOICES[idx % len(CRITIC_VOICES)]
        speaker_name = meta["speaker"]
        if speaker_name not in seen_speakers:
            speakers_cfg.append({"speaker": speaker_name, "voice": meta["voice"]})
            seen_speakers.add(speaker_name)

        swap_part = ""
        if c.suggestion and c.suggestion.strip().lower() not in ("none", "n/a", ""):
            swap_part = f" Try this: {c.suggestion.strip()}."
        spoken = f"{c.name}, {c.score} out of 10. {c.verdict.strip()}{swap_part}"

        input_blocks.append({
            "type": "text",
            "text": spoken,
            "annotations": [
                {
                    "type": "speech_metadata",
                    "speaker": speaker_name,
                    "style": meta["style"],
                }
            ],
        })

    t0 = time.perf_counter()
    interaction = client.interactions.create(
        model=TTS_MODEL,
        input=input_blocks,
        response_modalities=["audio"],
        generation_config={"speech_config": {"speakers": speakers_cfg}},
        api_version="v1beta",
        store=False,
    )
    lat_ms = int((time.perf_counter() - t0) * 1000)
    out_audio = interaction.output_audio
    if not out_audio or not out_audio.data:
        raise RuntimeError("No audio returned by gemini-3.8-flash-tts")

    b64_data = out_audio.data if isinstance(out_audio.data, str) else base64.b64encode(out_audio.data).decode("ascii")
    mime_type = out_audio.mime_type or "audio/wav"
    print(f"[GEMINI] step=Voice Output (3 Critics) model={TTS_MODEL} latency={lat_ms}ms status=ok", flush=True)
    return {
        "audio_data_url": f"data:{mime_type};base64,{b64_data}",
        "timing": {"step": "Voice Output (3 Critics)", "model": TTS_MODEL, "latency_ms": lat_ms, "status": "ok"},
    }


@router.post("/api/voice/transcribe")
async def api_transcribe(audio: UploadFile = File(...)):
    raw = await audio.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Empty audio clip")
    if len(raw) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio clip too large")
    try:
        return transcribe_audio(raw, audio.content_type or "audio/webm")
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Transcription failed: {exc}") from exc


@router.post("/api/voice/critics")
def api_critics_voice(req: CriticsAudioRequest):
    if not req.critics:
        raise HTTPException(status_code=400, detail="No critics provided")
    try:
        return synthesize_critics_dialogue(req.critics)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"TTS failed: {exc}") from exc
