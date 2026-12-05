const state = {
  items: [],
  activeBucket: "All",
  sessionId: "sess-" + Math.random().toString(36).slice(2, 10),
  pendingPhotoB64: null,
  bodyPhotoFile: null,
  busy: false,
};

const gridEl = document.getElementById("wardrobe-grid");
const statusEl = document.getElementById("wardrobe-status");
const countBadgeEl = document.getElementById("item-count-badge");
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
const bodyPhotoLabelEl = document.getElementById("body-photo-label");
const bodyPhotoTextEl = document.getElementById("body-photo-text");
const wearingBtn = document.getElementById("wearing-btn");
const wearingInputEl = document.getElementById("wearing-input");
const cameraModalEl = document.getElementById("camera-modal");
const cameraVideoEl = document.getElementById("camera-video");
const cameraCanvasEl = document.getElementById("camera-canvas");
const cameraErrorEl = document.getElementById("camera-error");
const cameraSnapBtn = document.getElementById("camera-snap-btn");
const cameraUploadBtn = document.getElementById("camera-upload-btn");
const cameraCloseBtn = document.getElementById("camera-close-btn");
let cameraStream = null;

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function setBusy(isBusy) {
  state.busy = isBusy;
  chatSendBtn.disabled = isBusy;
  todayBtn.disabled = isBusy;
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

function renderPlanCard(data, timingsOverride) {
  const plan = data.plan || {};
  const ctx = data.context || {};
  const checks = (data.checks || []).filter((c) => c.status !== "skip");
  const critics = (data.critics && data.critics.critics) || [];
  const beforeMap = {};
  if (data.before_critics && data.before_critics.critics) {
    for (const bc of data.before_critics.critics) {
      beforeMap[bc.name] = bc.score;
    }
  }
  const timings = timingsOverride && timingsOverride.length ? timingsOverride : data.timings || [];

  const repairedBadge =
    data.repaired_rounds > 0
      ? `<span class="repaired-badge">🔧 Repaired in ${data.repaired_rounds} round${data.repaired_rounds > 1 ? "s" : ""}</span>`
      : data.cached
      ? `<span class="repaired-badge">⚡ Demo Cache</span>`
      : "";

  const gapsHtml = (plan.gaps || [])
    .map((g) => `<div class="gap-banner">⚠️ Wardrobe Gap: ${escapeHtml(g)}</div>`)
    .join("");

  const daysHtml = (plan.days || [])
    .map((d) => {
      const thumbs = (d.item_details || [])
        .map(
          (it) => `
          <div class="mini-item" title="${escapeHtml(it.colour_main)} ${escapeHtml(it.subtype)} (${escapeHtml(it.id)})">
            <img src="${escapeHtml(it.thumb_url)}" alt="${escapeHtml(it.subtype)}" />
            <span>${escapeHtml(it.colour_main)} ${escapeHtml(it.subtype)}</span>
          </div>`
        )
        .join("");
      const itemIdsAttr = escapeHtml(JSON.stringify(d.items || []));
      return `
        <div class="day-card">
          <div class="day-head">
            <h4>${escapeHtml(d.label)}</h4>
            <span class="occasion-pill">${escapeHtml(d.occasion)}</span>
          </div>
          <div class="day-thumbs">${thumbs}</div>
          <p class="day-why">${escapeHtml(d.why)}</p>
          <div class="day-actions">
            <button type="button" class="btn-tryon" data-items="${itemIdsAttr}" data-label="${escapeHtml(d.label)}">✨ Try on</button>
          </div>
          <div class="tryon-result" hidden></div>
        </div>`;
    })
    .join("");

  const packingHtml =
    (plan.packing_details || []).length > 0
      ? `<div class="packing-strip">
           <h5>🧳 Minimal Packing List (${plan.packing_details.length} owned items)</h5>
           <div class="day-thumbs">
             ${plan.packing_details
               .map(
                 (it) => `
               <div class="mini-item">
                 <img src="${escapeHtml(it.thumb_url)}" alt="${escapeHtml(it.subtype)}" />
                 <span>${escapeHtml(it.subtype)}</span>
               </div>`
               )
               .join("")}
           </div>
         </div>`
      : "";

  const checksHtml = checks
    .map((c) => {
      const icon = c.status === "pass" ? "✅" : c.status === "fixed" ? "🔧" : "❌";
      const cls = c.status === "pass" ? "check-pass" : c.status === "fixed" ? "check-fixed" : "check-fail";
      return `<span class="check-pill ${cls}" title="${escapeHtml(c.detail)}">${icon} ${escapeHtml(c.name)}</span>`;
    })
    .join("");

  const criticsHtml = critics
    .map((c) => {
      const prev = beforeMap[c.name];
      const improved = prev !== undefined && prev !== c.score;
      const scoreText = improved ? `${prev} → ${c.score}/10` : `${c.score}/10`;
      const scoreCls = improved ? "score-improved" : c.score < 6 ? "score-low" : "";
      const swapHtml =
        c.suggestion && c.suggestion.toLowerCase() !== "none"
          ? `<p class="critic-swap">💡 Swap idea: ${escapeHtml(c.suggestion)}</p>`
          : "";
      return `
        <div class="critic-card">
          <div class="critic-top">
            <span>${escapeHtml(c.name)}</span>
            <span class="score-badge ${scoreCls}">${scoreText}</span>
          </div>
          <p class="critic-verdict">${escapeHtml(c.verdict)}</p>
          ${swapHtml}
        </div>`;
    })
    .join("");

  const traceSteps = timings
    .map(
      (t) =>
        `<li><strong>${escapeHtml(t.step)}</strong> — <code>${escapeHtml(t.model)}</code> (${t.latency_ms} ms, ${escapeHtml(t.status)})</li>`
    )
    .join("");

  const traceTitle = timings.map((t) => t.step.split(" (")[0]).filter((v, i, a) => a.indexOf(v) === i).join(" → ");

  const card = document.createElement("div");
  card.className = "plan-card-wrap";
  card.innerHTML = `
    <div class="context-bar">
      <span>🌤️ ${escapeHtml(ctx.location || "Singapore")} (${escapeHtml(ctx.dates || "Today")}): ${ctx.temp_c_min ?? "?"}–${ctx.temp_c_max ?? "?"}°C · Indoor: ${escapeHtml(ctx.indoor || "aircon")} · ${escapeHtml(ctx.rain_chance || "")}</span>
      ${repairedBadge}
    </div>
    ${gapsHtml}
    <div class="days-grid">${daysHtml}</div>
    ${packingHtml}
    <div>
      <h5 class="panel-title">Rule Checker (Deterministic Python)</h5>
      <div class="checks-list">${checksHtml}</div>
    </div>
    <div>
      <h5 class="panel-title">Fashion Critics Panel (Overall: ${data.critics ? data.critics.overall : "-"}/10)</h5>
      <div class="critics-grid">${criticsHtml}</div>
    </div>
    <details class="trace-details">
      <summary>How Gemini helped: ${escapeHtml(traceTitle)}</summary>
      <ol class="trace-list">${traceSteps}</ol>
    </details>
  `;

  card.querySelectorAll(".btn-tryon").forEach((btn) => {
    btn.addEventListener("click", () => handleTryOnClick(btn));
  });

  return card;
}

async function handleTryOnClick(btn) {
  if (!state.bodyPhotoFile) {
    alert("Please upload a full-body photo first using 'Upload Body Photo' above (kept in browser memory only).");
    bodyPhotoInputEl.click();
    return;
  }
  const dayCard = btn.closest(".day-card");
  const resultEl = dayCard.querySelector(".tryon-result");
  const itemIds = JSON.parse(btn.dataset.items || "[]");
  const label = btn.dataset.label || "";

  btn.disabled = true;
  const origText = btn.textContent;
  btn.textContent = "⏳ Dressing you… ~20s";
  resultEl.hidden = false;
  resultEl.innerHTML = `<div class="tryon-meta">Generating virtual try-on with <code>gemini-nano-banana-2.1</code>…</div>`;

  try {
    const fd = new FormData();
    fd.append("body_photo", state.bodyPhotoFile);
    fd.append("item_ids", JSON.stringify(itemIds));

    const res = await fetch("/api/tryon", { method: "POST", body: fd });
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();

    const cachedTag = data.cached ? `<span class="repaired-badge">cached</span>` : `<span>${data.timing ? data.timing.latency_ms + " ms" : ""}</span>`;
    resultEl.innerHTML = `
      <img src="${data.image_data_url}" alt="Virtual Try-On result" />
      <div class="tryon-meta">
        <span>✨ Nano Banana 2.1 Try-On ${cachedTag}</span>
        ${data.cached ? "" : `<button type="button" class="btn-save-cache">💾 Save as demo fallback</button>`}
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
          saveBtn.textContent = "✅ Saved fallback";
        } catch (e) {
          saveBtn.textContent = "❌ Save failed";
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
  bodyPhotoLabelEl.classList.add("ready");
  bodyPhotoTextEl.textContent = `Body Photo Ready (${file.name.slice(0, 18)})`;
});

function renderWearingCard(data) {
  const matched = data.matched || [];
  const checks = (data.checks || []).filter((c) => c.status !== "skip");
  const critics = (data.critics && data.critics.critics) || [];
  const timings = data.timings || [];

  const matchedHtml = matched.length
    ? matched
        .map(
          (m) => `
          <div class="mini-item" title="${escapeHtml(m.evidence || "")}">
            <img src="${escapeHtml(m.thumb_url)}" alt="${escapeHtml(m.label)}" />
            <span>${escapeHtml(m.label)}</span>
            <span><strong>${Math.round((m.confidence || 0) * 100)}%</strong> match</span>
          </div>`
        )
        .join("")
    : `<span class="item-sub">No exact wardrobe matches above 60% confidence.</span>`;

  const notInHtml =
    (data.not_in_wardrobe || []).length > 0
      ? `<div class="item-sub">Also visible (not in tagged closet): ${escapeHtml(data.not_in_wardrobe.join(", "))}</div>`
      : "";

  const layerHtml = data.suggested_layer
    ? `<div class="wearing-layer-box">
         <img src="${escapeHtml(data.suggested_layer.thumb_url)}" alt="${escapeHtml(data.suggested_layer.label)}" />
         <div>
           <div><strong>❄️ Aircon Layer Suggestion</strong></div>
           <div>Add your <strong>${escapeHtml(data.suggested_layer.label)}</strong> (${escapeHtml(data.suggested_layer.id)})</div>
         </div>
       </div>`
    : "";

  const checksHtml = checks
    .map((c) => {
      const icon = c.status === "pass" ? "✅" : c.status === "fixed" ? "🔧" : "❌";
      const cls = c.status === "pass" ? "check-pass" : c.status === "fixed" ? "check-fixed" : "check-fail";
      return `<span class="check-pill ${cls}" title="${escapeHtml(c.detail)}">${icon} ${escapeHtml(c.name)}</span>`;
    })
    .join("");

  const criticsHtml = critics
    .map(
      (c) => `
      <div class="critic-card">
        <div class="critic-top">
          <span>${escapeHtml(c.name)}</span>
          <span class="score-badge ${c.score < 6 ? "score-low" : ""}">${c.score}/10</span>
        </div>
        <p class="critic-verdict">${escapeHtml(c.verdict)}</p>
        ${c.suggestion && c.suggestion.toLowerCase() !== "none" ? `<p class="critic-swap">💡 Swap idea: ${escapeHtml(c.suggestion)}</p>` : ""}
      </div>`
    )
    .join("");

  const traceSteps = timings
    .map(
      (t) =>
        `<li><strong>${escapeHtml(t.step)}</strong> — <code>${escapeHtml(t.model)}</code> (${t.latency_ms} ms, ${escapeHtml(t.status)})</li>`
    )
    .join("");

  const card = document.createElement("div");
  card.className = "plan-card-wrap";
  card.innerHTML = `
    <p class="wearing-headline">📷 ${escapeHtml(data.summary)}</p>
    <div class="wearing-row">
      <div class="day-thumbs">${matchedHtml}</div>
      ${layerHtml}
    </div>
    ${notInHtml}
    <div>
      <h5 class="panel-title">Rule Checker (Deterministic Python)</h5>
      <div class="checks-list">${checksHtml}</div>
    </div>
    ${
      criticsHtml
        ? `<div>
             <h5 class="panel-title">Live Fashion Critics (Overall: ${data.critics ? data.critics.overall : "-"}/10)</h5>
             <div class="critics-grid">${criticsHtml}</div>
           </div>`
        : ""
    }
    <details class="trace-details">
      <summary>How Gemini helped (${data.total_ms || 0} ms total)</summary>
      <ol class="trace-list">${traceSteps}</ol>
    </details>
  `;
  return card;
}

async function submitWearingPhoto(file, labelName) {
  if (!file || state.busy) return;
  appendMessage("user", `📷 Checking what I'm wearing (${escapeHtml(labelName || file.name || "live camera")})…`);
  const loadingMsg = appendMessage(
    "stylist",
    "<em>Outfit Scanner matching against your 6×6 contact sheet → Rule Checker &amp; 3 Critics…</em>"
  );
  setBusy(true);

  try {
    const fd = new FormData();
    fd.append("photo", file, labelName || "live-camera.jpg");
    const res = await fetch("/api/wearing", { method: "POST", body: fd });
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    loadingMsg.querySelector(".bubble").innerHTML = `<strong>Outfit Scanner:</strong> ${escapeHtml(data.summary)}`;
    loadingMsg.appendChild(renderWearingCard(data));
    scrollChat();
  } catch (err) {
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
    cameraErrorEl.textContent = "Live camera API not available in this browser. Use 'Upload Photo Instead' below.";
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

async function sendChat(messageText) {
  if (state.busy) return;
  const msg = (messageText ?? chatInputEl.value).trim();
  const imgB64 = state.pendingPhotoB64;
  if (!msg && !imgB64) return;

  chatInputEl.value = "";
  state.pendingPhotoB64 = null;
  photoPreviewBar.hidden = true;
  photoInputEl.value = "";

  appendMessage("user", escapeHtml(msg || "📷 [Photo attached]"));
  const loadingMsg = appendMessage(
    "stylist",
    "<em>Weather Scout → Outfit Planner → Rule Checker &amp; 3 Critics working…</em>"
  );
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
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`HTTP ${res.status}: ${errBody}`);
    }
    const data = await res.json();
    loadingMsg.querySelector(".bubble").innerHTML = `<strong>Stylist Chat:</strong> ${escapeHtml(data.reply)}`;

    for (const card of data.cards || []) {
      if (card.type === "plan") {
        loadingMsg.appendChild(renderPlanCard(card.data, data.timings));
      } else if (card.type === "new_item") {
        state.items.push(card.data);
        updateCounts();
        renderWardrobe();
        const note = document.createElement("div");
        note.className = "context-bar";
        note.textContent = `✅ Added ${card.data.id}: ${card.data.description} (${(card.data.buckets || []).join(", ")})`;
        loadingMsg.appendChild(note);
      } else if (card.type === "wardrobe") {
        const note = document.createElement("div");
        note.className = "context-bar";
        note.textContent = `👗 Showing ${card.data.count} items in "${card.data.bucket}" below.`;
        loadingMsg.appendChild(note);
      }
    }
    scrollChat();
  } catch (err) {
    loadingMsg.querySelector(".bubble").innerHTML = `<strong>Error:</strong> ${escapeHtml(err.message)}`;
  } finally {
    setBusy(false);
  }
}

chatFormEl.addEventListener("submit", (e) => {
  e.preventDefault();
  sendChat();
});

todayBtn.addEventListener("click", () => {
  sendChat("What should I wear today in Singapore for a normal workday with cold office aircon?");
});

document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => sendChat(chip.dataset.prompt));
});

