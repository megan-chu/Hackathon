<h1 align="center">Closet Kaki</h1>

<p align="center">
  <b>An outfit planner built for Singapore.</b><br/>
  It dresses you for 33°C outside and 18°C aircon inside, plans trips from clothes you already own,<br/>
  checks its own work, and shows you wearing the result.
</p>

<p align="center">
  <a href="https://wardrobe-planner-h6e6bvpd7q-as.a.run.app"><b>Open the live app</b></a> ·
  <a href="#examples">Examples</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#run-it-yourself">Run it yourself</a>
</p>

<p align="center"><img src="docs/screenshots/home.jpg" alt="Closet Kaki home screen: stylist chat with example requests above the wardrobe grid" width="900"/></p>

Built in one day at **JustBuildLah** (5 Dec 2026) with the **Gemini 4** family, deployed on **Cloud Run**.

---

## Contents

- [What it does](#what-it-does)
- [Examples](#examples)
- [How it works](#how-it-works)
- [Gemini models](#gemini-models-each-matched-to-its-job)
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
| ✅ **Checks its own work** | A plain-Python Rule Checker and three Gemini critics review every plan. If something fails, a Fixer repairs it and the card shows what changed. |
| 📷 **"What am I wearing?"** | Take a photo. It finds your wardrobe items in it, lists what isn't yours, and tells you what to add for the aircon. |
| 🪞 **Try-On** | Upload a full-body photo once and see yourself in any planned outfit. |
| 🧳 **Honest about gaps** | No winter coat in the wardrobe? For a cold trip it says so instead of pretending a cardigan will do. |

---

## Examples

All three are real output from the app.

### 1. "Client meeting in the CBD, then hawker dinner"

<p align="center"><img src="docs/screenshots/plan-workday.jpg" alt="Outfit card: cream striped shirt, navy trousers and beige slingbacks, repaired in 2 rounds, critics scoring 8, 7 and 9" width="820"/></p>

- **Outfit:** cream striped shirt, navy trousers, beige slingbacks: polished for the client, breathable for the hawker centre.
- **Self-repair:** the Rule Checker caught that the first plan had **no aircon layer**. The Fixer added one, and the check now shows 🔧 *fixed*: "Repaired in 2 rounds".
- **Critics:** Style 8 · Climate 7 · Dress Code 9, each with a swap idea taken from the wardrobe.

### 2. "4 days in Tokyo in April, 1 work meeting, cabin bag only"

<p align="center"><img src="docs/screenshots/plan-tokyo.jpg" alt="Four-day Tokyo plan with wardrobe gap warnings, day cards, an 8-item packing list and critics" width="820"/></p>

- **Real weather:** Google Search grounding found 10–19°C with a ~32% daily chance of rain.
- **Cabin-bag packing:** 4 outfits from **8 owned items**, re-worn smartly, with no top or bottom worn two days running.
- **Honest gaps:** it flags that you own no coat for 8–10°C mornings and no rain-friendly shoes, and suggests what to borrow or buy.

### 3. "What am I wearing?"

<p align="center"><img src="docs/screenshots/wearing.jpg" alt="Scan result: beige shorts matched at 95%, aircon layer suggestion, three critic scores" width="820"/></p>

- **Scanner:** found the **beige shorts** (95% match) and listed the top and sneakers as *not in your closet*, instead of forcing a wrong match.
- **Advice:** Climate Critic 5/10, *"you'll freeze in 18°C office aircon without a layer"*, so it suggests the charcoal button-up from your wardrobe.
- **Privacy:** the photo is checked in memory only; the card shows wardrobe items, never the photo.

### Works on your phone

<p align="center"><img src="docs/screenshots/phone.jpg" alt="Closet Kaki on a phone: Today's Outfit and What am I wearing buttons, example chips, chat box" width="300"/></p>

---

## How it works

```mermaid
flowchart LR
    U([You: chat, photo<br/>or example]) --> C[Stylist Chat<br/><i>Hydrogen</i>]
    C --> W[Weather Scout<br/><i>Hydrogen + Search</i>]
    W --> P[Outfit Planner<br/><i>Neon</i>]
    P --> R[Rule Checker<br/><i>plain Python</i>]
    P --> K[3 Critics<br/><i>Neon</i>]
    R --> D{All good?}
    K --> D
    D -- "no (max 2 rounds)" --> F[Fixer<br/><i>Neon</i>]
    F --> R
    D -- yes --> O([Outfit card])
    O --> T[Try-On<br/><i>Nano Banana 2.1</i>]
    U -- photo --> S[Outfit Scanner<br/><i>Hydrogen vision</i>] --> R
```

1. **Stylist Chat** reads your message and picks a tool (plan an outfit, plan a trip, check my outfit, try on, swap an item…).
2. **Weather Scout** gets the forecast with Google Search, or uses fast Singapore defaults for "today".
3. **Outfit Planner** builds outfits and a packing list from owned items only.
4. **Rule Checker** and **three critics** (Style, Climate, Dress Code) review the plan.
5. If a rule fails or a critic scores below 6, the **Fixer** repairs it and the review runs again, up to 2 rounds.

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

## Gemini models, each matched to its job

| Model | Job |
|---|---|
| **Gemini 4 Hydrogen** | Stylist Chat (function calling), Tagger, Weather Scout, Outfit Scanner |
| **Gemini 4 Neon** | Outfit Planner, the three critics, Fixer |
| **Gemini 4 Carbon** | Hard trips only (5+ days or many constraints) |
| **Gemini 3.5 Flash-Lite** | Automatic fallback if a call errors or is rate-limited |
| **Nano Banana 2.1** | Try-On: your photo + the outfit's item photos → you wearing it |
| **Google Search grounding** | Real forecasts for trips |

Every model name lives in [`app/config.py`](app/config.py). Every Gemini call is logged with its step, model and
time, and the card's **"How Gemini helped"** strip shows them in order.

---

## Privacy

- 🔒 Body photos and live photos are **kept in memory only**, never written to disk.
- 🗂️ Raw wardrobe photos and full-body photos are **not in this repo** and not in the deployed app. Only the item tags are committed.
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
| `GET /api/health` | | Status, item count, model names |

---

## Project layout

```
Gemini 4/
├── app/
│   ├── main.py        FastAPI app and routes
│   ├── chat.py        Stylist Chat (function calling, in-memory sessions)
│   ├── pipeline.py    Weather Scout, Planner, critics, Fixer, repair loop
│   ├── checks.py      Rule Checker (plain Python)
│   ├── wearing.py     Outfit Scanner ("What am I wearing?")
│   ├── tryon.py       Try-On
│   ├── gemini.py      Gemini wrappers: JSON with schema, retry, fallback, Search, images
│   ├── prompts.py     Every prompt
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
