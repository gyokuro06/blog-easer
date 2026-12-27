import { escapeAttr, escapeHtml, readDraft, writeDraft } from "./draft.js";

const destIds = ["scrapbox", "hatena", "zenn", "qiita", "x"];
const els = {
  empty: document.getElementById("empty"),
  form: document.getElementById("form"),
  draftTitle: document.getElementById("draftTitle"),
  draftSummary: document.getElementById("draftSummary"),
  slug: document.getElementById("slug"),
  emoji: document.getElementById("emoji"),
  draft: document.getElementById("draft"),
  xText: document.getElementById("xText"),
  suggestion: document.getElementById("suggestion"),
  saveBtn: document.getElementById("saveBtn"),
  publishBtn: document.getElementById("publishBtn"),
  results: document.getElementById("results"),
  resultList: document.getElementById("resultList"),
};

let destinationsTouched = false;
let draft = readDraft();

init();

async function init() {
  if (!draft.meta.title && !draft.markdown.trim()) {
    els.empty.hidden = false;
    els.form.hidden = true;
    return;
  }
  fill();
  bind();
  await refreshSuggestion();
}

function fill() {
  els.draftTitle.textContent = draft.meta.title || "無題";
  const sources = draft.meta.sources?.length ? draft.meta.sources.join("、") : "なし";
  const links = draft.meta.links?.length ? draft.meta.links.join("、") : "なし";
  els.draftSummary.textContent = `材料: ${sources} / リンク: ${links}`;
  els.slug.value = draft.meta.slug || "";
  els.emoji.value = draft.meta.emoji || "📝";
  els.xText.value = draft.meta.xText || "";
  els.draft.checked = draft.meta.draft !== false;
  for (const dest of destIds) {
    document.getElementById(`dest-${dest}`).checked = (draft.meta.destinations || ["scrapbox"]).includes(dest);
  }
}

function bind() {
  for (const id of ["slug", "emoji", "xText"]) {
    document.getElementById(id).addEventListener("input", persist);
  }
  els.draft.addEventListener("change", persist);
  for (const dest of destIds) {
    document.getElementById(`dest-${dest}`).addEventListener("change", () => {
      destinationsTouched = true;
      persist();
    });
  }
  els.saveBtn.addEventListener("click", () => submit(false));
  els.publishBtn.addEventListener("click", () => submit(true));
}

function persist() {
  draft = readDraft();
  draft.meta.slug = els.slug.value.trim();
  draft.meta.emoji = els.emoji.value.trim() || "📝";
  draft.meta.xText = els.xText.value.trim();
  draft.meta.draft = els.draft.checked;
  draft.meta.destinations = destIds.filter((dest) => document.getElementById(`dest-${dest}`).checked);
  writeDraft(draft);
}

async function refreshSuggestion() {
  const response = await fetch("/api/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload()),
  });
  const data = await response.json();
  if (!response.ok) return;
  if (!destinationsTouched && !(draft.meta.destinations || []).some((dest) => dest !== "scrapbox")) {
    for (const dest of destIds) {
      if (dest === "scrapbox") continue;
      document.getElementById(`dest-${dest}`).checked = (data.suggested || []).includes(dest);
    }
    persist();
  }
  els.suggestion.textContent = `内容からの候補: ${(data.suggested || []).join(", ")}`;
}

function payload() {
  persist();
  const current = readDraft();
  return {
    markdown: current.markdown,
    meta: current.meta,
  };
}

async function submit(syndicate) {
  els.saveBtn.disabled = true;
  els.publishBtn.disabled = true;
  try {
    const response = await fetch(syndicate ? "/api/publish" : "/api/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload()),
    });
    const data = await response.json();
    if (data.markdown) {
      draft = readDraft();
      draft.markdown = data.markdown;
      if (data.meta) draft.meta = { ...draft.meta, ...data.meta };
      writeDraft(draft);
      fill();
    }
    renderResults(data);
    if (!response.ok && data.error) throw new Error(data.error);
  } catch (error) {
    els.results.hidden = false;
    els.resultList.innerHTML = `<li class="ng">${escapeHtml(error.message || error)}</li>`;
  } finally {
    els.saveBtn.disabled = false;
    els.publishBtn.disabled = false;
  }
}

function renderResults(data) {
  const items = [data.scrapbox, ...(data.syndications || [])].filter(Boolean);
  els.results.hidden = false;
  els.resultList.innerHTML = items
    .map((item) => {
      const state = !item.ok ? "ng" : item.skipped ? "skip" : "ok";
      const prefix = item.skipped ? "スキップ: " : "";
      const link = item.url
        ? ` <a href="${escapeAttr(item.url)}" target="_blank" rel="noreferrer">${escapeHtml(item.url)}</a>`
        : "";
      return `<li class="${state}"><strong>${escapeHtml(item.destination)}</strong> ${prefix}${escapeHtml(item.message)}${link}</li>`;
    })
    .join("");
}
