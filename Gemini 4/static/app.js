const IS_DEMO_MODE = new URLSearchParams(window.location.search).get("demo") === "kaki";

const state = {
  items: [],
  activeBucket: "All",
  sessionId: "sess-" + Math.random().toString(36).slice(2, 10),
  pendingPhotoB64: null,
  bodyPhotoFile: null,
  cachedPlans: {},
  busy: false,
};

const gridEl = document.getElementById("wardrobe-grid");
const statusEl = document.getElementById("wardrobe-status");
const countBadgeEl = document.getElementById("item-count-badge");
const wardrobeDetailsEl = document.getElementById("wardrobe-details");
const wardrobeHeadingEl = document.getElementById("wardrobe-heading");
const chatLogEl = document.getElementById("chat-log");
const chatFormEl = document.getElementById("chat-form");
const chatInputEl = document.getElementById("chat-input");
const chatSendBtn = document.getElementById("chat-send-btn");
const todayBtn = document.getElementById("btn-today");
const photoInputEl = document.getElementById("chat-photo-input");
const photoPreviewBar = document.getElementById("photo-preview-bar");
const photoPreviewName = document.getElementById("photo-preview-name");
const photoClearBtn = document.getElementById("photo-clear-btn");
const bodyPhotoInputEl = document.getElementById("body-photo-input");
const wearingBtn = document.getElementById("wearing-btn");
const wearingInputEl = document.getElementById("wearing-input");
const cameraModalEl = document.getElementById("camera-modal");
const cameraVideoEl = document.getElementById("camera-video");
const cameraPreviewImgEl = document.getElementById("camera-preview-img");
const cameraCountdownEl = document.getElementById("camera-countdown");
const cameraCanvasEl = document.getElementById("camera-canvas");
const cameraErrorEl = document.getElementById("camera-error");
const cameraSnapBtn = document.getElementById("camera-snap-btn");
const cameraUploadBtn = document.getElementById("camera-upload-btn");
const cameraFlipBtn = document.getElementById("camera-flip-btn");
const cameraCloseBtn = document.getElementById("camera-close-btn");
const cameraLiveActionsEl = document.getElementById("camera-live-actions");
const cameraPreviewActionsEl = document.getElementById("camera-preview-actions");
const cameraAskBtn = document.getElementById("camera-ask-btn");
const cameraUseBtn = document.getElementById("camera-use-btn");
const cameraRetakeBtn = document.getElementById("camera-retake-btn");
const liveTalkBtn = document.getElementById("live-talk-btn");
const liveVoiceStatusEl = document.getElementById("live-voice-status");
const micMeterEl = document.getElementById("mic-meter");
const micLevelEl = document.getElementById("mic-level");
const clearChatBtn = document.getElementById("clear-chat-btn");
const chatMicBtn = document.getElementById("chat-mic-btn");

let chatMicRecorder = null;
let chatMicChunks = [];

let cameraStream = null;
let cameraFacingMode = "user";
let pendingCameraBlob = null;
let pendingPreviewUrl = null;
let snapCountdownId = null;
let pendingTryOnRetryBtn = null;
let mediaRecorder = null;
let audioChunks = [];
let recordTimerId = null;
let meterRafId = null;
let audioCtx = null;
let liveRecognition = null;
let liveTranscriptText = "";
let chatHistoryEntries = [];

const CHAT_STORE_KEY = "closet-kaki-chat-v1";
const SESS_STORE_KEY = "closet-kaki-session-v1";

try {
  const savedSess = localStorage.getItem(SESS_STORE_KEY);
  if (savedSess) state.sessionId = savedSess;
  else localStorage.setItem(SESS_STORE_KEY, state.sessionId);
} catch {}

function persistChat() {
  try {
    localStorage.setItem(CHAT_STORE_KEY, JSON.stringify(chatHistoryEntries.slice(-15)));
  } catch {}
}

function recordChatEntry(entry) {
  chatHistoryEntries.push(entry);
  persistChat();
}

function restoreChat() {
  try {
    const raw = localStorage.getItem(CHAT_STORE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!Array.isArray(saved) || !saved.length) return;
    chatHistoryEntries = saved;
    for (const item of saved) {
      if (item.role === "user") {
        appendMessage("user", escapeHtml(item.text));
      } else {
        const msgEl = appendMessage("stylist", escapeHtml(item.text));
        if (item.timings && typeof modelChipsHtml === "function") {
          msgEl.querySelector(".bubble").insertAdjacentHTML("afterend", modelChipsHtml(item.timings));
        }
        if (item.planData) {
          msgEl.appendChild(renderPlanCard(item.planData, item.timings));
        } else if (item.wearingData) {
          msgEl.appendChild(renderWearingCard(item.wearingData));
        }
      }
    }
    scrollChat();
  } catch {}
}

if (clearChatBtn) {
  clearChatBtn.addEventListener("click", () => {
    chatHistoryEntries = [];
    state.sessionId = "sess-" + Math.random().toString(36).slice(2, 10);
    try {
      localStorage.removeItem(CHAT_STORE_KEY);
      localStorage.setItem(SESS_STORE_KEY, state.sessionId);
    } catch {}
    chatLogEl.innerHTML = `<div class="msg msg-stylist"><div class="bubble">Hi! Tap <strong>Today's Outfit</strong>, or open <strong>Live Stylist</strong> to talk &amp; dress up.</div></div>`;
  });
}

/* --- VOICE-ONLY CHAT MIC (NO CAMERA) --- */
if (chatMicBtn) {
  chatMicBtn.addEventListener("click", async () => {
    if (state.busy) return;
    if (chatMicRecorder && chatMicRecorder.state === "recording") {
      chatMicBtn.disabled = true;
      chatMicRecorder.stop();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      appendMessage("stylist", "Microphone recording is not supported in this browser.");
      return;
    }
    chatMicBtn.disabled = true;
    chatInputEl.placeholder = "Requesting mic…";
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chatMicChunks = [];
      const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
      const pickedMime = candidates.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) || "";
      chatMicRecorder = pickedMime ? new MediaRecorder(stream, { mimeType: pickedMime }) : new MediaRecorder(stream);
      chatMicRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chatMicChunks.push(e.data);
      };
      chatMicRecorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        chatMicBtn.classList.remove("recording");
        chatMicBtn.textContent = "🎤";
        chatMicBtn.disabled = false;
        const finalMime = chatMicRecorder.mimeType || pickedMime || "audio/webm";
        const ext = finalMime.includes("mp4") ? "mp4" : "webm";
        const blob = new Blob(chatMicChunks, { type: finalMime });
        if (blob.size < 100) {
          chatInputEl.placeholder = "Where are you going today?";
          return;
        }
        chatInputEl.placeholder = "Transcribing your voice…";
        setBusy(true);
        try {
          const fd = new FormData();
          fd.append("audio", blob, `voice.${ext}`);
          const res = await fetch("/api/voice/transcribe", { method: "POST", body: fd });
          if (!res.ok) throw new Error(await res.text());
          const data = await res.json();
          const text = (data.transcript || "").trim();
          setBusy(false);
          chatInputEl.placeholder = "Where are you going today?";
          if (text) sendChat(text, { allowClientCache: true });
        } catch (err) {
          setBusy(false);
          chatInputEl.placeholder = "Where are you going today?";
          appendMessage("stylist", `<strong>Voice Error:</strong> ${escapeHtml(err.message)}`);
        }
      };
      chatMicRecorder.start(250);
      chatMicBtn.disabled = false;
      chatMicBtn.classList.add("recording");
      chatMicBtn.textContent = "⏹";
      chatInputEl.placeholder = "● Listening… tap ⏹ when done";
    } catch (err) {
      chatMicBtn.disabled = false;
      chatInputEl.placeholder = "Where are you going today?";
      appendMessage("stylist", `<strong>Mic Error:</strong> ${escapeHtml(err.message)}`);
    }
  });
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const MODEL_NAMES = {
  "gemini-4-hydrogen": "Gemini 4 Hydrogen",
  "gemini-4-neon": "Gemini 4 Neon",
  "gemini-4-carbon": "Gemini 4 Carbon",
  "gemini-3.5-flash-lite": "Gemini 3.5 Flash-Lite",
  "gemini-nano-banana-2.1": "Nano Banana 2.1",
  "gemini-3.5-transcribe": "Gemini 3.5 Transcribe",
  "gemini-3.8-flash-tts": "Gemini 3.8 Flash TTS",
  deterministic: "Python rules",
  "Google Weather API": "Google Weather API",
};

