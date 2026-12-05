"""Stylist Chat (Agent 0) — Gemini 4 Hydrogen function-calling orchestrator.

Maintains lightweight in-memory session history (last 20 messages + last plan).
Every real outfit decision is executed by a tool and returned as structured rich cards.
"""

from __future__ import annotations

import base64
import json
import time
from typing import Any

from app.config import FAST_MODEL, FAST_THINKING_LEVEL
from app.gemini import generate_json, get_client
from app.pipeline import _load_cached_plan, run_plan_pipeline
from app.prompts import CHAT_PROMPT, TAGGING_PROMPT
from app.schemas import WardrobeItemTag

# In-memory session store (no database)
_SESSIONS: dict[str, dict[str, Any]] = {}

CHAT_TOOLS = [
    {
        "type": "function",
        "name": "plan_outfit",
        "description": "Plan an outfit for today or a specific day/occasion in Singapore or elsewhere. Runs Weather Scout, Outfit Planner, Rule Checker, 3 Critics, and Fixer.",
        "parameters": {
            "type": "object",
            "properties": {
                "request": {
                    "type": "string",
                    "description": "Clear outfit request including occasion, location, and constraints.",
                }
            },
            "required": ["request"],
        },
    },
    {
        "type": "function",
        "name": "plan_trip",
        "description": "Plan a multi-day trip with outfits per day, minimal packing list, and winter gap warnings.",
        "parameters": {
            "type": "object",
            "properties": {
                "request": {
                    "type": "string",
                    "description": "Trip details including destination, dates/days, occasions, and luggage constraints.",
                }
            },
            "required": ["request"],
        },
    },
    {
        "type": "function",
        "name": "swap_item",
        "description": "Modify the last planned outfit based on user feedback (e.g., 'too formal', 'swap the shoes', 'no black').",
        "parameters": {
            "type": "object",
            "properties": {
                "feedback": {
                    "type": "string",
                    "description": "The user's requested change or preference.",
                }
            },
            "required": ["feedback"],
        },
    },
    {
        "type": "function",
        "name": "show_wardrobe",
        "description": "Show the user's real wardrobe items, optionally filtered by bucket (Daily, Work, Travel OOTD, or all).",
        "parameters": {
            "type": "object",
            "properties": {
                "bucket": {
                    "type": "string",
                    "enum": ["All", "Daily", "Work", "Travel OOTD"],
                    "description": "Bucket filter.",
                }
            },
        },
    },
    {
        "type": "function",
        "name": "try_on",
        "description": "Trigger virtual try-on for a specific day of the last planned outfit.",
        "parameters": {
            "type": "object",
            "properties": {
                "day_index": {
                    "type": "integer",
                    "description": "1-based day number to try on (default 1).",
                }
            },
        },
    },
    {
        "type": "function",
        "name": "check_my_outfit",
        "description": "Identify and critique what the user is wearing in an uploaded live photo.",
        "parameters": {
            "type": "object",
            "properties": {
                "occasion": {
                    "type": "string",
                    "description": "Optional occasion context.",
                }
            },
        },
    },
    {
        "type": "function",
        "name": "add_item",
        "description": "Tag and add a newly photographed clothing item into the user's session wardrobe.",
        "parameters": {
            "type": "object",
            "properties": {
                "note": {
                    "type": "string",
                    "description": "Optional note from the user about the new item.",
                }
            },
        },
    },
    {
        "type": "function",
        "name": "should_i_buy",
        "description": "Advise whether the user should buy a clothing item shown in an attached photo/screenshot by checking their real wardrobe for duplicates, Singapore climate fit, and outfits it pairs with.",
        "parameters": {
            "type": "object",
            "properties": {
                "question": {
                    "type": "string",
                    "description": "The user's shopping question or context (e.g. 'Should I buy this for work?').",
                }
            },
        },
    },
]


