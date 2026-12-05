"""Weather Scout v2: real forecasts from the Google Weather API (weather.googleapis.com), not an LLM summary.

1. Flash-Lite turns the request into {place, lat, lng, start_date, days, indoor} (~0.7 s).
2. Google Weather API daily forecast for those days (~1 s, up to 10 days ahead).
3. Trips further than 10 days out return None, so the caller falls back to the Search-grounded Weather Scout.

Auth: on Cloud Run the service account (metadata server); locally `gcloud auth print-access-token`. No API key.

Use from pipeline.run_context_agent:
    from app.weather import forecast_context
    ctx, timings = forecast_context(request)
    if ctx is None: ...existing Search-grounded path...
"""

from __future__ import annotations

import datetime as dt
import json
import os
import shutil
import subprocess
import time
import urllib.parse
import urllib.request
from typing import Literal

from pydantic import BaseModel, Field

from app import config
from app.gemini import generate_json
from app.schemas import WeatherContext

PARSE_MODEL = getattr(config, "WEATHER_MODEL", config.FALLBACK_MODEL)  # Flash-Lite: fast and good at places
PROJECT = os.getenv("GOOGLE_CLOUD_PROJECT", "gdp-event-ucmylv")
API = "https://weather.googleapis.com/v1/forecast/days:lookup"
MAX_DAYS = 10
CACHE_TTL_S = 30 * 60

_cache: dict[str, tuple[float, WeatherContext]] = {}
_token: dict[str, float | str] = {"value": "", "expires": 0.0}


class TripPlace(BaseModel):
    place: str = Field(description="City or region, e.g. 'Bali, Indonesia'. 'Singapore' if none is mentioned.")
    latitude: float
    longitude: float
    start_date: str = Field(description="YYYY-MM-DD. Today if no date is mentioned.")
    days: int = Field(ge=1, le=30, description="Number of days. 1 for a single occasion. '3D2N' means 3.")
    indoor: Literal["aircon", "heated", "none"] = Field(
        description="Usual indoor setting there at that time: 'aircon' for hot or humid places, 'heated' for cold ones.")


PARSE_PROMPT = """Today is {today}. Read this outfit request and say where and when it happens.
Request: "{request}"
Give the place's real latitude and longitude (city centre). If no place is mentioned, use Singapore (1.29, 103.85).
"tomorrow" means {tomorrow}. "3D2N" means 3 days. A month without a day means the 1st of that month."""


def _access_token() -> str:
    if _token["value"] and time.time() < float(_token["expires"]) - 60:
        return str(_token["value"])
    try:  # Cloud Run / any environment with Application Default Credentials
        import google.auth
        import google.auth.transport.requests

        creds, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
        creds.refresh(google.auth.transport.requests.Request())
        _token.update(value=creds.token, expires=time.time() + 3000)
    except Exception:  # local dev: the developer's gcloud login
        gcloud = shutil.which("gcloud") or shutil.which("gcloud.cmd")
        if not gcloud:
            raise RuntimeError("No Google credentials: run `gcloud auth login` or deploy to Cloud Run")
        out = subprocess.run([gcloud, "auth", "print-access-token"], capture_output=True, text=True, timeout=30)
        _token.update(value=out.stdout.strip(), expires=time.time() + 3000)
    return str(_token["value"])


def _fetch_days(lat: float, lng: float, days: int) -> list[dict]:
    query = urllib.parse.urlencode({"location.latitude": lat, "location.longitude": lng, "days": days})
    req = urllib.request.Request(f"{API}?{query}", headers={
        "Authorization": f"Bearer {_access_token()}",
        "X-Goog-User-Project": PROJECT,
    })
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.load(resp).get("forecastDays", [])


def forecast_context(request: str) -> tuple[WeatherContext | None, list[dict]]:
    """Return (WeatherContext, timings), or (None, timings) when the dates are beyond the 10-day forecast."""
    timings: list[dict] = []
    today = dt.date.today()
    key = " ".join((request or "").lower().split())
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < CACHE_TTL_S:
        timings.append({"step": "Weather Scout (cached)", "model": "Google Weather API", "latency_ms": 0, "status": "ok"})
        return hit[1], timings

    trip, meta = generate_json(
        "Weather Scout (Place)",
        PARSE_PROMPT.format(today=today.isoformat(), tomorrow=(today + dt.timedelta(days=1)).isoformat(), request=request),
        TripPlace,
        model=PARSE_MODEL,
    )
    timings.append(meta)

    try:
        start = dt.date.fromisoformat(trip.start_date)
    except ValueError:
        start = today
    offset = max(0, (start - today).days)
    if offset + trip.days > MAX_DAYS:
        print(f"[WEATHER] {trip.place} {start} +{trip.days}d is beyond the {MAX_DAYS}-day forecast; using Search.", flush=True)
        return None, timings

    t0 = time.perf_counter()
    try:
        days = _fetch_days(trip.latitude, trip.longitude, offset + trip.days)[offset:offset + trip.days]
        if not days:
            raise RuntimeError("empty forecast")
    except Exception as exc:
        ms = int((time.perf_counter() - t0) * 1000)
        print(f"[GEMINI] step=Weather Scout (Forecast) model=Google Weather API latency={ms}ms status=error detail={str(exc)[:120]}", flush=True)
        timings.append({"step": "Weather Scout (Forecast)", "model": "Google Weather API", "latency_ms": ms, "status": "error"})
        return None, timings
    ms = int((time.perf_counter() - t0) * 1000)
    print(f"[GEMINI] step=Weather Scout (Forecast) model=Google Weather API latency={ms}ms status=ok", flush=True)
    timings.append({"step": "Weather Scout (Forecast)", "model": "Google Weather API", "latency_ms": ms, "status": "ok"})

    lows = [d["minTemperature"]["degrees"] for d in days]
    highs = [d["maxTemperature"]["degrees"] for d in days]
    rain = [d.get("daytimeForecast", {}).get("precipitation", {}).get("probability", {}).get("percent", 0) for d in days]
    humid = [d.get("daytimeForecast", {}).get("relativeHumidity") for d in days]
    humid = [h for h in humid if h is not None]
    conditions = []
    for d in days:
        text = d.get("daytimeForecast", {}).get("weatherCondition", {}).get("description", {}).get("text")
        if text and text not in conditions:
            conditions.append(text)

    first, last = start, start + dt.timedelta(days=trip.days - 1)
    dates = first.strftime("%d %b") if trip.days == 1 else f"{first.strftime('%d %b')}–{last.strftime('%d %b')}"
    avg_humid = round(sum(humid) / len(humid)) if humid else None
    ctx = WeatherContext(
        location=trip.place,
        dates=dates,
        temp_c_min=round(min(lows)),
        temp_c_max=round(max(highs)),
        rain_chance=f"up to {max(rain)}%",
        humidity=(f"{avg_humid}%" + (" (very humid)" if avg_humid >= 70 else "")) if avg_humid is not None else "unknown",
        indoor=trip.indoor,
        notes=(f"{', '.join(conditions)}. " if conditions else "") + "Live forecast from the Google Weather API.",
    )
    _cache[key] = (time.time(), ctx)
    return ctx, timings
