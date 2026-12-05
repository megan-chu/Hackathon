"""Central configuration for Closet Kaki.

All Gemini model names, paths, and Singapore defaults live here ONLY.
"""

from pathlib import Path
import os
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

# --- Gemini Models (google-genai >= 3.2.0, Interactions API) ---
FAST_MODEL = "gemini-4-hydrogen"          # Chat routing, tagging, critics, outfit scanner
SMART_MODEL = "gemini-4-neon"             # Outfit planner, fixer
DEEP_MODEL = "gemini-4-carbon"            # Hard 5+ day / constrained trips & eval reference
WEATHER_MODEL = "gemini-3.5-flash-lite"   # Fast grounded weather search + parse (~1.8s)
FALLBACK_MODEL = "gemini-3.5-flash-lite"  # Fallback on rate-limit / transient error
IMAGE_MODEL = "gemini-3.1-flash-lite-image"  # Ultra-fast Try-On (~5.1s, Nano Banana 2 Lite)
TTS_MODEL = "gemini-3.8-flash-tts"        # Multi-speaker 3-critic audio (Phase 6)
STT_MODEL = "gemini-3.5-transcribe"       # Voice input transcription (Phase 6)

# Thinking levels (low keeps Neon under ~10s for live demos)
FAST_THINKING_LEVEL = "low"
SMART_THINKING_LEVEL = "low"

# --- Paths ---
DATA_DIR = BASE_DIR / "data"
RAW_WARDROBE_DIR = DATA_DIR / "Wardrobe Items"
THUMBS_DIR = DATA_DIR / "thumbs"
TAGS_PATH = DATA_DIR / "tags.json"
CONTACT_SHEET_PATH = DATA_DIR / "contact_sheet.jpg"
DEMO_CACHE_PATH = DATA_DIR / "demo_cache.json"
STATIC_DIR = BASE_DIR / "static"

# --- Limits & Defaults ---
MAX_IMAGE_PX = 1024
MAX_REPAIR_ROUNDS = 2
CRITIC_PASS_SCORE = 6

SINGAPORE_DEFAULT_CONTEXT = {
    "location": "Singapore",
    "dates": "Today",
    "temp_c_min": 27,
    "temp_c_max": 33,
    "rain_chance": "40% chance of afternoon showers",
    "humidity": "high (80%+)",
    "indoor": "aircon",
    "notes": "Hot and humid outdoors (31-34°C), cold air-conditioned offices, malls, and MRT indoors (18-20°C).",
}

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
