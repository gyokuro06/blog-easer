const els = {
  status: document.getElementById("status"),
  title: document.getElementById("title"),
  tags: document.getElementById("tags"),
  slug: document.getElementById("slug"),
  emoji: document.getElementById("emoji"),
  draft: document.getElementById("draft"),
  xText: document.getElementById("xText"),
  markdown: document.getElementById("markdown"),
  preview: document.getElementById("preview"),
  scrapboxPreview: document.getElementById("scrapboxPreview"),
  suggestion: document.getElementById("suggestion"),
  saveBtn: document.getElementById("saveBtn"),
  publishBtn: document.getElementById("publishBtn"),
  loadBtn: document.getElementById("loadBtn"),
  results: document.getElementById("results"),
  resultList: document.getElementById("resultList"),
};

const destIds = ["scrapbox", "hatena", "zenn", "qiita", "x"];
let previewTimer = 0;
let destinationsTouched = false;

const draftKey = "blog-easer-draft";

init();

async function init() {
  restoreDraft();
  bind();
  await refreshStatus();
  await refreshPreview();
}

function bind() {
  for (const id of ["title", "tags", "slug", "emoji", "xText", "markdown"]) {
    document.getElementById(id).addEventListener("input", () => {
      persistDraft();
      schedulePreview();
    });
  }
  els.draft.addEventListener("change", persistDraft);
  for (const dest of destIds) {
    document.getElementById(`dest-${dest}`).addEventListener("change", () => {
      destinationsTouched = true;
      persistDraft();
    });
  }
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => switchTab(tab.dataset.tab));
  });
  els.saveBtn.addEventListener("click", () => submit(false));
  els.publishBtn.addEventListener("click", () => submit(true));
  els.loadBtn.addEventListener("click", loadByTitle);
}

async function refreshStatus() {
  const response = await fetch("/api/status");
  if (response.status === 401) {
    location.href = "/login";
    return;
  }
  const status = await response.json();
  const missing = Object.entries(status.integrations)
    .filter(([, ready]) => !ready)
    .map(([name]) => name);
  if (status.mock) {
    els.status.textContent = "モック動作中（認証情報なしで保存と配信を確認できます）";
    return;
  }
  const hub = status.scrapboxConfigured
    ? `Scrapbox: ${status.scrapboxProject}`
    : "Scrapbox未設定（ローカル保管）";
  els.status.textContent = missing.length ? `${hub} / 未設定: ${missing.join(", ")}` : `${hub} / 配信先は設定済み`;
}

function payload() {
  return {
    markdown: currentMarkdown(),
    meta: {
      title: els.title.value.trim(),
      tags: els.tags.value.split(",").map((item) => item.trim()).filter(Boolean),
      slug: els.slug.value.trim(),
      emoji: els.emoji.value.trim() || "📝",
      draft: els.draft.checked,
      xText: els.xText.value.trim(),
      destinations: destIds.filter((dest) => document.getElementById(`dest-${dest}`).checked),
    },
  };
}

function currentMarkdown() {
  const body = els.markdown.value;
  if (body.startsWith("---")) return body;
  const title = els.title.value.trim();
  return title && !body.startsWith("#") ? `# ${title}\n\n${body}` : body;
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
  const response = await fetch("/api/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload()),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "プレビューに失敗しました");
  if (!els.title.value && data.meta.title) els.title.value = data.meta.title;
  els.preview.innerHTML = data.html;
  els.scrapboxPreview.textContent = data.scrapboxLines.join("\n");
  if (!destinationsTouched) applySuggestion(data.suggested);
  els.suggestion.textContent = destinationsTouched
    ? `内容からの候補: ${data.suggested.join(", ")}（配信先は手動で選んでいます）`
    : `内容からの候補: ${data.suggested.join(", ")}`;
}

function applySuggestion(suggested) {
  for (const dest of destIds) {
    if (dest === "scrapbox") continue;
    document.getElementById(`dest-${dest}`).checked = suggested.includes(dest);
  }
}

async function submit(syndicate) {
  setBusy(true);
  try {
    const response = await fetch(syndicate ? "/api/publish" : "/api/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload()),
    });
    const data = await response.json();
    if (data.markdown) els.markdown.value = data.markdown;
    if (data.meta) applyMeta(data.meta);
    persistDraft();
    renderResults(data);
    if (!response.ok && data.error) throw new Error(data.error);
  } catch (error) {
    showError(error);
  } finally {
    setBusy(false);
  }
}