function modelName(id) {
  return MODEL_NAMES[id] || null; // null = not a model (cache, defaults)
}

function traceStepsHtml(timings) {
  return (timings || [])
    .map((t) => {
      const name = modelName(t.model) || t.model;
      const secs = (Number(t.latency_ms || 0) / 1000).toFixed(1);
      const bad = t.status && t.status !== "ok" && t.status !== "cached";
      return `<li><strong>${escapeHtml(t.step)}</strong> · ${escapeHtml(name)} · ${secs}s${bad ? ` · ${escapeHtml(t.status)}` : ""}</li>`;
    })
    .join("");
}

/** A visible row of the models that answered, e.g. "Gemini 4 Hydrogen · Gemini 4 Neon · Python rules · 31.2s". */
function modelChipsHtml(timings) {
  const names = [];
  let ms = 0;
  for (const t of timings || []) {
    ms += Number(t.latency_ms || 0);
    const n = modelName(t.model);
    if (n && !names.includes(n)) names.push(n);
  }
  if (!names.length) return "";
  const chips = names.map((n) => `<span class="model-chip${n === "Python rules" ? " is-rules" : ""}">${escapeHtml(n)}</span>`).join("");
  return `<div class="model-row">${chips}<span class="model-time">${(ms / 1000).toFixed(1)}s</span></div>`;
}

