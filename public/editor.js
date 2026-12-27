import { emptyDraft, findDraftByTitle, hasDraft, newDraftId, readDraft, writeDraft } from "./draft.js";

const els = {
  title: document.getElementById("title"),
  tags: document.getElementById("tags"),
  markdown: document.getElementById("markdown"),
  preview: document.getElementById("preview"),
  scrapboxPreview: document.getElementById("scrapboxPreview"),
  message: document.getElementById("message"),
  publishLink: document.getElementById("publishLink"),
};

let previewTimer = 0;
let draft = emptyDraft();

init();

async function init() {
  bind();
  const params = new URLSearchParams(location.search);
  if (params.get("new") === "1") startNewDraft();
  else if (params.get("id")) openDraft(params.get("id"));
  else if (params.get("title")) await openSavedArticle(params.get("title"));
  else {
    location.replace("/?tab=article");
    return;
  }
  await refreshPreview();
}

function bind() {
  for (const id of ["title", "tags", "markdown"]) {
    document.getElementById(id).addEventListener("input", () => {
      persist();
      schedulePreview();
    });
  }
  document.querySelectorAll(".pane .tab").forEach((tab) => {
    tab.addEventListener("click", () => switchTab(tab.dataset.tab));
  });
  window.addEventListener("blog-easer-materials", () => {
    refreshPreview().catch(showError);
  });
}

function startNewDraft() {
  draft = { ...emptyDraft(), id: newDraftId() };
  writeDraft(draft);
  fill(draft);
  rememberDraft(draft.id);
}

function openDraft(id) {
  if (!hasDraft(id)) {
    location.replace("/?tab=article");
    return;
  }
  draft = readDraft(id);
  fill(draft);
  rememberDraft(id);
}

async function openSavedArticle(title) {
  const local = findDraftByTitle(title);
  if (local) {
    draft = local;
    fill(draft);
    rememberDraft(draft.id);
    return;
  }
  await loadArticle(title);
}

function fill(saved) {
  draft = saved;
  els.title.value = saved.meta.title || "";
  els.tags.value = (saved.meta.tags || []).join(", ");
  els.markdown.value = saved.markdown || "";
}

function persist() {
  const stored = readDraft(draft.id);
  draft.markdown = els.markdown.value;
  draft.meta = {
    ...stored.meta,
    ...draft.meta,
    title: els.title.value.trim(),
    tags: els.tags.value.split(",").map((item) => item.trim()).filter(Boolean),
    sources: stored.meta.sources || [],
    links: stored.meta.links || [],
  };
  writeDraft(draft);
  window.dispatchEvent(new Event("blog-easer-draft"));
}

function rememberDraft(id) {
  history.replaceState(null, "", `/articles?id=${encodeURIComponent(id)}`);
  if (els.publishLink) els.publishLink.href = `/publish?id=${encodeURIComponent(id)}`;
}

function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    refreshPreview().catch(showError);
  }, 250);
}

async function refreshPreview() {
  if (!els.markdown.value.trim() && !els.title.value.trim()) {
    els.preview.innerHTML = "<p>プレビューがここに出ます。</p>";
    els.scrapboxPreview.textContent = "";
    return;
  }
  persist();
  const response = await fetch("/api/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload()),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "プレビューに失敗しました");
  els.preview.innerHTML = data.html;
  els.scrapboxPreview.textContent = data.scrapboxLines.join("\n");
}

function payload() {
  return {
    markdown: currentMarkdown(),
    meta: {
      ...draft.meta,
      title: els.title.value.trim(),
      tags: els.tags.value.split(",").map((item) => item.trim()).filter(Boolean),
    },
  };
}

function currentMarkdown() {
  const body = els.markdown.value;
  if (body.startsWith("---")) return body;
  const title = els.title.value.trim();
  return title && !body.startsWith("#") ? `# ${title}\n\n${body}` : body;
}

async function loadArticle(title) {
  const response = await fetch(`/api/pages/${encodeURIComponent(title)}`);
  const data = await response.json();
  if (!response.ok) {
    showError(data.error || "読み込みに失敗しました");
    return;
  }
  const preview = await fetch("/api/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ markdown: data.markdown }),
  });
  const parsed = await preview.json();
  const next = { ...emptyDraft(), id: newDraftId(), markdown: data.markdown };
  if (parsed.meta) next.meta = { ...next.meta, ...parsed.meta };
  writeDraft(next);
  fill(next);
  rememberDraft(next.id);
}

function switchTab(name) {
  document.querySelectorAll(".pane .tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.tab === name));
  els.preview.classList.toggle("hidden", name !== "preview");
  els.scrapboxPreview.classList.toggle("hidden", name !== "scrapbox");
}

function showError(error) {
  els.message.textContent = error.message || String(error);
}
