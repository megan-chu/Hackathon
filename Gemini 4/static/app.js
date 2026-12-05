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
const cameraCanvasEl = document.getElementById("camera-canvas");
const cameraErrorEl = document.getElementById("camera-error");
const cameraSnapBtn = document.getElementById("camera-snap-btn");
const cameraUploadBtn = document.getElementById("camera-upload-btn");
const cameraCloseBtn = document.getElementById("camera-close-btn");
const micBtn = document.getElementById("mic-btn");

let cameraStream = null;
let pendingTryOnRetryBtn = null;
let mediaRecorder = null;
let audioChunks = [];

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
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

function scrollChat() {
  chatLogEl.scrollTop = chatLogEl.scrollHeight;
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

  const traceSteps = timings
    .map(
      (t) =>
        `<li><strong>${escapeHtml(t.step)}</strong> — <code>${escapeHtml(t.model)}</code> (${t.latency_ms} ms, ${escapeHtml(t.status)})</li>`
    )
    .join("");

  const traceTitle = timings
    .map((t) => t.step.split(" (")[0])
    .filter((v, i, a) => a.indexOf(v) === i)
    .join(" → ");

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
        <h5 class="panel-title">Fashion Critics · ${data.critics ? data.critics.overall : "-"}/10</h5>
        <button type="button" class="btn-hear-critics">🔊 Hear the critics</button>
      </div>
      <div class="critics-audio-wrap" hidden></div>
      <div class="critics-grid">${renderCriticsHtml(critics, beforeMap)}</div>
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

  card.querySelectorAll(".btn-tryon").forEach((btn) => {
    btn.addEventListener("click", () => handleTryOnClick(btn));
  });
  card.querySelectorAll(".btn-change-photo").forEach((linkBtn) => {
    linkBtn.addEventListener("click", () => {
      pendingTryOnRetryBtn = linkBtn.closest(".day-card").querySelector(".btn-tryon");
      bodyPhotoInputEl.click();
    });
  });
  const hearBtn = card.querySelector(".btn-hear-critics");
  if (hearBtn) {
    hearBtn.addEventListener("click", () => handleHearCritics(hearBtn, critics));
  }

  return card;
}

async function handleHearCritics(btn, critics) {
  if (!critics || !critics.length) return;
  const wrap = btn.closest("div").parentElement.querySelector(".critics-audio-wrap");
  btn.disabled = true;
  const orig = btn.textContent;
  btn.textContent = "🔊 Generating 3 voices…";
  try {
    const res = await fetch("/api/voice/critics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ critics }),
    });
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    wrap.hidden = false;
    wrap.innerHTML = `<audio controls autoplay src="${data.audio_data_url}"></audio>`;
    btn.textContent = "🔊 Replay critics";
  } catch (err) {
    wrap.hidden = false;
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

  btn.disabled = true;
  const origText = btn.textContent;
  // "Before" = the photo already in browser memory (never uploaded anywhere new, never stored).
  const beforeUrl = state.bodyPhotoFile ? URL.createObjectURL(state.bodyPhotoFile) : null;
  btn.textContent = state.bodyPhotoFile ? "Dressing you… ~15s" : "Loading Try-On…";
  resultEl.hidden = false;
  resultEl.innerHTML = `<div class="tryon-meta">${
    state.bodyPhotoFile
      ? "Dressing you… ~15s (Nano Banana 2.1)"
      : "Loading cached demo Try-On…"
  }</div>`;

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
    scrollChat();
  } catch (err) {
    resultEl.innerHTML = `<div class="gap-banner">Try-on failed: ${escapeHtml(err.message)}</div>`;
  } finally {
    btn.disabled = false;
    btn.textContent = origText;
  }
}

bodyPhotoInputEl.addEventListener("change", () => {
  const file = bodyPhotoInputEl.files && bodyPhotoInputEl.files[0];
  if (!file) return;
  state.bodyPhotoFile = file;
  document.querySelectorAll(".btn-change-photo").forEach((b) => (b.textContent = "Change photo"));
  if (pendingTryOnRetryBtn) {
    const btn = pendingTryOnRetryBtn;
    pendingTryOnRetryBtn = null;
    handleTryOnClick(btn);
  }
});

