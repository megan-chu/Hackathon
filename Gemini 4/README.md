<h1 align="center">Closet Kaki</h1>

<p align="center">
  <b>Your Seoul-trained stylist for Singapore weather.</b><br/>
  It dresses you for 33°C outside and 18°C aircon inside, plans trips from clothes you already own,<br/>
  checks its own work, talks back, and shows you wearing the result.
</p>

<p align="center">
  <a href="https://wardrobe-planner-h6e6bvpd7q-as.a.run.app"><b>Open the live app</b></a> ·
  <a href="https://youtu.be/aStfmv4boZk"><b>▶ Watch the demo video</b></a> ·
  <a href="#examples">Examples</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#run-it-yourself">Run it yourself</a>
</p>

<p align="center"><img src="docs/screenshots/home.jpg" alt="Closet Kaki on desktop: editorial pink banner, a 3-day Bali plan with day cards in the chat, the example requests and message box at the bottom, and the wardrobe on the right" width="900"/></p>

Built in one day at **JustBuildLah** (5 Dec 2026) with the **Gemini 4** family, Gemini audio models and
**Nano Banana**, deployed on **Cloud Run**. Even the banner photo was generated with Nano Banana 2.1.

## A 3-day Bali trip: the plan, then the Try-On

**1. Ask.** "Please plan a 3d2n outfits for my Bali trip tomorrow" gives the real weather, an honest wardrobe gap, and three outfits from clothes you own (repaired once by the Rule Checker).

<p align="center"><img src="docs/screenshots/plan-bali.jpg" alt="The Bali request in the chat and the plan card: Bali 24-31°C with aircon indoors, a wardrobe gap warning about rain-friendly shoes, and three day cards with owned items and styling notes" width="900"/></p>

**2. Try on.** One tap per day shows you in the outfit, before and after.

<p align="center"><img src="docs/screenshots/tryon-bali.jpg" alt="A 3-day Bali plan: each day card shows the planned clothes, the styling note, and a Before/After Try-On of the user wearing that outfit, generated in 5 to 9 seconds" width="900"/></p>

## Pitch deck

<p align="center"><img src="docs/screenshots/slides.jpg" alt="The six intro slides: Closet Kaki cover, two climates every day (33°C outside, 18°C inside), the solution, seven Gemini models each on its best job, it checks its own work (100% rule checks after repair, 7.7 critic score, 9/9 tests), and the closing line" width="900"/></p>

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
| 🎙️ **Live Stylist** | Open the camera, say *"What should I wear for a date night?"*, and it plans the outfit and dresses you in it, hands-free. |
| 📷 **"What am I wearing?"** | Snap yourself in the mirror. It finds your wardrobe pieces, lists what isn't yours, and gives one tip, e.g. *"33°C out, icy aircon in: throw on your charcoal button-up shirt."* |
| 🛍️ **"Should I buy this?"** | Paste a screenshot of something you're eyeing (Ctrl+V), or ask about it in a changing room. It checks for near-duplicates you already own, Singapore-weather fit, and what it would pair with. |
| 🪞 **Try-On, before and after** | Pick a full-body photo once; it's remembered on your device. Then see yourself in any planned outfit, side by side with the original, in about 5 s. |
| 🔊 **Hear the critics** | The three critics' verdicts play in three different voices. |
| 🧳 **Honest about gaps** | No winter coat in the wardrobe? For a cold trip it says so instead of pretending a cardigan will do. |
| 🤖 **Shows its work** | Every reply is labelled with the Gemini models that produced it and how long they took. |

---

## Examples

All three are real output from the app. The app's one-tap examples are **3D2N Bali tomorrow**, **4 days Tokyo (April)**
and **Date night**.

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

<p align="center"><img src="docs/screenshots/phone.jpg" alt="Closet Kaki on a phone: pink banner, greeting, and one bottom bar with the example requests, camera, mic, Live Stylist and Send" width="300"/></p>

On a wide screen the chat fills the page and the wardrobe sits on the right, so an outfit and its try-on fit on one
screen. On a phone the page scrolls normally and every action (examples, camera, mic, Live Stylist, Send) lives in
one bar at the bottom.

---

## How it works

