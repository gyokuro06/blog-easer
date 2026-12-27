import { emptyDraft, readDraft, writeDraft } from "./draft.js";

const els = {
  title: document.getElementById("title"),
  tags: document.getElementById("tags"),
  markdown: document.getElementById("markdown"),
  preview: document.getElementById("preview"),
  scrapboxPreview: document.getElementById("scrapboxPreview"),
  message: document.getElementById("message"),
};

let previewTimer = 0;
let draft = readDraft();

init();

async function init() {
  bind();
  const params = new URLSearchParams(location.search);
  const title = params.get("title");
  if (params.get("new") === "1") {
    const blank = emptyDraft();
    writeDraft(blank);
    fill(blank);
    history.replaceState(null, "", "/articles");
    window.dispatchEvent(new Event("blog-easer-draft"));
  } else if (title) await loadArticle(title);
  else fill(draft);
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

function fill(saved) {
  draft = saved;
  els.title.value = saved.meta.title || "";
  els.tags.value = (saved.meta.tags || []).join(", ");
  els.markdown.value = saved.markdown || "";
}

function persist() {
  draft = readDraft();
  draft.markdown = els.markdown.value;
  draft.meta.title = els.title.value.trim();
  draft.meta.tags = els.tags.value.split(",").map((item) => item.trim()).filter(Boolean);
  writeDraft(draft);
  window.dispatchEvent(new Event("blog-easer-draft"));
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
  const current = readDraft();
  return {
    markdown: currentMarkdown(),
    meta: {
      ...current.meta,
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
  const next = readDraft();
  next.markdown = data.markdown;
  if (parsed.meta) next.meta = { ...next.meta, ...parsed.meta };
  writeDraft(next);
  fill(next);
}

function switchTab(name) {
  document.querySelectorAll(".pane .tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.tab === name));
  els.preview.classList.toggle("hidden", name !== "preview");
  els.scrapboxPreview.classList.toggle("hidden", name !== "scrapbox");
}

function showError(error) {
  els.message.textContent = error.message || String(error);
}