photoInputEl.addEventListener("change", () => {
  const file = photoInputEl.files && photoInputEl.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    state.pendingPhotoB64 = reader.result;
    photoPreviewName.textContent = `📷 Attached: ${file.name}`;
    photoPreviewBar.hidden = false;
  };
  reader.readAsDataURL(file);
});

photoClearBtn.addEventListener("click", () => {
  state.pendingPhotoB64 = null;
  photoInputEl.value = "";
  photoPreviewBar.hidden = true;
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
  countBadgeEl.textContent = `${state.items.length} tagged items`;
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
      const airconBadge = item.aircon_layer ? `<span class="aircon-pill">❄️ Aircon layer</span>` : "";
      const reviewTag = item.needs_review ? `<span class="tag tag-review">⚠️ Review</span>` : "";
      const bucketTags = (item.buckets || []).map((b) => `<span class="tag">${escapeHtml(b)}</span>`).join("");

      return `
        <article class="item-card">
          <div class="thumb-wrap">
            <img src="${escapeHtml(item.thumb_url)}" alt="${escapeHtml(item.description || item.subtype)}" loading="lazy" />
            <span class="item-id-pill">${escapeHtml(item.id)}</span>
            ${airconBadge}
          </div>
          <div class="item-body">
            <div class="item-title">${escapeHtml(item.colour_main)} ${escapeHtml(item.subtype)}</div>
            <div class="item-sub">${escapeHtml(item.category)} · ${escapeHtml(item.formality)} · ${escapeHtml(item.material_guess)}</div>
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
}

loadWardrobe();