function normKey(text) {
  return String(text || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function setBusy(isBusy) {
  state.busy = isBusy;
  chatSendBtn.disabled = isBusy;
  todayBtn.disabled = isBusy;
  wearingBtn.disabled = isBusy;
  document.querySelectorAll(".chip").forEach((c) => (c.disabled = isBusy));
}

function chatScrollsInside() {
  return chatLogEl.scrollHeight > chatLogEl.clientHeight + 1 && getComputedStyle(chatLogEl).overflowY !== "visible";
}

function scrollChat() {
  if (chatScrollsInside()) {
    // A long reply (an outfit plan) opens at its start so Day 1 is in view; short replies go to the bottom
    const last = chatLogEl.lastElementChild;
    if (last && last.offsetHeight > chatLogEl.clientHeight) {
      const top = last.getBoundingClientRect().top - chatLogEl.getBoundingClientRect().top + chatLogEl.scrollTop - 8;
      chatLogEl.scrollTo({ top, behavior: "smooth" });
    } else {
      chatLogEl.scrollTop = chatLogEl.scrollHeight;
    }
  } else {
    // Phones: the page scrolls, so bring the start of the newest message into view
    const last = chatLogEl.lastElementChild;
    if (last) last.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function appendMessage(role, html) {
  const wrap = document.createElement("div");
  wrap.className = `msg msg-${role}`;
  wrap.innerHTML = `<div class="bubble">${html}</div>`;
  chatLogEl.appendChild(wrap);
  scrollChat();
  return wrap;
}

/* Honest live step hint + elapsed timer (never shows ✓ until response arrives) */
function startProgressTimer(bubbleEl, steps) {
  const start = Date.now();
  const render = () => {
    const secs = Math.floor((Date.now() - start) / 1000);
    const activeIdx = Math.min(steps.length - 1, Math.floor(secs / 5));
    const stepsHtml = steps
      .map((s, idx) => `<span class="progress-step${idx === activeIdx ? " active" : ""}">${escapeHtml(s)}</span>`)
      .join(" → ");
    bubbleEl.innerHTML = `<div class="progress-steps">${stepsHtml} <span class="progress-timer">· ${secs}s</span></div>`;
  };
  render();
  const id = setInterval(render, 1000);
  return () => clearInterval(id);
}

function sortChecks(checks) {
  const order = { fixed: 0, fail: 1, pass: 2 };
  return checks
    .filter((c) => c.status !== "skip")
    .slice()
    .sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9));
}

function renderCriticsHtml(critics, beforeMap = {}) {
  return critics
    .map((c) => {
      const prev = beforeMap[c.name];
      const improved = prev !== undefined && prev !== c.score;
      const scoreHtml = improved
        ? `<span class="score-badge"><del class="score-old">${prev}</del><span class="score-arrow">→</span><strong class="score-new">${c.score}</strong></span>`
        : `<span class="score-badge ${c.score < 6 ? "score-low" : ""}">${c.score}</span>`;
      const swapHtml =
        c.suggestion && c.suggestion.toLowerCase() !== "none"
          ? `<p class="critic-swap">Swap idea: ${escapeHtml(c.suggestion)}</p>`
          : "";
      return `
        <div class="critic-card">
          <div class="critic-top">
            <span>${escapeHtml(c.name)}</span>
            ${scoreHtml}
          </div>
          <p class="critic-verdict">${escapeHtml(c.verdict)}</p>
          ${swapHtml}
        </div>`;
    })
    .join("");
}

function renderChecksHtml(checks) {
  return sortChecks(checks)
    .map((c) => {
      const icon = c.status === "pass" ? "✅" : c.status === "fixed" ? "🔧" : "❌";
      const cls = c.status === "pass" ? "check-pass" : c.status === "fixed" ? "check-fixed" : "check-fail";
      return `<span class="check-pill ${cls}" title="${escapeHtml(c.detail)}">${icon} ${escapeHtml(c.name)}</span>`;
    })
    .join("");
}

function renderPlanCard(data, timingsOverride) {
  const plan = data.plan || {};
  const ctx = data.context || {};
  const checks = data.checks || [];
  const critics = (data.critics && data.critics.critics) || [];
  const beforeMap = {};
  if (data.before_critics && data.before_critics.critics) {
    for (const bc of data.before_critics.critics) {
      beforeMap[bc.name] = bc.score;
    }
  }
  const timings = timingsOverride && timingsOverride.length ? timingsOverride : data.timings || [];

  const headerBadges = [];
  if (data.repaired_rounds > 0) {
    headerBadges.push(
      `<span class="repaired-badge">🔧 Repaired in ${data.repaired_rounds} round${data.repaired_rounds > 1 ? "s" : ""}</span>`
    );
  }
  if (data.cached) {
    headerBadges.push(`<span class="cached-pill">cached</span>`);
  }

  const gapsHtml = (plan.gaps || [])
    .map((g) => `<div class="gap-banner">⚠️ Wardrobe Gap: ${escapeHtml(g)}</div>`)
    .join("");

  const daysHtml = (plan.days || [])
    .map((d) => {
      const thumbs = (d.item_details || [])
        .map(
          (it) => `
          <div class="mini-item" title="${escapeHtml(it.colour_main)} ${escapeHtml(it.subtype)} (${escapeHtml(it.id)})">
            <img src="${escapeHtml(it.thumb_url)}" alt="${escapeHtml(it.subtype)}" decoding="async" />
            <span>${escapeHtml(it.colour_main)} ${escapeHtml(it.subtype)}</span>
          </div>`
        )
        .join("");
      const itemIdsAttr = escapeHtml(JSON.stringify(d.items || []));
      const photoLinkText = state.bodyPhotoFile ? "Change photo" : "Use my own photo";
      return `
        <div class="day-card">
          <div class="day-head">
            <h4>${escapeHtml(d.label)}</h4>
            <span class="occasion-pill">${escapeHtml(d.occasion)}</span>
          </div>
          <div class="day-thumbs">${thumbs}</div>
          <p class="day-why">${escapeHtml(d.why)}</p>
          <div class="day-actions">
            <button type="button" class="btn-tryon" data-items="${itemIdsAttr}" data-label="${escapeHtml(d.label)}">Try on</button>
            <button type="button" class="link-btn btn-change-photo">${photoLinkText}</button>
            <button type="button" class="link-btn btn-forget-photo"${state.bodyPhotoFile ? "" : " hidden"}>Forget photo</button>
          </div>
          <div class="tryon-result" hidden></div>
        </div>`;
    })
    .join("");

  const packingHtml =
    (plan.packing_details || []).length > 0
      ? `<div class="packing-strip">
           <h5>Minimal Packing List (${plan.packing_details.length} owned items)</h5>
           <div class="day-thumbs">
             ${plan.packing_details
               .map(
                 (it) => `
               <div class="mini-item" title="${escapeHtml(it.id)}">
                 <img src="${escapeHtml(it.thumb_url)}" alt="${escapeHtml(it.subtype)}" decoding="async" />
                 <span>${escapeHtml(it.subtype)}</span>
               </div>`
               )
               .join("")}
           </div>
         </div>`
      : "";

  const traceSteps = traceStepsHtml(timings);

  const traceTitle = timings
    .map((t) => t.step.split(" (")[0])
    .filter((v, i, a) => a.indexOf(v) === i)
    .join(" → ");

  // Group multi-day critics into clean 3-critic tabs (Style / Climate / Dress Code per day)
  const criticGroups = [];
  if (critics.length > 3) {
    for (let i = 0; i < critics.length; i += 3) {
      const dayIdx = Math.floor(i / 3);
      const dayObj = (plan.days || [])[dayIdx];
      const shortLabel = dayObj ? `Day ${dayIdx + 1}` : `Look ${dayIdx + 1}`;
      criticGroups.push({ label: shortLabel, items: critics.slice(i, i + 3) });
    }
  } else if (critics.length) {
    criticGroups.push({ label: "All", items: critics });
  }
  const dayTabsHtml =
    criticGroups.length > 1
      ? `<div class="critic-day-tabs" role="tablist">
           ${criticGroups
             .map(
               (g, idx) =>
                 `<button type="button" class="critic-day-tab${idx === 0 ? " active" : ""}" data-group="${idx}">${escapeHtml(g.label)}</button>`
             )
             .join("")}
         </div>`
      : "";
  const initialCritics = criticGroups.length ? criticGroups[0].items : [];

  const card = document.createElement("div");
  card.className = "plan-card-wrap";
  card.innerHTML = `
    <div class="card-header-row">
      <h3 class="card-title">${escapeHtml(plan.request_summary || "Outfit Plan")}</h3>
      <div class="header-badges">${headerBadges.join("")}</div>
    </div>
    <div class="context-bar">
      <span>${escapeHtml(ctx.location || "Singapore")} · ${ctx.temp_c_min ?? "?"}–${ctx.temp_c_max ?? "?"}°C · ${escapeHtml(ctx.rain_chance || "")} · ${escapeHtml(ctx.indoor || "aircon")} indoors</span>
    </div>
    ${gapsHtml}
    <div class="days-grid">${daysHtml}</div>
    ${packingHtml}
    <div>
      <div class="critics-header-row">
        <div style="display:flex;align-items:center;gap:0.65rem;flex-wrap:wrap;">
          <h5 class="panel-title">Fashion Critics · ${data.critics ? data.critics.overall : "-"}/10</h5>
          ${dayTabsHtml}
        </div>
        <button type="button" class="btn-hear-critics">🔊 Hear the critics</button>
      </div>
      <div class="critics-audio-wrap" hidden></div>
      <div class="critics-grid">${renderCriticsHtml(initialCritics, beforeMap)}</div>
    </div>
    <div>
      <h5 class="panel-title">Rule Checker</h5>
      <div class="checks-list">${renderChecksHtml(checks)}</div>
    </div>
    <details class="trace-details">
      <summary>How Gemini helped: ${escapeHtml(traceTitle || "Gemini 4 pipeline")}</summary>
      <ol class="trace-list">${traceSteps}</ol>
    </details>
  `;

  let activeCriticGroupIdx = 0;
  const criticsGridEl = card.querySelector(".critics-grid");
  card.querySelectorAll(".critic-day-tab").forEach((tabBtn) => {
    tabBtn.addEventListener("click", () => {
      activeCriticGroupIdx = Number(tabBtn.dataset.group || 0);
      card.querySelectorAll(".critic-day-tab").forEach((b) => b.classList.toggle("active", b === tabBtn));
      criticsGridEl.innerHTML = renderCriticsHtml(criticGroups[activeCriticGroupIdx].items, beforeMap);
    });
  });

  card.querySelectorAll(".btn-tryon").forEach((btn) => {
    btn.addEventListener("click", () => handleTryOnClick(btn));
  });
  card.querySelectorAll(".btn-change-photo").forEach((linkBtn) => {
    linkBtn.addEventListener("click", () => {
      pendingTryOnRetryBtn = linkBtn.closest(".day-card").querySelector(".btn-tryon");
      bodyPhotoInputEl.click();
    });
  });
  card.querySelectorAll(".btn-forget-photo").forEach((b) => b.addEventListener("click", forgetBodyPhoto));
  const hearBtn = card.querySelector(".btn-hear-critics");
  if (hearBtn) {
    hearBtn.addEventListener("click", () => {
      const targetCritics = criticGroups.length ? criticGroups[activeCriticGroupIdx].items : critics;
      handleHearCritics(hearBtn, targetCritics);
    });
  }

  return card;
}

async function handleHearCritics(btn, critics) {
  if (!critics || !critics.length) return;
  const wrap = btn.closest("div").parentElement.querySelector(".critics-audio-wrap");
  btn.disabled = true;
  const orig = btn.textContent;
  btn.textContent = "🔊 Generating 3 voices…";
  wrap.hidden = false;
  wrap.innerHTML = `<div class="live-status-bar">⏳ Generating 3-voice critic dialogue (~8s)…</div>`;
  try {
    const res = await fetch("/api/voice/critics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ critics }),
    });
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    wrap.innerHTML = `<audio controls autoplay src="${data.audio_data_url}"></audio>`;
    const audioEl = wrap.querySelector("audio");
    if (audioEl) audioEl.play().catch(() => {});
    btn.textContent = "🔊 Replay critics";
  } catch (err) {
    wrap.innerHTML = `<div class="gap-banner">Audio failed: ${escapeHtml(err.message)}</div>`;
    btn.textContent = orig;
  } finally {
    btn.disabled = false;
  }
}

async function handleTryOnClick(btn) {
  const dayCard = btn.closest(".day-card");
  const resultEl = dayCard.querySelector(".tryon-result");
  const itemIds = JSON.parse(btn.dataset.items || "[]");
  const label = btn.dataset.label || "";

  // No photo yet (and not the private demo link): ask for one, then continue automatically.
  if (!state.bodyPhotoFile && !IS_DEMO_MODE) {
    pendingTryOnRetryBtn = btn;
    resultEl.hidden = false;
    resultEl.innerHTML = `<div class="tryon-meta">Choose a full-body photo of you. It's remembered on this device only, never saved on our server.</div>`;
    bodyPhotoInputEl.click();
    return;
  }

  btn.disabled = true;
  const origText = btn.textContent;
  // "Before" = the photo already in browser memory (never uploaded anywhere new, never stored).
  // Private demo link with no photo picked: the server dresses the default full-body photo.
  const beforeUrl = state.bodyPhotoFile
    ? URL.createObjectURL(state.bodyPhotoFile)
    : IS_DEMO_MODE ? "/api/tryon/default-photo?demo=kaki" : null;
  btn.textContent = "Dressing you… ~15s";
  resultEl.hidden = false;
  resultEl.innerHTML = `<div class="tryon-meta">Dressing you… ~15s (Nano Banana 2.1)</div>`;

  try {
    const fd = new FormData();
    if (state.bodyPhotoFile) {
      fd.append("body_photo", state.bodyPhotoFile);
    }
    if (IS_DEMO_MODE) {
      fd.append("demo", "1");
    }
    fd.append("item_ids", JSON.stringify(itemIds));

    const res = await fetch("/api/tryon", { method: "POST", body: fd });
    if (!res.ok) {
      let msg = await res.text();
      try { msg = JSON.parse(msg).detail || msg; } catch {}
      throw new Error(msg);
    }
    const data = await res.json();

    const cachedTag = data.cached
      ? `<span class="cached-pill">cached</span>`
      : `<span>${data.timing ? (data.timing.latency_ms / 1000).toFixed(1) + "s" : ""}</span>`;
    const showBefore = beforeUrl && !data.cached;
    resultEl.innerHTML = `
      ${showBefore
        ? `<div class="tryon-compare">
             <figure><img src="${beforeUrl}" alt="Before: your photo" /><figcaption>Before</figcaption></figure>
             <figure><img src="${data.image_data_url}" alt="After: wearing the planned outfit" /><figcaption>After</figcaption></figure>
           </div>`
        : `<img src="${data.image_data_url}" alt="Virtual Try-On result" />`}
      <div class="tryon-meta">
        <span>Nano Banana 2.1 Try-On ${cachedTag}</span>
        ${data.cached ? "" : `<button type="button" class="link-btn btn-save-cache">Save as demo fallback</button>`}
      </div>
    `;
    const saveBtn = resultEl.querySelector(".btn-save-cache");
    if (saveBtn) {
      saveBtn.addEventListener("click", async () => {
        saveBtn.disabled = true;
        saveBtn.textContent = "Saving…";
        try {
          const r = await fetch("/api/tryon/cache", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              image_data_url: data.image_data_url,
              item_ids: itemIds,
              label,
            }),
          });
          if (!r.ok) throw new Error(await r.text());
          saveBtn.textContent = "Saved fallback";
        } catch {
          saveBtn.textContent = "Save failed";
          saveBtn.disabled = false;
        }
      });
    }
    // Bring the whole day (outfit + try-on) into view, not the bottom of the chat
    // (scroll inside the chat only, so the sticky header never covers it)
    const log = dayCard.closest(".chat-log");
    if (!chatScrollsInside()) {
      dayCard.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (log) {
      const top = dayCard.getBoundingClientRect().top - log.getBoundingClientRect().top + log.scrollTop - 8;
      log.scrollTo({ top, behavior: "smooth" });
    }
  } catch (err) {
    resultEl.innerHTML = `<div class="gap-banner">Try-on failed: ${escapeHtml(err.message)}</div>`;
  } finally {
    btn.disabled = false;
    btn.textContent = origText;
  }
}

