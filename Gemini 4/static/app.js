const state = {
  items: [],
  activeBucket: "All",
};

const gridEl = document.getElementById("wardrobe-grid");
const statusEl = document.getElementById("wardrobe-status");
const countBadgeEl = document.getElementById("item-count-badge");

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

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
        ? "No tagged wardrobe items yet. Run `python scripts/tag_wardrobe.py` to tag your photos."
        : `No items tagged in "${state.activeBucket}".`;
    return;
  }

  statusEl.hidden = true;
  gridEl.innerHTML = filtered
    .map((item) => {
      const airconBadge = item.aircon_layer
        ? `<span class="aircon-pill">❄️ Aircon layer</span>`
        : "";
      const reviewTag = item.needs_review
        ? `<span class="tag tag-review">⚠️ Review</span>`
        : "";
      const bucketTags = (item.buckets || [])
        .map((b) => `<span class="tag">${escapeHtml(b)}</span>`)
        .join("");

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
