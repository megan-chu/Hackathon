# Closet Kaki — UI Plan

One list of every UI change, in the order to do them. Based on screenshots of the app at 1440px and 390px
(phone emulation) on 5 Dec, 11:59. Class names refer to the current `static/` files.

Rules for whoever builds this:
- Change `static/style.css` first; touch `app.js` only where a step says so. Don't change API calls or data flow.
- Do Tier 0 now. Tiers 1–3 only after Phase 4 (Try-On) works. Check at 1440px and 390px after each tier.
- Judges see the **result card** in the video, not the empty chat. If time runs short, do Tier 1 and skip Tier 3.

---

## Tier 0 — Bugs (now, ~5 min)

| # | Problem | Fix |
|---|---|---|
| 0.1 | "Remove" link always visible: `.photo-preview-bar { display:flex }` overrides the `hidden` attribute | Add `[hidden] { display: none !important; }` at the top of style.css |
| 0.2 | Phone: Send button spills past the chat card | `.chat-input-bar input[type="text"] { flex: 1; min-width: 0; }` |
| 0.3 | Phone: wardrobe is 1 huge photo per row, page is 22 screens long | `@media (max-width: 600px) { .wardrobe-grid { grid-template-columns: repeat(2, 1fr); } }` |
| 0.4 | 🇸🇬 renders as the letters "SG" on Windows | Badge text: `Singapore · 33°C out / 18°C aircon` (no flag emoji) |

---

## Tier 1 — The result card (the demo moment, ~20 min)

This is what judges watch. Make the plan → check → critique → repair story readable in 3 seconds.

1. **Card order** (`renderPlanCard`, `renderWearingCard`), top to bottom:
   1. Header row: request summary + `.repaired-badge` (rose, prominent) on the right.
   2. `.context-bar` weather strip (cream): `Singapore · 27–33°C · 40% rain · aircon indoors`.
   3. Day cards (`.days-grid`) with thumbnails.
   4. Critics (`.critics-grid`) — **before** checks; they're the more human part.
   5. Checks (`.checks-list`) as one compact row of pills.
   6. `.trace-details` "How Gemini helped", collapsed, one line.
2. **Critic scores big.** `.score-badge` 1.6rem, bold. When improved (`.score-improved`), show the old score
   struck through in muted text, an arrow, then the new score in deep blue: ~~5~~ → **8**. That arrow is the
   technical-merit moment; it must be visible across a room.
3. **Check pills** (`.check-pill`): icon + short name only (`✅ Aircon layer`), detail in a `title` tooltip.
   `🔧 fixed` pills come first, then fails, then passes.
4. **Day card thumbnails** (`.mini-item img`): 96px square, `object-fit: cover`, radius 10px. Item name under each,
   one line, no ids.
5. **Progress while waiting** (`sendChat` loading message). Plans take 40–100 s. Replace the static loading bubble
   with the pipeline steps and a live elapsed timer:
   `Weather Scout → Outfit Planner → Rule Checker → Critics → Fixer · 23s`.
   Highlight the step names in sequence on a timer only as a "working on" hint; **never show ✓ for a step
   until the response says it ran** (honesty matters if a judge asks).
6. **Try-On** (`.tryon-result`): image full card width (max 420px), white frame, soft shadow. Spinner text
   `Dressing you… ~15s`. When the cached fallback is shown, a small muted `cached` label, never hidden.

---

## Tier 2 — Palette and hierarchy (~15 min)

### 2.1 Tokens — replace the `:root` block

```css
:root {
  --bg: #FDF4F7;          /* page */
  --surface: #FFFFFF;     /* cards */
  --surface-2: #E6EAF7;   /* stylist bubble, panels, inactive tabs */
  --blush: #FECAC5;       /* user bubble, active chip, fail rows */
  --cream: #FCEACE;       /* weather bar, gap banner, fixed rows */
  --sky: #C5DDF5;         /* header band, active tab, pass rows */
  --text: #1F2A44;        /* all text */
  --muted: #5B6478;
  --border: #EADDE3;
  --primary: #B4435A;     /* main buttons, white text */
  --primary-hover: #9A3549;
  --link: #2F5A8A;        /* links, focus ring, improved-score arrow */
  --ok-bg: var(--sky);    --ok-text: #2F5A8A;
  --fix-bg: var(--cream); --fix-text: #8A5A12;
  --fail-bg: var(--blush);--fail-text: #9B2C3F;
  --radius: 16px;
  --shadow: 0 2px 14px rgba(180, 67, 90, 0.08);
}
```