/* --- MY TRY-ON PHOTO: kept on this device only (IndexedDB), never on the server --- */
const PHOTO_DB = "closet-kaki";
const PHOTO_KEY = "body-photo";

function photoStore(mode) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(PHOTO_DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("photos");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result.transaction("photos", mode).objectStore("photos"));
  });
}

async function saveBodyPhoto(file) {
  try {
    const store = await photoStore("readwrite");
    store.put(file, PHOTO_KEY);
  } catch (err) {
    console.warn("Could not remember the photo on this device:", err);
  }
}

async function loadBodyPhoto() {
  try {
    const store = await photoStore("readonly");
    const req = store.get(PHOTO_KEY);
    req.onsuccess = () => {
      if (req.result && !state.bodyPhotoFile) {
        state.bodyPhotoFile = req.result;
        document.querySelectorAll(".btn-change-photo").forEach((b) => (b.textContent = "Change photo"));
      }
    };
  } catch {
    /* private browsing or storage blocked: user just uploads per visit */
  }
}

async function forgetBodyPhoto() {
  state.bodyPhotoFile = null;
  try {
    const store = await photoStore("readwrite");
    store.delete(PHOTO_KEY);
  } catch {}
  document.querySelectorAll(".btn-change-photo").forEach((b) => (b.textContent = "Use my own photo"));
  document.querySelectorAll(".btn-forget-photo").forEach((b) => (b.hidden = true));
}

loadBodyPhoto();

bodyPhotoInputEl.addEventListener("change", () => {
  const file = bodyPhotoInputEl.files && bodyPhotoInputEl.files[0];
  if (!file) return;
  bodyPhotoInputEl.value = ""; // so picking the same file again still fires
  state.bodyPhotoFile = file;
  saveBodyPhoto(file);
  document.querySelectorAll(".btn-forget-photo").forEach((b) => (b.hidden = false));
  document.querySelectorAll(".btn-change-photo").forEach((b) => (b.textContent = "Change photo"));
  if (pendingTryOnRetryBtn) {
    const btn = pendingTryOnRetryBtn;
    pendingTryOnRetryBtn = null;
    handleTryOnClick(btn);
  }
});