def _build_plan_reply(plan_result: dict[str, Any]) -> str:
    """Build a warm, bestie-style 1-2 sentence reply naming the actual outfit items (0ms)."""
    ctx = plan_result.get("context") or {}
    plan = plan_result.get("plan") or {}
    days = plan.get("days") or []
    loc = ctx.get("location") or "Singapore"
    tmin, tmax = ctx.get("temp_c_min"), ctx.get("temp_c_max")
    indoor = ctx.get("indoor") or "aircon"
    score = (plan_result.get("critics") or {}).get("overall", "-")
    repaired = plan_result.get("repaired_rounds", 0)
    gaps = plan.get("gaps") or []

    first_items = [
        f"{it.get('colour_main', '').strip()} {it.get('subtype', '').strip()}".strip()
        for it in (days[0].get("item_details") or [])
    ] if days else []

    if len(first_items) >= 3:
        outfit_phrase = f"your {', '.join(first_items[:-1])} and {first_items[-1]}"
    elif len(first_items) == 2:
        outfit_phrase = f"your {first_items[0]} with your {first_items[1]}"
    elif first_items:
        outfit_phrase = f"your {first_items[0]}"
    else:
        outfit_phrase = "this combo from your closet"

    if len(days) > 1:
        packed_n = len(plan.get("packing_details") or plan.get("packing_list") or [])
        pack_bit = f" from just {packed_n} pieces" if packed_n else ""
        line1 = f"I planned {len(days)} cute looks for {loc} ({tmin}–{tmax}°C){pack_bit} — starting Day 1 with {outfit_phrase}!"
    else:
        vibe = "today's heat and freezing aircon" if indoor == "aircon" else f"{loc}'s {tmin}–{tmax}°C weather"
        line1 = f"For {vibe}, I'd totally go with {outfit_phrase}!"

    extras = []
    if score != "-":
        extras.append(f"Critics gave it {score}/10")
    if repaired > 0:
        extras.append(f"auto-fixed in {repaired} round{'s' if repaired > 1 else ''}")
    line2 = f" {' · '.join(extras)}." if extras else ""
    if gaps:
        line2 += f" Heads up: {gaps[0]}"
    return (line1 + line2).strip()


def get_session(session_id: str) -> dict[str, Any]:
    if session_id not in _SESSIONS:
        _SESSIONS[session_id] = {
            "history": [],
            "last_plan": None,
            "last_context": None,
            "last_request": None,
            "extra_items": [],
        }
    return _SESSIONS[session_id]


def _extract_function_calls(interaction: Any) -> list[Any]:
    calls = []
    for step in getattr(interaction, "steps", None) or []:
        if getattr(step, "type", None) == "function_call":
            calls.append(step)
    return calls


