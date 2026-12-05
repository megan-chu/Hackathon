# Closet Kaki — 3-Minute Demo & Stage Pitch Script

**Format:** 3 minutes max, no Q&A.  
**Stage URL:** `https://wardrobe-planner-h6e6bvpd7q-as.a.run.app/?demo=kaki`  
*(Public judge URL without `?demo=kaki` enforces body photo upload for privacy.)*

---

### 0:00–0:15 — The Hook (Who it's for & why it matters)
> "Every Singaporean knows the daily dilemma: 33°C and humid outside, 18°C freezing aircon in the office and MRT — while staring at 33 pieces in your closet and wearing the same 4 things.  
> **Closet Kaki** is a Seoul-trained AI stylist built for Singapore: it dresses you **only from clothes you already own**, checks its own work with hard rules and 3 fashion critics, and lets you try it on."

### 0:15–0:45 — Daily Habit: Today's Outfit + How Gemini 4 Helped
- **Action:** Tap **Today's Outfit** (or click the **Client meeting + hawker** chip for instant playback).
- **Point at:**
  1. The real wardrobe thumbnails (all 33 items auto-tagged once by **`gemini-4-hydrogen`**).
  2. The Korean cool-girl styling move in `"why"` + the honest blazer gap warning.
  3. Expand **"How Gemini helped"** briefly: *"Every Gemini model matched to its job — Hydrogen for chat/tagging/critics/scanning, Neon for planning & repair, Carbon for 5+ day trips, Flash-Lite for 1.7s Google Search weather, Nano Banana 2.1 for Try-On, and Gemini 3.8 TTS for voice."*

### 0:45–1:30 — Technical Merit: Tokyo Trip → Critique → Repair Loop + Eval Evidence
- **Action:** Click the **4 days Tokyo (April)** chip (instant `<50ms` playback).
- **Point at:**
  1. Minimal cabin-bag packing list reusing versatile owned pieces (no consecutive top/bottom repeats).
  2. **Rule Checker (pure Python)** + **3 Fashion Critics** (Style, Climate, Dress Code) + the **Repaired** badge and big score improvement.
  3. **Say:** *"Generic chatbots hallucinate clothes you don't own. Closet Kaki runs deterministic Python rules plus 3 AI critics and auto-repairs failures. We benchmarked 8 scenarios including a 3°C Hokkaido trip — hard checks jump to 100% after repair, and it honestly flags missing winter wear instead of faking warmth."*

### 1:30–2:05 — Virtual Try-On (Nano Banana 2.1)
- **Action:** Click **Try on** on a day card (instant cached demo fallback in `?demo=kaki`, or live with an uploaded body photo — never stored on disk).
- **Say:** *"No shopping, no fantasy catalog — that's me wearing the exact pieces from my own closet."*

### 2:05–2:45 — Live Stage Wow Moment: "📷 What am I wearing?" + 🔊 3-Voice Critics
- **Action:**
  1. Tap **📷 What am I wearing?** → live webcam modal opens → **📸 Snap & Judge My Outfit**.
  2. **`gemini-4-hydrogen`** matches what you're wearing against your 6×6 contact sheet, runs today's Singapore aircon check, and returns 3 live critic verdicts + an aircon layer suggestion.
  3. Click **🔊 Hear the critics** → **`gemini-3.8-flash-tts`** reads all 3 verdicts aloud in 3 distinct voices!

### 2:45–3:00 — Close
> "Every morning in 30 seconds, before every trip, and right before you walk out the door — Closet Kaki helps you wear more of what you already own. Built from scratch today with **Gemini 4, Nano Banana 2.1, Gemini 3.8 TTS, Google Search grounding, and Cloud Run**."