async function sendChat(messageText, { allowClientCache = true, autoTryOnPhoto = null } = {}) {
  if (state.busy) return;
  const msg = (messageText ?? chatInputEl.value).trim();
  const imgB64 = state.pendingPhotoB64;
  if (!msg && !imgB64) return;

  chatInputEl.value = "";
  state.pendingPhotoB64 = null;
  photoPreviewBar.hidden = true;
  photoInputEl.value = "";

  const userDisplay = msg || "📷 Photo attached";
  appendMessage("user", escapeHtml(userDisplay));
  recordChatEntry({ role: "user", text: userDisplay });

  // Instant <50ms render for preloaded demo chips (syncs session in background)
  const hit = allowClientCache && !imgB64 ? state.cachedPlans[normKey(msg)] : null;
  if (hit) {
    const cachedCopy = { ...hit, cached: true };
    const firstDay = (cachedCopy.plan?.days || [])[0];
    const firstNames = (firstDay?.item_details || []).map((i) => `${i.colour_main} ${i.subtype}`.trim()).filter(Boolean);
    const outfitStr = firstNames.length ? `your ${firstNames.join(", ")}` : "this combo from your closet";
    const loc = cachedCopy.context?.location || "Singapore";
    const reply =
      (cachedCopy.plan?.days || []).length > 1
        ? `I planned ${cachedCopy.plan.days.length} cute looks for ${loc} — starting Day 1 with ${outfitStr}! Critics gave it ${cachedCopy.critics?.overall || "-"}/10.`
        : `For ${loc}, I'd totally go with ${outfitStr}! Critics gave it ${cachedCopy.critics?.overall || "-"}/10.`;
    const msgEl = appendMessage("stylist", escapeHtml(reply));
    const cardEl = renderPlanCard(cachedCopy, cachedCopy.timings);
    msgEl.appendChild(cardEl);
    recordChatEntry({ role: "stylist", text: reply, planData: cachedCopy, timings: cachedCopy.timings });
    scrollChat();
    if (autoTryOnPhoto) {
      state.bodyPhotoFile = autoTryOnPhoto;
      const firstBtn = cardEl.querySelector(".btn-tryon");
      if (firstBtn) handleTryOnClick(firstBtn);
    }
    // Sync session memory in background so follow-up swaps work seamlessly
    fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: state.sessionId, message: msg }),
    }).catch(() => {});
    return;
  }

  const loadingMsg = appendMessage("stylist", "");
  const stopTimer = startProgressTimer(loadingMsg.querySelector(".bubble"), [
    "Weather Scout",
    "Outfit Planner",
    "Rule Checker",
    "Critics",
    "Fixer",
  ]);
  setBusy(true);

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        session_id: state.sessionId,
        message: msg,
        image_base64: imgB64,
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    const data = await res.json();
    stopTimer();
    loadingMsg.querySelector(".bubble").innerHTML = escapeHtml(data.reply);
    loadingMsg.querySelector(".bubble").insertAdjacentHTML("afterend", modelChipsHtml(data.timings));

    let firstTryOnBtn = null;
    let savedPlanData = null;
    for (const card of data.cards || []) {
      if (card.type === "plan") {
        savedPlanData = card.data;
        const cardEl = renderPlanCard(card.data, data.timings);
        loadingMsg.appendChild(cardEl);
        if (!firstTryOnBtn) firstTryOnBtn = cardEl.querySelector(".btn-tryon");
      } else if (card.type === "wearing") {
        loadingMsg.appendChild(renderWearingCard(card.data));
      } else if (card.type === "new_item") {
        state.items.push(card.data);
        updateCounts();
        renderWardrobe();
        const note = document.createElement("div");
        note.className = "context-bar";
        note.textContent = `Added ${card.data.description} (${(card.data.buckets || []).join(", ")})`;
        loadingMsg.appendChild(note);
      } else if (card.type === "wardrobe") {
        const note = document.createElement("div");
        note.className = "context-bar";
        note.textContent = `Showing ${card.data.count} items in "${card.data.bucket}" below.`;
        loadingMsg.appendChild(note);
      }
    }
    recordChatEntry({ role: "stylist", text: data.reply, planData: savedPlanData, timings: data.timings });
    scrollChat();
    if (autoTryOnPhoto && firstTryOnBtn) {
      state.bodyPhotoFile = autoTryOnPhoto;
      setBusy(false);
      handleTryOnClick(firstTryOnBtn);
      return;
    }
  } catch (err) {
    stopTimer();
    loadingMsg.querySelector(".bubble").innerHTML = `<strong>Error:</strong> ${escapeHtml(err.message)}`;
  } finally {
    setBusy(false);
  }
}

chatFormEl.addEventListener("submit", (e) => {
  e.preventDefault();
  sendChat();
});

// Today's Outfit runs LIVE Gemini 4 (with cached server fallback if live errors)
todayBtn.addEventListener("click", () => {
  sendChat("What should I wear today in Singapore for a normal workday with cold office aircon?", {
    allowClientCache: false,
  });
});

document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => sendChat(chip.dataset.prompt, { allowClientCache: true }));
});

photoInputEl.addEventListener("change", () => {
  const file = photoInputEl.files && photoInputEl.files[0];
  if (!file) return;
  attachChatImageFile(file);
});

function attachChatImageFile(file, label) {
  const reader = new FileReader();
  reader.onload = () => {
    state.pendingPhotoB64 = reader.result;
    photoPreviewName.innerHTML = `<img src="${reader.result}" alt="Preview" style="width:40px;height:40px;object-fit:cover;border-radius:6px;vertical-align:middle;margin-right:6px;" /> Attached: ${escapeHtml(label || file.name || "pasted screenshot")}`;
    photoPreviewBar.hidden = false;
    chatInputEl.focus();
  };
  reader.readAsDataURL(file);
}

document.addEventListener("paste", (e) => {
  const cd = e.clipboardData || window.clipboardData;
  if (!cd) return;
  // 1. Check clipboardData.files (Windows Snipping Tool / screenshots)
  if (cd.files && cd.files.length > 0) {
    for (const file of cd.files) {
      if (file.type && file.type.startsWith("image/")) {
        e.preventDefault();
        attachChatImageFile(file, file.name || "pasted-screenshot.png");
        return;
      }
    }
  }
  // 2. Fallback: check clipboardData.items
  if (cd.items && cd.items.length > 0) {
    for (const item of cd.items) {
      if (item.type && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          attachChatImageFile(file, "pasted-screenshot.png");
          return;
        }
      }
    }
  }
});

photoClearBtn.addEventListener("click", () => {
  state.pendingPhotoB64 = null;
  photoInputEl.value = "";
  photoPreviewBar.hidden = true;
});