```mermaid
flowchart LR
    U([You: type, speak,<br/>photo or example]) --> X[Voice to text<br/><i>Gemini 3.5 Transcribe</i>] --> C
    U --> C[Stylist Chat<br/><i>Hydrogen</i>]
    C --> W[Weather Scout<br/><i>Flash-Lite + Search</i>]
    W --> P[Outfit Planner<br/><i>Neon</i>]
    P --> R[Rule Checker<br/><i>plain Python</i>]
    R -- simple miss --> A[Auto-fix<br/><i>plain Python</i>] --> R
    R -- real problem --> F[Fixer<br/><i>Neon</i>] --> R
    R -- all pass --> K[3 Critics<br/><i>Hydrogen</i>]
    K -- "a score < 6" --> F
    K -- good --> O([Outfit card])
    O --> T[Try-On<br/><i>Nano Banana 2 Lite</i>]
    O --> V[Critics' voices<br/><i>Gemini TTS</i>]
    U -- photo --> S[Outfit Scanner<br/><i>Hydrogen vision</i>] --> R
    C -- screenshot --> B[Should I buy this?<br/><i>Hydrogen vision</i>]
```

1. **Stylist Chat** reads your message (typed, or spoken and transcribed by Gemini 3.5 Transcribe) and picks a tool:
   plan an outfit, plan a trip, check my outfit, should I buy this, try on, swap an item, add an item, show the wardrobe.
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
| **Gemini 4 Hydrogen** | Stylist Chat (function calling), Tagger, the three critics, Outfit Scanner, "Should I buy this?", voice fallback |
| **Gemini 4 Neon** | Outfit Planner, Fixer |
| **Gemini 4 Carbon** | Hard trips only (5+ days or many constraints) |
| **Gemini 3.5 Flash-Lite** | Weather Scout (Search-grounded forecast in ~2 s), and the automatic fallback if a call errors or is rate-limited |
| **Nano Banana 2 Lite** | Try-On: your photo + the outfit's item photos → you wearing it, in ~5 s |
| **Nano Banana 2.1** | The banner's editorial photo |
| **Gemini 3.5 Transcribe** | Voice input, with hints for Singlish, local places and fashion words (Hydrogen takes over if it fails) |
| **Gemini 3.8 Flash TTS** | The three critics, read aloud in three different voices |
| **Google Search grounding** | Real forecasts for trips |

Every model name lives in [`app/config.py`](app/config.py). Every Gemini call is logged with its step, model and
time. Every chat reply shows the models that answered it (e.g. *Gemini 4 Hydrogen · Gemini 4 Neon · Python rules*),
and each card's **"How Gemini helped"** list shows every step in order.

---

## Fast and reliable on stage

- **Python before AI:** the Rule Checker and auto-fix run in milliseconds, so the slower Gemini Fixer only runs when it's really needed.
- **Fast weather:** Flash-Lite with Search grounding (~2 s instead of 20–40 s), cached for 30 minutes per request.
- **No dropped requests:** long plans stream a tiny "still working" signal, so connections never look idle.
- **Instant examples:** the example requests are pre-computed and load in under 50 ms.
- **Fast Try-On:** Nano Banana 2 Lite dresses you in about 5 s.
- **Always warm:** Cloud Run keeps one instance running, so there's no startup wait.
- **Fresh page:** the page and its scripts are revalidated on every load, so nobody sees an old version.
- **Light banner:** the photo banner is a 7 KB WebP; the rest of the design is CSS, with no extra downloads.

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

- 🔒 Body photos, live photos and voice clips are **kept in memory only** on the server, never written to disk.
- 📱 Your try-on photo is remembered **on your own device** (browser storage), not on the server. **Forget photo** deletes it.
- 🗂️ Raw wardrobe photos and full-body photos are **not in this repo** and not in the deployed app. Only the item tags are committed.
- 🪞 The demo photo and saved demo Try-On are only used on a private demo link, with location data stripped from the
  photo. Other visitors are asked for their own photo.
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
uvicorn app.main:app --port 8765 --reload
```

Open http://localhost:8765 and press Ctrl+Shift+R once so the browser loads the newest files.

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
| `POST /api/tryon/cache` | `{image_data_url, item_ids}` | Saves a try-on as the demo fallback |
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
│   ├── tryon.py       Try-On (Nano Banana 2 Lite)
│   ├── audio.py       Voice input (Gemini 3.5 Transcribe) and the critics' voices
│   ├── weather.py     Google Weather API client (live 10-day forecasts; being wired in)
│   ├── gemini.py      Gemini wrappers: JSON with schema, retry, fallback, Search, images
│   ├── prompts.py     Every prompt, including the style guide
│   └── config.py      Every model name and default
├── static/            One page: index.html, app.js, style.css, banner.webp (no framework, no build step)
├── scripts/           tag_wardrobe.py, deploy.ps1, check_before_push.ps1, warm_demo_cache.py
├── tests/             Rule Checker tests
├── data/tags.json     The wardrobe's tags
└── docs/screenshots/  Images in this README
```

**Stack:** Python · FastAPI · `google-genai` · Pillow · vanilla JS · Cloud Run. No database, no login.

---

## License

MIT, see [LICENSE](LICENSE).
