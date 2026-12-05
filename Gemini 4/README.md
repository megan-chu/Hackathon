<h1 align="center">Closet Kaki</h1>

<p align="center">
  <b>Your Seoul-trained stylist for Singapore weather.</b><br/>
  It dresses you for 33°C outside and 18°C aircon inside, plans trips from clothes you already own,<br/>
  checks its own work, talks back, and shows you wearing the result.
</p>

<p align="center">
  <a href="https://wardrobe-planner-h6e6bvpd7q-as.a.run.app"><b>Open the live app</b></a> ·
  <a href="#examples">Examples</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#run-it-yourself">Run it yourself</a>
</p>

<p align="center"><img src="docs/screenshots/home.jpg" alt="Closet Kaki home screen: stylist chat with example requests above the wardrobe grid" width="900"/></p>

Built in one day at **JustBuildLah** (5 Dec 2026) with the **Gemini 4** family, Gemini audio models and
**Nano Banana 2.1**, deployed on **Cloud Run**.

---

## Contents

- [What it does](#what-it-does)
- [Examples](#examples)
- [How it works](#how-it-works)
- [Styled like Seoul](#styled-like-seoul)
- [Gemini models](#gemini-models-each-matched-to-its-job)
- [Fast and reliable on stage](#fast-and-reliable-on-stage)
- [Evaluation results](#evaluation-results-8-scenarios)
- [Privacy](#privacy)
- [Run it yourself](#run-it-yourself)
- [Deploy](#deploy-to-cloud-run)
- [API](#api)
- [Project layout](#project-layout)

---

## What it does

| | |
|---|---|
| 👗 **Plans from your real wardrobe** | Every item it picks is one you own, from 33 tagged pieces. Nothing invented. |
| 🇰🇷 **Korean-minimal taste** | Tonal palettes, one pattern at most, a defined waist, an open shirt as the aircon layer, plus a styling move for every outfit. |
| ✅ **Checks its own work** | A plain-Python Rule Checker and three Gemini critics review every plan. Simple misses are fixed instantly in Python, real problems by a Gemini Fixer, and the card shows what changed. |
| 📷 **"What am I wearing?"** | Take a photo. It finds your wardrobe items in it, lists what isn't yours, and tells you what to add for the aircon. |
| 🪞 **Try-On, before and after** | Upload a full-body photo once and see yourself in any planned outfit, side by side with the original. |
| 🎤 **Talk to it, hear the critics** | Speak your request instead of typing, and play the three critics' verdicts in three different voices. |
| 🧳 **Honest about gaps** | No winter coat in the wardrobe? For a cold trip it says so instead of pretending a cardigan will do. |

---

## Examples

All three are real output from the app.

### 1. "Client meeting in the CBD, then hawker dinner"

<p align="center"><img src="docs/screenshots/plan-workday.jpg" alt="Outfit card: shirt, navy trousers and beige slingbacks, repaired in 2 rounds, critics scoring 8, 7 and 9" width="820"/></p>

- **Self-repair:** the Rule Checker caught that the first plan had **no aircon layer**, the plan was repaired, and the
  check now shows 🔧 *fixed*.
- **Critics:** Style 8 · Climate 7 · Dress Code 9, each with a swap idea taken from the wardrobe.

### 2. "4 days in Tokyo in April, 1 work meeting, cabin bag only"

<p align="center"><img src="docs/screenshots/plan-tokyo.jpg" alt="Four-day Tokyo plan with wardrobe gap warnings, day cards, an 8-item packing list and critics" width="820"/></p>

- **Real weather:** Google Search grounding found 10–19°C with a ~32% daily chance of rain.
- **Cabin-bag packing:** 4 outfits from **8 owned items**, with no top or bottom worn two days running.
- **Honest gaps:** it flags that you own no coat for 8–10°C mornings and no rain-friendly shoes.

### 3. "What am I wearing?"

<p align="center"><img src="docs/screenshots/wearing.jpg" alt="Scan result: beige shorts matched at 95%, aircon layer suggestion, three critic scores" width="820"/></p>

- **Scanner:** found the **beige shorts** (95% match) and listed the top and sneakers as *not in your closet*,
  instead of forcing a wrong match.
- **Advice:** Climate Critic 5/10, *"you'll freeze in 18°C office aircon without a layer"*, so it suggests the
  charcoal button-up from your wardrobe.

### Works on your phone

<p align="center"><img src="docs/screenshots/phone.jpg" alt="Closet Kaki on a phone: Today's Outfit and What am I wearing buttons, example chips, chat box" width="300"/></p>

---

## How it works

```mermaid
flowchart LR
    U([You: type, speak,<br/>photo or example]) --> C[Stylist Chat<br/><i>Hydrogen</i>]
    C --> W[Weather Scout<br/><i>Flash-Lite + Search</i>]
    W --> P[Outfit Planner<br/><i>Neon</i>]
    P --> R[Rule Checker<br/><i>plain Python</i>]
    R -- simple miss --> A[Auto-fix<br/><i>plain Python</i>] --> R
    R -- real problem --> F[Fixer<br/><i>Neon</i>] --> R
    R -- all pass --> K[3 Critics<br/><i>Hydrogen</i>]
    K -- "a score < 6" --> F
    K -- good --> O([Outfit card])
    O --> T[Try-On<br/><i>Nano Banana 2.1</i>]
    O --> V[Critics' voices<br/><i>Gemini TTS</i>]
    U -- photo --> S[Outfit Scanner<br/><i>Hydrogen vision</i>] --> R
```

1. **Stylist Chat** reads your message (typed, or spoken and transcribed) and picks a tool: plan an outfit, plan a
   trip, check my outfit, try on, swap an item, add an item, show the wardrobe.
2. **Weather Scout** finds the forecast for trips with Google Search, and uses fast Singapore defaults for "today".
3. **Outfit Planner** builds outfits and a packing list from owned items only, in the house style.
4. **Rule Checker** verifies the plan. A missing aircon layer, shoes or warm layer is added instantly in Python;
   anything harder goes to the **Fixer**.
5. **Three critics** (Style, Climate, Dress Code) score the result. If one scores below 6, the Fixer repairs the plan
   once more, and the card shows the score going up.

### The Rule Checker is not AI

[`app/checks.py`](app/checks.py) is deterministic Python, with tests. It verifies:

| Rule | When |
|---|---|
| Only owned items | always |
| Complete outfit (top + bottom, or a dress) | always |
| Shoes included | if the wardrobe has shoes |
| Warm layer | below 15°C |
| Honest "gap" warning | below 10°C (no winter wear owned) |
| Aircon layer | indoors is air-conditioned |
| Work dress code (smart-casual or better) | work occasions |
| No top or bottom worn two days running | trips |
| Packing list within your item limit | if you give one |

---

## Styled like Seoul

The Planner, critics, Fixer and Try-On share one style guide ([`app/prompts.py`](app/prompts.py)), based on Seoul
street style and adapted to Singapore heat:

- **Tonal palettes:** ivory, cream, beige, brown, charcoal, black, navy, with at most one soft accent (lilac, sage, pale blue).
- **One pattern per outfit.** A patterned piece is the statement; everything else stays quiet.
- **Proportion play:** a relaxed top with a slim bottom, or a fitted knit with a wide or flowy bottom. Front-tuck to define the waist.
- **The aircon layer is a light shirt worn open**, not a heavy cardigan.
- **Korean cool-girl formulas:** skirt + sneakers, dress over a fitted top, soft top + denim, the shirt worn open or tied at the waist.
- **Every outfit gets a styling move:** front-tuck, wear the shirt open, roll the sleeves, tie the scarf.

---

## Gemini models, each matched to its job

| Model | Job |
|---|---|
| **Gemini 4 Hydrogen** | Stylist Chat (function calling), Tagger, the three critics, Outfit Scanner |
| **Gemini 4 Neon** | Outfit Planner, Fixer |
| **Gemini 4 Carbon** | Hard trips only (5+ days or many constraints) |
| **Gemini 3.5 Flash-Lite** | Weather Scout (Search-grounded forecast in ~2 s), and the automatic fallback if a call errors or is rate-limited |
| **Nano Banana 2.1** | Try-On: your photo + the outfit's item photos → you wearing it |
| **Gemini 3.5 Transcribe** | Voice input |
| **Gemini 3.8 Flash TTS** | The three critics, read aloud in three different voices |
| **Google Search grounding** | Real forecasts for trips |

Every model name lives in [`app/config.py`](app/config.py). Every Gemini call is logged with its step, model and
time, and each card's **"How Gemini helped"** strip shows them in order.

---

## Fast and reliable on stage

- **Python before AI:** the Rule Checker and auto-fix run in milliseconds, so the slower Gemini Fixer only runs when it's really needed.
- **Fast weather:** Flash-Lite with Search grounding (~2 s instead of 20–40 s), cached for 30 minutes per request.
- **No dropped requests:** long plans stream a tiny "still working" signal, so connections never look idle.
- **Instant examples:** the three example requests are pre-computed and load in under 50 ms.
- **Always warm:** Cloud Run keeps one instance running, so there's no startup wait.
- **Fresh page:** the page and its scripts are revalidated on every load, so nobody sees an old version.

---

## Evaluation results (8 scenarios)

Measured by [`scripts/eval.py`](scripts/eval.py) against all 33 real wardrobe items (full report in [`data/eval_results.md`](data/eval_results.md)):

- **Hard rule checks passed:** **89% → 100%** after repair (`39/44` → `44/44`)
- **Average 3-critic score (final):** **7.7 / 10** (8.0–8.7 on Singapore/warm trips; 4.0 on 3°C Hokkaido because no winter coat is owned — flagged honestly instead of faking warmth)
- **Rule Checker unit tests:** `tests/test_checks.py` — **9 / 9 passed**

| Scenario | Planner Model | Checks Before | Checks After | Critic Score | Repair Rounds | Gap Flagged | Latency |
|---|---|---|---|---|---|---|---|
| CBD client meeting + hawker | `gemini-4-neon` | 5/5 | 5/5 | 8.7/10 | 0 | Yes | 22.4s |
| Tokyo 4D April + meeting | `gemini-4-neon` | 5/7 | 7/7 | 7.7/10 | 2 | Yes | 56.7s |
| Brunch + wedding dinner | `gemini-4-neon` | 5/5 | 5/5 | 8.0/10 | 0 | Yes | 21.6s |
| Rainy SG office commute | `gemini-4-neon` | 5/5 | 5/5 | 8.0/10 | 0 | Yes | 23.8s |
| Hokkaido 5D 3°C winter (gap) | `gemini-4-carbon` | 4/6 | 6/6 | 4.0/10 | 2 | Yes | 103.0s |
| Marina Bay job interview | `gemini-4-neon` | 5/5 | 5/5 | 8.7/10 | 0 | Yes | 25.4s |
| Bali 3D beach weekend | `gemini-4-neon` | 4/5 | 5/5 | 8.0/10 | 1 | Yes | 43.0s |
| Gym then office (SG) | `gemini-4-neon` | 6/6 | 6/6 | 8.5/10 | 0 | Yes | 20.1s |

---

## Privacy

- 🔒 Body photos, live photos and voice clips are **kept in memory only**, never written to disk.
- 🗂️ Raw wardrobe photos and full-body photos are **not in this repo** and not in the deployed app. Only the item tags are committed.
- 🪞 The saved demo Try-On is only shown on a private demo link. Other visitors are asked to upload their own photo.
- 👕 The critics judge **clothes only**, never the person's body, weight or skin.
- 🔑 The API key is never committed: `.env` locally, an environment variable on Cloud Run.

---

## Run it yourself

Requires **Python 3.14** and a **Gemini API key**. Commands are for Windows PowerShell.

```powershell
cd "Gemini 4"
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
"GEMINI_API_KEY=your-key-here" | Out-File -Encoding ascii .env
```

**Bring your own wardrobe.** Put one photo per clothing item in `data/Wardrobe Items/`, then tag them. This also
makes the thumbnails and the numbered contact sheet the scanner uses:

```powershell
python scripts\tag_wardrobe.py
uvicorn app.main:app --reload
```

Open http://127.0.0.1:8000.

Run the Rule Checker tests (no Gemini calls, under a second):

```powershell
python tests\test_checks.py
```

---

## Deploy to Cloud Run

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\deploy.ps1
```

The script reads the key from `.env` without printing it, deploys to `asia-southeast1` with one instance kept warm,
and checks `/api/health` and `/api/wardrobe` on the live URL. Before pushing to GitHub, run
`scripts\check_before_push.ps1` to make sure no photos or secrets are staged.

---

## API

| Endpoint | Input | Output |
|---|---|---|
| `GET /api/wardrobe` | | Tagged items with thumbnail URLs and bucket counts |
| `POST /api/chat` | `{session_id, message, image_base64?}` | Reply + outfit, checks and critic cards |
| `POST /api/plan` | `{text}` | Plan, checks, critics, repair rounds, timings |
| `POST /api/wearing` | multipart `photo` (+ `occasion`) | Matched items, checks, critics, aircon advice |
| `POST /api/tryon` | multipart `body_photo` + `item_ids` | Generated image |
| `POST /api/voice/transcribe` | multipart audio clip | Clean transcript of your request |
| `POST /api/voice/critics` | `{critics}` | The three verdicts as multi-voice audio |
| `GET /api/demo-cache/plans` | | Pre-computed plans for the example requests |
| `GET /api/health` | | Status, item count, model names |

---

## Project layout

```
Gemini 4/
├── app/
│   ├── main.py        FastAPI app and routes
│   ├── chat.py        Stylist Chat (function calling, in-memory sessions)
│   ├── pipeline.py    Weather Scout, Planner, Rule Checker + auto-fix, critics, Fixer
│   ├── checks.py      Rule Checker (plain Python)
│   ├── wearing.py     Outfit Scanner ("What am I wearing?")
│   ├── tryon.py       Try-On
│   ├── audio.py       Voice input and the critics' voices
│   ├── weather.py     Google Weather API client (live 10-day forecasts; being wired in)
│   ├── gemini.py      Gemini wrappers: JSON with schema, retry, fallback, Search, images
│   ├── prompts.py     Every prompt, including the style guide
│   └── config.py      Every model name and default
├── static/            One page: index.html, app.js, style.css (no framework, no build step)
├── scripts/           tag_wardrobe.py, deploy.ps1, check_before_push.ps1, warm_demo_cache.py
├── tests/             Rule Checker tests
├── data/tags.json     The wardrobe's tags
└── docs/screenshots/  Images in this README
```

**Stack:** Python · FastAPI · `google-genai` · Pillow · vanilla JS · Cloud Run. No database, no login.

---

## License

MIT, see [LICENSE](LICENSE).