/* --- WHAT AM I WEARING? (LIVE WEBCAM + UPLOAD FALLBACK) --- */
function renderWearingCard(data) {
  const matched = data.matched || [];
  const checks = data.checks || [];
  const critics = (data.critics && data.critics.critics) || [];
  const timings = data.timings || [];

  const matchedHtml = matched.length
    ? matched
        .map(
          (m) => `
          <div class="mini-item" title="${escapeHtml(m.evidence || "")}">
            <img src="${escapeHtml(m.thumb_url)}" alt="${escapeHtml(m.label)}" decoding="async" />
            <span>${escapeHtml(m.label)}</span>
            <span><strong>${Math.round((m.confidence || 0) * 100)}%</strong> match</span>
          </div>`
        )
        .join("")
    : `<span class="day-why">No exact wardrobe matches above 60% confidence.</span>`;

  const notInHtml =
    (data.not_in_wardrobe || []).length > 0
      ? `<div class="day-why">Also visible (not in closet): ${escapeHtml(data.not_in_wardrobe.join(", "))}</div>`
      : "";

  const layerHtml = data.suggested_layer
    ? `<div class="wearing-layer-box">
         <img src="${escapeHtml(data.suggested_layer.thumb_url)}" alt="${escapeHtml(data.suggested_layer.label)}" decoding="async" />
         <div>
           <div><strong>Aircon Layer Suggestion</strong></div>
           <div>Add your <strong>${escapeHtml(data.suggested_layer.label)}</strong></div>
         </div>
       </div>`
    : "";

  const traceSteps = traceStepsHtml(timings);

  const card = document.createElement("div");
  card.className = "plan-card-wrap";
  card.innerHTML = `
    <p class="wearing-headline">${escapeHtml(data.summary)}</p>
    ${modelChipsHtml(timings)}
    <div class="wearing-row">
      <div class="day-thumbs">${matchedHtml}</div>
      ${layerHtml}
    </div>
    ${notInHtml}
    ${
      critics.length
        ? `<div>
             <div class="critics-header-row">
               <h5 class="panel-title">Live Fashion Critics · ${data.critics ? data.critics.overall : "-"}/10</h5>
               <button type="button" class="btn-hear-critics">🔊 Hear the critics</button>
             </div>
             <div class="critics-audio-wrap" hidden></div>
             <div class="critics-grid">${renderCriticsHtml(critics)}</div>
           </div>`
        : ""
    }
    <div>
      <h5 class="panel-title">Rule Checker</h5>
      <div class="checks-list">${renderChecksHtml(checks)}</div>
    </div>
    <details class="trace-details">
      <summary>How Gemini helped (${((data.total_ms || 0) / 1000).toFixed(1)}s)</summary>
      <ol class="trace-list">${traceSteps}</ol>
    </details>
  `;
  const hearBtn = card.querySelector(".btn-hear-critics");
  if (hearBtn) {
    hearBtn.addEventListener("click", () => handleHearCritics(hearBtn, critics));
  }
  return card;
}

/* --- UNIFIED LIVE STYLIST (CAMERA + VOICE -> AUTO DRESS ME UP) --- */
function captureCameraBlob() {
  return new Promise((resolve) => {
    if (!cameraStream || !cameraVideoEl.videoWidth) {
      resolve(null);
      return;
    }
    cameraCanvasEl.width = cameraVideoEl.videoWidth;
    cameraCanvasEl.height = cameraVideoEl.videoHeight;
    cameraCanvasEl.getContext("2d").drawImage(cameraVideoEl, 0, 0);
    cameraCanvasEl.toBlob((blob) => resolve(blob), "image/jpeg", 0.9);
  });
}

function resetLiveTalkUI() {
  if (recordTimerId) {
    clearInterval(recordTimerId);
    recordTimerId = null;
  }
  if (meterRafId) {
    cancelAnimationFrame(meterRafId);
    meterRafId = null;
  }
  if (audioCtx) {
    try { audioCtx.close(); } catch {}
    audioCtx = null;
  }
  if (liveRecognition) {
    try { liveRecognition.onend = null; liveRecognition.stop(); } catch {}
    liveRecognition = null;
  }
  liveTranscriptText = "";
  if (micMeterEl) micMeterEl.hidden = true;
  if (micLevelEl) micLevelEl.style.width = "8%";
  if (liveTalkBtn) {
    liveTalkBtn.disabled = false;
    liveTalkBtn.classList.remove("recording");
    liveTalkBtn.textContent = "🎙️ Talk & Dress Me";
  }
  if (cameraAskBtn) {
    cameraAskBtn.disabled = false;
    cameraAskBtn.classList.remove("recording");
    cameraAskBtn.textContent = "🎙️ Ask About This Photo";
  }
  if (liveVoiceStatusEl) {
    liveVoiceStatusEl.innerHTML = `Tap <strong>Talk &amp; Dress Me</strong> and ask e.g. <em>"What should I wear today for a date?"</em>`;
  }
}

function startMicMeter(stream) {
  if (!micMeterEl || !micLevelEl) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    audioCtx = new AudioCtx();
    const src = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);
    const dataArr = new Uint8Array(analyser.frequencyBinCount);
    micMeterEl.hidden = false;
    const tick = () => {
      analyser.getByteFrequencyData(dataArr);
      let sum = 0;
      for (let i = 0; i < dataArr.length; i++) sum += dataArr[i];
      const avg = sum / dataArr.length;
      const pct = Math.min(100, Math.max(8, Math.round((avg / 90) * 100)));
      micLevelEl.style.width = `${pct}%`;
      meterRafId = requestAnimationFrame(tick);
    };
    tick();
  } catch {}
}

async function finishLiveTalkWithText(text, snappedBlob) {
  resetLiveTalkUI();
  stopCamera();
  const clean = (text || "").trim();
  if (!clean) {
    appendMessage("stylist", "I didn't catch that — tap <strong>Live Stylist</strong> and speak clearly after the red button appears.");
    return;
  }
  const photoFile = snappedBlob ? new File([snappedBlob], "live-mirror.jpg", { type: "image/jpeg" }) : null;
  sendChat(clean, { allowClientCache: false, autoTryOnPhoto: photoFile });
}

async function startMediaRecorderTalk() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    resetLiveTalkUI();
    cameraErrorEl.hidden = false;
    cameraErrorEl.textContent = "Microphone is not available in this browser.";
    return;
  }
  liveTalkBtn.disabled = true;
  liveTalkBtn.textContent = "⏳ Opening mic…";
  liveVoiceStatusEl.innerHTML = "<strong>Requesting mic…</strong> Click Allow if prompted.";
  try {
    const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioChunks = [];
    const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
    const pickedMime = candidates.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) || "";
    mediaRecorder = pickedMime ? new MediaRecorder(audioStream, { mimeType: pickedMime }) : new MediaRecorder(audioStream);
    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) audioChunks.push(e.data);
    };
    mediaRecorder.onstop = async () => {
      audioStream.getTracks().forEach((t) => t.stop());
      const snappedBlob = await captureCameraBlob();
      const finalMime = mediaRecorder.mimeType || pickedMime || "audio/webm";
      const ext = finalMime.includes("mp4") ? "mp4" : "webm";
      resetLiveTalkUI();
      stopCamera();

      const audioBlob = new Blob(audioChunks, { type: finalMime });
      if (audioBlob.size < 100) {
        appendMessage("stylist", "Audio clip was too short — speak for 1–2 seconds before tapping Stop.");
        return;
      }

      const transMsg = appendMessage("stylist", "<em>Transcribing with Gemini 3.5 Transcribe…</em>");
      setBusy(true);
      try {
        const fd = new FormData();
        fd.append("audio", audioBlob, `voice.${ext}`);
        const res = await fetch("/api/voice/transcribe", { method: "POST", body: fd });
        if (!res.ok) throw new Error(await res.text());
        const data = await res.json();
        const text = (data.transcript || "").trim();
        transMsg.remove();
        setBusy(false);
        if (!text) {
          appendMessage("stylist", "I couldn't catch that — try speaking a bit closer to the mic!");
          return;
        }
        const photoFile = snappedBlob ? new File([snappedBlob], "live-mirror.jpg", { type: "image/jpeg" }) : null;
        sendChat(text, { allowClientCache: false, autoTryOnPhoto: photoFile });
      } catch (err) {
        setBusy(false);
        transMsg.querySelector(".bubble").innerHTML = `<strong>Voice Error:</strong> ${escapeHtml(err.message)}`;
      }
    };

    mediaRecorder.start(250);
    startMicMeter(audioStream);
    liveTalkBtn.disabled = false;
    liveTalkBtn.classList.add("recording");
    const startTs = Date.now();
    liveTalkBtn.textContent = "🔴 Stop & Dress Me (0s)";
    liveVoiceStatusEl.innerHTML = `<strong>● RECORDING — speak now!</strong> Tap the red button when done.`;
    recordTimerId = setInterval(() => {
      const s = Math.floor((Date.now() - startTs) / 1000);
      liveTalkBtn.textContent = `🔴 Stop & Dress Me (${s}s)`;
    }, 1000);
  } catch (err) {
    resetLiveTalkUI();
    cameraErrorEl.hidden = false;
    cameraErrorEl.textContent = `Mic blocked or unavailable (${err.message}). Check browser site permissions.`;
  }
}