async function sendChat(messageText, { allowClientCache = true } = {}) {
  if (state.busy) return;
  const msg = (messageText ?? chatInputEl.value).trim();
  const imgB64 = state.pendingPhotoB64;
  if (!msg && !imgB64) return;

  chatInputEl.value = "";
  state.pendingPhotoB64 = null;
  photoPreviewBar.hidden = true;
  photoInputEl.value = "";

  appendMessage("user", escapeHtml(msg || "📷 Photo attached"));

  // Instant <50ms render for preloaded demo chips (syncs session in background)
  const hit = allowClientCache && !imgB64 ? state.cachedPlans[normKey(msg)] : null;
  if (hit) {
    const cachedCopy = { ...hit, cached: true };
    const reply = `Here's your verified outfit plan for ${cachedCopy.context?.location || "Singapore"} (overall ${cachedCopy.critics?.overall || "-"}/10).`;
    const msgEl = appendMessage("stylist", escapeHtml(reply));
    msgEl.appendChild(renderPlanCard(cachedCopy, cachedCopy.timings));
    scrollChat();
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

    for (const card of data.cards || []) {
      if (card.type === "plan") {
        loadingMsg.appendChild(renderPlanCard(card.data, data.timings));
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
    scrollChat();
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
  const reader = new FileReader();
  reader.onload = () => {
    state.pendingPhotoB64 = reader.result;
    photoPreviewName.textContent = `Attached: ${file.name}`;
    photoPreviewBar.hidden = false;
  };
  reader.readAsDataURL(file);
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

  const traceSteps = timings
    .map(
      (t) =>
        `<li><strong>${escapeHtml(t.step)}</strong> — <code>${escapeHtml(t.model)}</code> (${t.latency_ms} ms, ${escapeHtml(t.status)})</li>`
    )
    .join("");

  const card = document.createElement("div");
  card.className = "plan-card-wrap";
  card.innerHTML = `
    <p class="wearing-headline">${escapeHtml(data.summary)}</p>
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

/* --- VOICE INPUT (GEMINI 3.5 TRANSCRIBE) --- */
micBtn.addEventListener("click", async () => {
  if (state.busy) return;
  if (mediaRecorder && mediaRecorder.state === "recording") {
    mediaRecorder.stop();
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    alert("Microphone recording is not supported in this browser.");
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioChunks = [];
    const mime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
    mediaRecorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) audioChunks.push(e.data);
    };
    mediaRecorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      micBtn.classList.remove("recording");
      micBtn.textContent = "🎤";
      const blob = new Blob(audioChunks, { type: mediaRecorder.mimeType || "audio/webm" });
      if (!blob.size) return;

      chatInputEl.placeholder = "Transcribing your voice…";
      setBusy(true);
      try {
        const fd = new FormData();
        fd.append("audio", blob, "voice.webm");
        const res = await fetch("/api/voice/transcribe", { method: "POST", body: fd });
        if (!res.ok) throw new Error(await res.text());
        const data = await res.json();
        const text = (data.transcript || "").trim();
        setBusy(false);
        chatInputEl.placeholder = "Where are you going today?";
        if (text) {
          sendChat(text, { allowClientCache: true });
        }
      } catch (err) {
        setBusy(false);
        chatInputEl.placeholder = "Where are you going today?";
        appendMessage("stylist", `<strong>Voice Error:</strong> ${escapeHtml(err.message)}`);
      }
    };
    mediaRecorder.start();
    micBtn.classList.add("recording");
    micBtn.textContent = "⏹";
  } catch (err) {
    appendMessage("stylist", `<strong>Mic Error:</strong> ${escapeHtml(err.message)}`);
  }
});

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
    scrollChat();
  } catch (err) {
    stopTimer();
    loadingMsg.querySelector(".bubble").innerHTML = `<strong>Outfit Scanner Error:</strong> ${escapeHtml(err.message)}`;
  } finally {
    setBusy(false);
  }
}

function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach((t) => t.stop());
    cameraStream = null;
  }
  cameraVideoEl.srcObject = null;
  cameraModalEl.hidden = true;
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

  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false,
    });
    cameraVideoEl.srcObject = cameraStream;
  } catch (err) {
    cameraErrorEl.hidden = false;
    cameraErrorEl.textContent = `Camera permission blocked or unavailable (${err.message}). Use 'Upload Photo Instead' below.`;
    cameraSnapBtn.disabled = true;
  }
}

wearingBtn.addEventListener("click", openCameraModal);
cameraCloseBtn.addEventListener("click", stopCamera);
cameraModalEl.addEventListener("click", (e) => {
  if (e.target === cameraModalEl) stopCamera();
});

cameraSnapBtn.addEventListener("click", () => {
  if (!cameraStream || !cameraVideoEl.videoWidth) return;
  cameraCanvasEl.width = cameraVideoEl.videoWidth;
  cameraCanvasEl.height = cameraVideoEl.videoHeight;
  const ctx = cameraCanvasEl.getContext("2d");
  ctx.drawImage(cameraVideoEl, 0, 0);
  cameraCanvasEl.toBlob(
    (blob) => {
      stopCamera();
      if (blob) submitWearingPhoto(blob, "live-camera.jpg");
    },
    "image/jpeg",
    0.9
  );
});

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

loadWardrobe();