def _execute_tool(
    name: str,
    args: dict[str, Any],
    session: dict[str, Any],
    base_wardrobe: list[dict],
    image_bytes: bytes | None,
) -> tuple[dict[str, Any], list[dict[str, Any]], list[dict[str, Any]]]:
    """Execute one stylist tool; returns (summary_for_model, rich_cards, timings)."""
    wardrobe = base_wardrobe + session["extra_items"]
    cards: list[dict[str, Any]] = []
    timings: list[dict[str, Any]] = []

    if name in ("plan_outfit", "plan_trip"):
        req = args.get("request") or "What should I wear today in Singapore?"
        result = run_plan_pipeline(req, wardrobe)
        session["last_plan"] = result["plan"]
        session["last_context"] = result["context"]
        session["last_request"] = req
        timings.extend(result["timings"])
        cards.append({"type": "plan", "data": result})
        summary = {
            "ok": True,
            "days": len(result["plan"].get("days", [])),
            "location": result["context"].get("location"),
            "indoor": result["context"].get("indoor"),
            "repaired_rounds": result["repaired_rounds"],
            "overall_score": result["critics"].get("overall"),
            "gaps": result["plan"].get("gaps", []),
        }
        return summary, cards, timings

    if name == "swap_item":
        fb = args.get("feedback") or "Adjust the outfit"
        if not session.get("last_plan"):
            return {"ok": False, "error": "No previous outfit plan in this session yet."}, cards, timings
        req = f"{session.get('last_request') or 'Outfit'} (Adjusted: {fb})"
        result = run_plan_pipeline(
            req,
            wardrobe,
            existing_plan=session["last_plan"],
            existing_context=session.get("last_context"),
            feedback=fb,
        )
        session["last_plan"] = result["plan"]
        session["last_request"] = req
        timings.extend(result["timings"])
        cards.append({"type": "plan", "data": result})
        summary = {
            "ok": True,
            "adjusted_for": fb,
            "repaired_rounds": result["repaired_rounds"],
            "overall_score": result["critics"].get("overall"),
        }
        return summary, cards, timings

    if name == "show_wardrobe":
        bucket = args.get("bucket") or "All"
        filtered = wardrobe if bucket == "All" else [i for i in wardrobe if bucket in i.get("buckets", [])]
        cards.append({
            "type": "wardrobe",
            "data": {"bucket": bucket, "count": len(filtered), "items": filtered[:12]},
        })
        return {"ok": True, "bucket": bucket, "count": len(filtered)}, cards, timings

    if name == "try_on":
        day_idx = max(1, int(args.get("day_index", 1)))
        if not session.get("last_plan"):
            return {"ok": False, "error": "Plan an outfit first before trying it on."}, cards, timings
        cards.append({"type": "tryon_prompt", "data": {"day_index": day_idx}})
        return {"ok": True, "note": f"Prompted user to click Try On on Day {day_idx}."}, cards, timings

    if name == "add_item":
        if not image_bytes:
            return {"ok": False, "error": "Please attach a photo of the new clothing item."}, cards, timings
        tag_obj, meta = generate_json(
            "Tagger (New Item)",
            TAGGING_PROMPT,
            WardrobeItemTag,
            model=FAST_MODEL,
            images=[image_bytes],
            store=False,
        )
        timings.append(meta)
        # Highest existing number + 1 (stays safe even if ids ever have gaps), so we never reuse an id.
        new_id = f"item-{max((int(i['id'].split('-')[1]) for i in wardrobe if i.get('id', '').startswith('item-')), default=0) + 1:02d}"
        data_uri = "data:image/jpeg;base64," + base64.b64encode(image_bytes).decode("ascii")
        record = {"id": new_id, "file": "uploaded.jpg", "thumb_url": data_uri, **tag_obj.model_dump()}
        session["extra_items"].append(record)
        cards.append({"type": "new_item", "data": record})
        return {"ok": True, "id": new_id, "description": record["description"], "buckets": record["buckets"]}, cards, timings

    if name == "should_i_buy":
        if not image_bytes:
            return {"ok": False, "error": "Please paste or attach a screenshot of the item first."}, cards, timings
        from app.gemini import prepare_image_b64
        from app.pipeline import _short_wardrobe_lines
        b64, mime = prepare_image_b64(image_bytes)
        q = args.get("question") or "Should I buy this?"
        prompt = (
            "You are a warm, honest Seoul-trained Singapore bestie stylist. The user is asking whether to buy the "
            f"clothing item in this image: \"{q}\"\n\n"
            f"USER'S REAL WARDROBE:\n{_short_wardrobe_lines(wardrobe)}\n\n"
            "Give a punchy, practical 3-part answer in plain text (max 80 words):\n"
            "1. Verdict: BUY, MAYBE, or SKIP.\n"
            "2. Closet check: Do they already own something very similar (name it), or does it fill a real gap (e.g. lightweight blazer, rain-friendly shoes)?\n"
            "3. Best pairings: Name 2–3 specific items they already own that it would pair with for Singapore weather/aircon."
        )
        t_b = time.perf_counter()
        client = get_client()
        resp = client.interactions.create(
            model=FAST_MODEL,
            input=[{"type": "text", "text": prompt}, {"type": "image", "data": b64, "mime_type": mime}],
            generation_config={"thinking_level": FAST_THINKING_LEVEL},
            store=False,
        )
        lat_b = int((time.perf_counter() - t_b) * 1000)
        advice = (resp.output_text or "").strip()
        print(f"[GEMINI] step=Shopping Advisor model={FAST_MODEL} latency={lat_b}ms status=ok", flush=True)
        timings.append({"step": "Shopping Advisor", "model": FAST_MODEL, "latency_ms": lat_b, "status": "ok"})
        cards.append({"type": "buy_advice", "data": {"advice": advice}})
        return {"ok": True, "advice": advice}, cards, timings

    if name == "check_my_outfit":
        if not image_bytes:
            return {"ok": False, "error": "Please attach or snap a photo of what you're wearing first."}, cards, timings
        from app.wearing import DEFAULT_OCCASION, scan_outfit
        occ = args.get("occasion") or DEFAULT_OCCASION
        result = scan_outfit(image_bytes, occasion=occ, live_weather=False)
        timings.extend(result.get("timings") or [])
        cards.append({"type": "wearing", "data": result})
        return {"ok": True, "summary": result.get("summary")}, cards, timings

    return {"ok": False, "error": f"Unknown tool: {name}"}, cards, timings