function renderResults(data) {
  const items = [data.scrapbox, ...(data.syndications || [])].filter(Boolean);
  els.results.hidden = false;
  els.resultList.innerHTML = items
    .map((item) => {
      const state = !item.ok ? "ng" : item.skipped ? "skip" : "ok";
      const prefix = item.skipped ? "スキップ: " : "";
      const link = item.url ? ` <a href="${escapeAttr(item.url)}" target="_blank" rel="noreferrer">${escapeHtml(item.url)}</a>` : "";
      return `<li class="${state}"><strong>${escapeHtml(item.destination)}</strong> ${prefix}${escapeHtml(item.message)}${link}</li>`;
    })
    .join("");
}

async function loadByTitle() {
  const title = els.title.value.trim();
  if (!title) {
    showError(new Error("読み込むタイトルを入れてください"));
    return;
  }
  const response = await fetch(`/api/pages/${encodeURIComponent(title)}`);
  const data = await response.json();
  if (!response.ok) {
    showError(new Error(data.error || "読み込みに失敗しました"));
    return;
  }
  els.results.hidden = true;
  els.resultList.innerHTML = "";
  els.markdown.value = data.markdown;
  destinationsTouched = true;
  const preview = await fetch("/api/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ markdown: data.markdown }),
  });
  const parsed = await preview.json();
  if (preview.ok && parsed.meta) applyMeta(parsed.meta);
  persistDraft();
  await refreshPreview();
}

function applyMeta(meta) {
  if (meta.title) els.title.value = meta.title;
  els.tags.value = (meta.tags || []).join(", ");
  els.slug.value = meta.slug || "";
  els.emoji.value = meta.emoji || "📝";
  els.xText.value = meta.xText || "";
  els.draft.checked = meta.draft !== false;
  for (const dest of destIds) {
    document.getElementById(`dest-${dest}`).checked = (meta.destinations || ["scrapbox"]).includes(dest);
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function switchTab(name) {
  document.querySelectorAll(".tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.tab === name));
  els.preview.classList.toggle("hidden", name !== "preview");
  els.scrapboxPreview.classList.toggle("hidden", name !== "scrapbox");
}

function persistDraft() {
  localStorage.setItem(draftKey, JSON.stringify(payload()));
}

function restoreDraft() {
  const raw = localStorage.getItem(draftKey);
  if (!raw) {
    els.markdown.value = "# はじめての記事\n\nScrapbox に保存してから、内容に合わせて配信先を選びます。\n";
    els.title.value = "はじめての記事";
    return;
  }
  try {
    const saved = JSON.parse(raw);
    els.markdown.value = saved.markdown || "";
    els.title.value = saved.meta?.title || "";
    els.tags.value = (saved.meta?.tags || []).join(", ");
    els.slug.value = saved.meta?.slug || "";
    els.emoji.value = saved.meta?.emoji || "📝";
    els.xText.value = saved.meta?.xText || "";
    els.draft.checked = saved.meta?.draft !== false;
    for (const dest of destIds) {
      document.getElementById(`dest-${dest}`).checked = (saved.meta?.destinations || ["scrapbox"]).includes(dest);
    }
    destinationsTouched = true;
  } catch {
    localStorage.removeItem(draftKey);
  }
}

function setBusy(busy) {
  els.saveBtn.disabled = busy;
  els.publishBtn.disabled = busy;
}

function showError(error) {
  els.results.hidden = false;
  els.resultList.innerHTML = `<li class="ng">${error.message || error}</li>`;
}