if (liveTalkBtn) {
  liveTalkBtn.addEventListener("click", async () => {
    if (state.busy) {
      liveVoiceStatusEl.innerHTML = "Still finishing the previous outfit — wait a second and tap again.";
      return;
    }

    if (mediaRecorder && mediaRecorder.state === "recording") {
      liveTalkBtn.disabled = true;
      liveTalkBtn.textContent = "⏳ Transcribing…";
      mediaRecorder.stop();
      return;
    }

    cameraErrorEl.hidden = true;
    await startMediaRecorderTalk();
  });
}

async function submitWearingPhoto(file, labelName) {
  if (!file || state.busy) return;
  appendMessage("user", `Checking what I'm wearing (${escapeHtml(labelName || file.name || "live camera")})`);
  const loadingMsg = appendMessage("stylist", "");
  const stopTimer = startProgressTimer(loadingMsg.querySelector(".bubble"), [
    "Outfit Scanner",
    "Rule Checker",
    "Critics",
  ]);
  setBusy(true);

  try {
    const fd = new FormData();
    fd.append("photo", file, labelName || "live-camera.jpg");
    const res = await fetch("/api/wearing", { method: "POST", body: fd });
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    stopTimer();
    loadingMsg.querySelector(".bubble").innerHTML = escapeHtml(data.summary);
    loadingMsg.appendChild(renderWearingCard(data));
    recordChatEntry({ role: "stylist", text: data.summary, wearingData: data });
    scrollChat();
  } catch (err) {
    stopTimer();
    loadingMsg.querySelector(".bubble").innerHTML = `<strong>Outfit Scanner Error:</strong> ${escapeHtml(err.message)}`;
  } finally {
    setBusy(false);
  }
}

function clearCameraPreview() {
  pendingCameraBlob = null;
  if (pendingPreviewUrl) {
    URL.revokeObjectURL(pendingPreviewUrl);
    pendingPreviewUrl = null;
  }
  if (cameraPreviewImgEl) {
    cameraPreviewImgEl.src = "";
    cameraPreviewImgEl.hidden = true;
  }
  cameraVideoEl.hidden = false;
  if (cameraLiveActionsEl) cameraLiveActionsEl.hidden = false;
  if (cameraPreviewActionsEl) cameraPreviewActionsEl.hidden = true;
}

function cancelSnapCountdown() {
  if (snapCountdownId) {
    clearInterval(snapCountdownId);
    snapCountdownId = null;
  }
  if (cameraCountdownEl) cameraCountdownEl.hidden = true;
  if (cameraSnapBtn) {
    cameraSnapBtn.disabled = false;
    cameraSnapBtn.textContent = "📸 Judge What I'm Wearing";
  }
}

function stopCamera() {
  cancelSnapCountdown();
  if (mediaRecorder && mediaRecorder.state === "recording") {
    try { mediaRecorder.stop(); } catch {}
  }
  resetLiveTalkUI();
  clearCameraPreview();
  if (cameraStream) {
    cameraStream.getTracks().forEach((t) => t.stop());
    cameraStream = null;
  }
  cameraVideoEl.srcObject = null;
  cameraModalEl.hidden = true;
}

async function startCameraStream() {
  if (cameraStream) {
    cameraStream.getTracks().forEach((t) => t.stop());
    cameraStream = null;
  }
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: cameraFacingMode }, width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false,
    });
    cameraVideoEl.srcObject = cameraStream;
    cameraErrorEl.hidden = true;
    cameraSnapBtn.disabled = false;
  } catch (err) {
    cameraErrorEl.hidden = false;
    cameraErrorEl.textContent = `Camera permission blocked or unavailable (${err.message}). Use 'Upload Photo Instead' below.`;
    cameraSnapBtn.disabled = true;
  }
}

async function openCameraModal() {
  if (state.busy) return;
  cameraErrorEl.hidden = true;
  cameraSnapBtn.disabled = false;
  cameraModalEl.hidden = false;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    cameraErrorEl.hidden = false;
    cameraErrorEl.textContent = "Live camera not available in this browser. Use 'Upload Photo Instead' below.";
    cameraSnapBtn.disabled = true;
    return;
  }

  await startCameraStream();
}

if (cameraFlipBtn) {
  cameraFlipBtn.addEventListener("click", async () => {
    cameraFacingMode = cameraFacingMode === "user" ? "environment" : "user";
    await startCameraStream();
  });
}

wearingBtn.addEventListener("click", openCameraModal);
cameraCloseBtn.addEventListener("click", stopCamera);
cameraModalEl.addEventListener("click", (e) => {
  if (e.target === cameraModalEl) stopCamera();
});

function captureAndPreviewWearing() {
  if (!cameraStream || !cameraVideoEl.videoWidth) return;
  cameraCanvasEl.width = cameraVideoEl.videoWidth;
  cameraCanvasEl.height = cameraVideoEl.videoHeight;
  const ctx = cameraCanvasEl.getContext("2d");
  ctx.drawImage(cameraVideoEl, 0, 0);
  cameraCanvasEl.toBlob(
    (blob) => {
      if (!blob) return;
      clearCameraPreview();
      pendingCameraBlob = blob;
      pendingPreviewUrl = URL.createObjectURL(blob);
      cameraPreviewImgEl.src = pendingPreviewUrl;
      cameraPreviewImgEl.hidden = false;
      cameraVideoEl.hidden = true;
      cameraLiveActionsEl.hidden = true;
      cameraPreviewActionsEl.hidden = false;
      liveVoiceStatusEl.innerHTML = "Happy with this shot? Tap <strong>Use This Photo</strong> or <strong>Retake</strong>.";
    },
    "image/jpeg",
    0.9
  );
}

cameraSnapBtn.addEventListener("click", () => {
  if (!cameraStream || !cameraVideoEl.videoWidth) return;
  if (snapCountdownId) {
    cancelSnapCountdown();
    liveVoiceStatusEl.innerHTML = "Countdown cancelled — tap <strong>Judge What I'm Wearing</strong> when ready.";
    return;
  }
  let secsLeft = 5;
  cameraCountdownEl.textContent = String(secsLeft);
  cameraCountdownEl.hidden = false;
  cameraSnapBtn.textContent = `⏳ Snapping in ${secsLeft}s… (Cancel)`;
  liveVoiceStatusEl.innerHTML = "<strong>Step back!</strong> Taking your full-body photo in 5 seconds…";
  snapCountdownId = setInterval(() => {
    secsLeft -= 1;
    if (secsLeft <= 0) {
      cancelSnapCountdown();
      captureAndPreviewWearing();
    } else {
      cameraCountdownEl.textContent = String(secsLeft);
      cameraSnapBtn.textContent = `⏳ Snapping in ${secsLeft}s… (Cancel)`;
    }
  }, 1000);
});