def handle_chat_turn(
    session_id: str,
    message: str,
    base_wardrobe: list[dict],
    *,
    image_bytes: bytes | None = None,
) -> dict[str, Any]:
    """Run one turn of Stylist Chat (gemini-4-hydrogen with function calling)."""
    session = get_session(session_id)
    timings: list[dict[str, Any]] = []
    cards: list[dict[str, Any]] = []
    tool_calls_log: list[dict[str, Any]] = []

    # If a photo arrives with no text, ask the 1-line disambiguation question
    clean_msg = (message or "").strip()
    if image_bytes and not clean_msg:
        return {
            "reply": "Is this what you're wearing right now, or a new item to add to your closet?",
            "cards": [{"type": "photo_intent"}],
            "tool_calls": [],
            "timings": [],
        }

    # Instant stage-demo cache hit for pre-warmed example chips
    if not image_bytes and clean_msg:
        cached = _load_cached_plan(clean_msg)
        if cached:
            session["last_plan"] = cached["plan"]
            session["last_context"] = cached["context"]
            session["last_request"] = clean_msg
            reply_text = (
                f"Here's your verified outfit plan for {cached['context'].get('location', 'Singapore')} "
                f"(overall {cached['critics'].get('overall', '-')}/10 — served from demo cache for instant playback)."
            )
            session["history"].append({"role": "user", "content": clean_msg})
            session["history"].append({"role": "stylist", "content": reply_text})
            session["history"] = session["history"][-20:]
            return {
                "reply": reply_text,
                "cards": [{"type": "plan", "data": cached}],
                "tool_calls": [{"name": "demo_cache", "arguments": {"request": clean_msg}}],
                "timings": cached.get("timings", []),
            }

    # Build lightweight conversation context string
    recent = session["history"][-8:]
    history_text = "\n".join(f"{m['role']}: {m['content']}" for m in recent)
    has_plan_note = "Yes" if session.get("last_plan") else "No"
    user_prompt = (
        f"Conversation so far:\n{history_text or '(new conversation)'}\n\n"
        f"Has previous outfit plan in session: {has_plan_note}\n"
        f"User attached a photo: {'Yes' if image_bytes else 'No'}\n"
        f"User message: {clean_msg}"
    )

    client = get_client()
    t0 = time.perf_counter()
    interaction = client.interactions.create(
        model=FAST_MODEL,
        system_instruction=CHAT_PROMPT,
        input=user_prompt,
        tools=CHAT_TOOLS,
        generation_config={"thinking_level": FAST_THINKING_LEVEL},
        store=True,
    )
    lat_ms = int((time.perf_counter() - t0) * 1000)
    print(f"[GEMINI] step=Stylist Chat model={FAST_MODEL} latency={lat_ms}ms status=ok", flush=True)
    timings.append({"step": "Stylist Chat", "model": FAST_MODEL, "latency_ms": lat_ms, "status": "ok"})

    fn_calls = _extract_function_calls(interaction)
    reply_text = (interaction.output_text or "").strip()

    if fn_calls:
        fn_results = []
        for fc in fn_calls:
            fn_name = fc.name
            fn_args = fc.arguments if isinstance(fc.arguments, dict) else json.loads(fc.arguments or "{}")
            tool_calls_log.append({"name": fn_name, "arguments": fn_args})
            summary, tool_cards, tool_timings = _execute_tool(fn_name, fn_args, session, base_wardrobe, image_bytes)
            cards.extend(tool_cards)
            timings.extend(tool_timings)
            fn_results.append({
                "type": "function_result",
                "call_id": fc.id,
                "name": fn_name,
                "result": json.dumps(summary, ensure_ascii=False),
            })

        # Skip extra Gemini reply call when a plan, wearing, or buy_advice card was returned
        plan_cards = [c for c in cards if c.get("type") == "plan"]
        wearing_cards = [c for c in cards if c.get("type") == "wearing"]
        buy_cards = [c for c in cards if c.get("type") == "buy_advice"]
        if plan_cards:
            reply_text = _build_plan_reply(plan_cards[-1]["data"])
        elif wearing_cards:
            reply_text = wearing_cards[-1]["data"].get("summary") or "Here's what the critics think of your outfit!"
        elif buy_cards:
            reply_text = buy_cards[-1]["data"]["advice"]
        else:
            # Keep Gemini reply for non-plan tools
            t1 = time.perf_counter()
            try:
                followup = client.interactions.create(
                    model=FAST_MODEL,
                    system_instruction=CHAT_PROMPT,
                    previous_interaction_id=interaction.id,
                    input=fn_results,
                    tools=CHAT_TOOLS,
                    generation_config={"thinking_level": FAST_THINKING_LEVEL},
                    store=False,
                )
                lat2 = int((time.perf_counter() - t1) * 1000)
                print(f"[GEMINI] step=Stylist Chat (Reply) model={FAST_MODEL} latency={lat2}ms status=ok", flush=True)
                timings.append({"step": "Stylist Chat (Reply)", "model": FAST_MODEL, "latency_ms": lat2, "status": "ok"})
                reply_text = (followup.output_text or "").strip() or "Done!"
            except Exception as exc:
                print(f"[GEMINI] step=Stylist Chat (Reply) fallback: {exc}", flush=True)
                reply_text = "All set — check the card below!"

    if not reply_text:
        reply_text = "Ask me what to wear today or where you're travelling next!"

    # Save to in-memory session history (keep last 20 messages)
    session["history"].append({"role": "user", "content": clean_msg})
    session["history"].append({"role": "stylist", "content": reply_text})
    session["history"] = session["history"][-20:]

    return {
        "reply": reply_text,
        "cards": cards,
        "tool_calls": tool_calls_log,
        "timings": timings,
    }