Rule: text never sits on `--blush`, `--cream` or `--sky` in anything lighter than `--text`. White text only on
`--primary`. Remove every leftover Tailwind blue/violet/teal (`#1d4ed8`, `#0f766e`, the violet "What am I wearing?"
button, `#dbeafe` hovers).

### 2.2 Where colours go
- Header: `--sky` band; "Closet Kaki" 1.6rem; pitch in `--muted`.
- `.btn-primary` (Today's Outfit), "What am I wearing?", `.btn-tryon`, `.btn-send`: all `--primary`. One button style.
- `.chip` examples: white, 1px `--blush` border, `--text`; hover fills `--blush`.
- User bubble `--blush` + `--text`; stylist bubble `--surface-2`.
- `.context-bar`, `.gap-banner`: `--cream`.
- `.tab.active`: `--sky` background, `--text`. Count pills in `--surface`.
- Focus ring on every control: `outline: 2px solid var(--link); outline-offset: 2px;`.

### 2.3 Action row
- Row 1: **Today's Outfit** and **What am I wearing?** (both primary).
- Row 2: the three example chips (on phone: one row that scrolls sideways, `overflow-x: auto; flex-wrap: nowrap`).
- Remove the standalone dashed "Upload Body Photo" button from the top bar. Clicking **Try on** immediately shows the cached demo fallback (`<100ms`) if no body photo is uploaded yet, and shows a small `Use my own photo` / `Change photo` link right next to the Try-On button/result so anyone can run live `gemini-nano-banana-2.1` Try-On without an alert gate.

---

## Tier 3 — Copy and finish (~10 min)

1. Opening stylist message, one line: `Hi! Tap Today's Outfit, or tell me where you're going.`
2. Chat placeholder: `Where are you going today?` (the long example overflows on phones).
3. Wardrobe tiles (`renderWardrobe`): remove `.item-id-pill` (`item-01`) and the `.item-sub` line
   (`top · smart-casual · cotton`). Keep the name and bucket tags. Keep ids in a `title` tooltip for debugging.
4. Wardrobe heading: dynamic `My Wardrobe · ${state.items.length} pieces`. Remove "Click to collapse / expand" (the chevron says it).
   On phones (`max-width: 600px`) start the `<details>` closed: in `loadWardrobe`, set
   `open = window.innerWidth > 600`.
5. Hover feedback: tiles and day cards `transform: translateY(-2px)` + shadow on hover; buttons darken on hover
   and `scale(.98)` on `:active`. Transitions 150 ms. Respect `prefers-reduced-motion`.
6. Optional, only if everything else is done: one soft serif (Fraunces 600, Google Fonts) for "Closet Kaki"
   and the critic scores only. Everything else stays system sans.
7. Footer: one line, `Built for JustBuildLah · Gemini 4 Hydrogen, Neon, Carbon · Nano Banana 2.1`.

---

## Phone checklist (390px) after every tier
- Nothing wider than the screen; Send visible inside the card.
- Today's Outfit and What am I wearing? full width, at least 44px tall.
- Chat input bar sticks to the bottom (`position: sticky; bottom: 0`) while the chat scrolls.
- Wardrobe 2 columns, collapsed by default.
- Result card: critics stack in one column, scores still large.

## Don't
- No new frameworks, icon packs or animation libraries.
- No fade-in-on-scroll, parallax or carousels.
- Don't restyle while Phase 3–4 features are still changing; it gets redone.
- Don't hide the `cached` label or fake pipeline ticks.

---

## Review Notes & `<100ms` Interaction Strategy
- **Local UI interactions (`<16ms`):** Tab switching, wardrobe collapse/expand, camera modal open, and button `:active` feedback stay pure DOM/CSS. Add `content-visibility: auto` on `.item-card` and `decoding="async"` on thumbnails so 30+ images never jank on mobile.
- **Instant Demo Chips (`<50ms`):** Preload cached plan cards (non-sensitive JSON only) in the background right after `loadWardrobe()`, so clicking any of the 3 example chips renders immediately in `<50ms` while syncing `session_id` state in the background so follow-up swaps still work live.
- **Honest Live Gemini Calls (`<16ms` click feedback):** Live Gemini 4 inference (custom prompts, live Try-On, live "What am I wearing?") takes 5–35s over the network; every click immediately (<16ms) appends the user bubble and starts the live step-hint + elapsed timer so the UI never feels frozen.