if (cameraRetakeBtn) {
  cameraRetakeBtn.addEventListener("click", () => {
    clearCameraPreview();
    liveVoiceStatusEl.innerHTML = `Step back slightly so your outfit is visible, then tap <strong>Judge What I'm Wearing</strong>.`;
  });
}

if (cameraUseBtn) {
  cameraUseBtn.addEventListener("click", () => {
    const blob = pendingCameraBlob;
    stopCamera();
    if (blob) submitWearingPhoto(blob, "live-camera.jpg");
  });
}

/* Uniqlo changing-room flow: ask a spoken question about the snapped preview photo */
if (cameraAskBtn) {
  cameraAskBtn.addEventListener("click", async () => {
    if (state.busy || !pendingCameraBlob) return;
    if (mediaRecorder && mediaRecorder.state === "recording") {
      cameraAskBtn.disabled = true;
      cameraAskBtn.textContent = "⏳ Asking stylist…";
      mediaRecorder.stop();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      cameraErrorEl.hidden = false;
      cameraErrorEl.textContent = "Microphone is not available in this browser.";
      return;
    }
    cameraErrorEl.hidden = true;
    cameraAskBtn.disabled = true;
    cameraAskBtn.textContent = "⏳ Opening mic…";
    try {
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const capturedPhotoBlob = pendingCameraBlob;
      audioChunks = [];
      const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
      const pickedMime = candidates.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) || "";
      mediaRecorder = pickedMime ? new MediaRecorder(audioStream, { mimeType: pickedMime }) : new MediaRecorder(audioStream);
      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) audioChunks.push(e.data);
      };
      mediaRecorder.onstop = async () => {
        audioStream.getTracks().forEach((t) => t.stop());
        const finalMime = mediaRecorder.mimeType || pickedMime || "audio/webm";
        const ext = finalMime.includes("mp4") ? "mp4" : "webm";
        resetLiveTalkUI();
        stopCamera();

        const audioBlob = new Blob(audioChunks, { type: finalMime });
        if (audioBlob.size < 100) {
          appendMessage("stylist", "Audio clip was too short — tap <strong>Ask About This Photo</strong> and speak for 1–2 seconds.");
          return;
        }

        const photoDataUrl = await new Promise((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.readAsDataURL(capturedPhotoBlob);
        });

        const transMsg = appendMessage("stylist", "<em>Transcribing your question with Gemini 3.5 Transcribe…</em>");
        setBusy(true);
        try {
          const fd = new FormData();
          fd.append("audio", audioBlob, `voice.${ext}`);
          const res = await fetch("/api/voice/transcribe", { method: "POST", body: fd });
          if (!res.ok) throw new Error(await res.text());
          const data = await res.json();
          const text = (data.transcript || "").trim();
          transMsg.remove();
          setBusy(false);
          if (!text) {
            appendMessage("stylist", "I couldn't catch your question — try speaking a bit closer to the mic!");
            return;
          }
          state.pendingPhotoB64 = photoDataUrl;
          sendChat(text, { allowClientCache: false });
        } catch (err) {
          setBusy(false);
          transMsg.querySelector(".bubble").innerHTML = `<strong>Voice Error:</strong> ${escapeHtml(err.message)}`;
        }
      };

      mediaRecorder.start(250);
      startMicMeter(audioStream);
      cameraAskBtn.disabled = false;
      cameraAskBtn.classList.add("recording");
      const startTs = Date.now();
      cameraAskBtn.textContent = "🔴 Stop & Ask (0s)";
      liveVoiceStatusEl.innerHTML = `<strong>● LISTENING — ask about this outfit!</strong> e.g. <em>"Should I buy this?"</em>`;
      recordTimerId = setInterval(() => {
        const s = Math.floor((Date.now() - startTs) / 1000);
        cameraAskBtn.textContent = `🔴 Stop & Ask (${s}s)`;
      }, 1000);
    } catch (err) {
      resetLiveTalkUI();
      cameraErrorEl.hidden = false;
      cameraErrorEl.textContent = `Mic blocked or unavailable (${err.message}).`;
    }
  });
}

cameraUploadBtn.addEventListener("click", () => {
  stopCamera();
  wearingInputEl.click();
});

wearingInputEl.addEventListener("change", () => {
  const file = wearingInputEl.files && wearingInputEl.files[0];
  wearingInputEl.value = "";
  if (file) submitWearingPhoto(file, file.name);
});

/* --- WARDROBE GRID --- */
function updateCounts() {
  const buckets = ["Travel OOTD", "Daily", "Work"];
  document.getElementById("count-All").textContent = state.items.length;
  for (const bucket of buckets) {
    const el = document.getElementById(`count-${bucket}`);
    if (el) {
      el.textContent = state.items.filter((i) => (i.buckets || []).includes(bucket)).length;
    }
  }
  countBadgeEl.textContent = `${state.items.length} pieces`;
  wardrobeHeadingEl.textContent = `My Wardrobe · ${state.items.length} pieces`;
}

function renderWardrobe() {
  const filtered =
    state.activeBucket === "All"
      ? state.items
      : state.items.filter((i) => (i.buckets || []).includes(state.activeBucket));

  if (!filtered.length) {
    gridEl.innerHTML = "";
    statusEl.hidden = false;
    statusEl.textContent =
      state.items.length === 0
        ? "No tagged wardrobe items yet."
        : `No items tagged in "${state.activeBucket}".`;
    return;
  }

  statusEl.hidden = true;
  gridEl.innerHTML = filtered
    .map((item) => {
      const airconBadge = item.aircon_layer ? `<span class="aircon-pill">Aircon layer</span>` : "";
      const reviewTag = item.needs_review ? `<span class="tag tag-review">Review</span>` : "";
      const bucketTags = (item.buckets || []).map((b) => `<span class="tag">${escapeHtml(b)}</span>`).join("");

      return `
        <article class="item-card" title="${escapeHtml(item.id)} · ${escapeHtml(item.description || "")}">
          <div class="thumb-wrap">
            <img src="${escapeHtml(item.thumb_url)}" alt="${escapeHtml(item.description || item.subtype)}" loading="lazy" decoding="async" />
            ${airconBadge}
          </div>
          <div class="item-body">
            <div class="item-title">${escapeHtml(item.colour_main)} ${escapeHtml(item.subtype)}</div>
            <div class="item-tags">
              ${bucketTags}
              ${reviewTag}
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => {
      b.classList.remove("active");
      b.setAttribute("aria-selected", "false");
    });
    btn.classList.add("active");
    btn.setAttribute("aria-selected", "true");
    state.activeBucket = btn.dataset.bucket;
    renderWardrobe();
  });
});

async function loadWardrobe() {
  wardrobeDetailsEl.open = window.innerWidth > 600;
  try {
    const res = await fetch("/api/wardrobe");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.items = data.items || [];
    updateCounts();
    renderWardrobe();
  } catch (err) {
    statusEl.hidden = false;
    statusEl.textContent = `Could not load wardrobe: ${err.message}`;
    countBadgeEl.textContent = "Error loading";
  }

  // Silently preload cached demo chip plans for <50ms click response
  try {
    const cr = await fetch("/api/demo-cache/plans");
    if (cr.ok) {
      const cd = await cr.json();
      state.cachedPlans = cd.plans || {};
    }
  } catch {
    // non-fatal
  }
}

restoreChat();
loadWardrobe();
