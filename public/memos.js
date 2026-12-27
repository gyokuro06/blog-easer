const els = {
  status: document.getElementById("status"),
  title: document.getElementById("title"),
  tags: document.getElementById("tags"),
  body: document.getElementById("body"),
  candidates: document.getElementById("candidates"),
  memoList: document.getElementById("memoList"),
  usedIn: document.getElementById("usedIn"),
  saveBtn: document.getElementById("saveBtn"),
  message: document.getElementById("message"),
};

let selectedLinks = [];
let suggestTimer = 0;

init();

async function init() {
  bind();
  await refreshStatus();
  await refreshList();
}

function bind() {
  for (const id of ["title", "tags", "body"]) {
    document.getElementById(id).addEventListener("input", scheduleSuggest);
  }
  els.saveBtn.addEventListener("click", saveMemo);
}

async function refreshStatus() {
  const response = await fetch("/api/status");
  if (response.status === 401) {
    location.href = "/login";
    return;
  }
  const status = await response.json();
  els.status.textContent = status.mock
    ? "モック動作中（メモもローカルの Scrapbox 代替に保存します）"
    : `Scrapbox: ${status.scrapboxProject}（検索と 1 hop / 2 hop）`;
}

async function refreshList() {
  const response = await fetch("/api/catalog");
  const data = await response.json();
  const memos = (data.items || []).filter((item) => item.kind === "memo");
  els.memoList.innerHTML = memos.length
    ? memos
        .map((memo) => {
          const used = memo.usedIn?.length ? `使った記事: ${memo.usedIn.join(", ")}` : "まだ記事に使っていません";
          return `<li><button type="button" class="ghost" data-title="${escapeAttr(memo.title)}">${escapeHtml(memo.title)}</button><span>${escapeHtml(used)}</span></li>`;
        })
        .join("")
    : "<li>まだメモはありません。</li>";
  els.memoList.querySelectorAll("button[data-title]").forEach((button) => {
    button.addEventListener("click", () => loadMemo(button.dataset.title));
  });
}

function scheduleSuggest() {
  clearTimeout(suggestTimer);
  suggestTimer = setTimeout(() => {
    refreshCandidates().catch(showMessage);
  }, 250);
}

async function refreshCandidates() {
  const response = await fetch("/api/suggest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: els.title.value.trim(),
      body: els.body.value,
      tags: splitTags(els.tags.value),
    }),
  });
  const data = await response.json();
  renderCandidates(data.items || []);
}

function renderCandidates(items) {
  els.candidates.innerHTML = items.length
    ? items
        .map((item) => {
          const checked = selectedLinks.includes(item.title) ? "checked" : "";
          const kind = item.kind === "memo" ? "メモ" : item.kind === "article" ? "記事" : "ページ";
          const reason = item.reason ? ` <span>${escapeHtml(item.reason)}</span>` : "";
          return `<label><input type="checkbox" data-title="${escapeAttr(item.title)}" ${checked} /> <span>${escapeHtml(item.title)}</span> <span>${kind}</span>${reason}</label>`;
        })
        .join("")
    : "<p class=\"hint\">近いメモや記事はまだありません。</p>";
  els.candidates.querySelectorAll("input[type=checkbox]").forEach((input) => {
    input.addEventListener("change", () => {
      const title = input.dataset.title;
      if (input.checked && !selectedLinks.includes(title)) selectedLinks.push(title);
      if (!input.checked) selectedLinks = selectedLinks.filter((item) => item !== title);
    });
  });
}

async function saveMemo() {
  els.saveBtn.disabled = true;
  try {
    const response = await fetch("/api/memos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: els.title.value.trim(),
        body: els.body.value,
        tags: splitTags(els.tags.value),
        links: selectedLinks,
      }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || data.result?.message || "保存に失敗しました");
    showMessage(data.result?.message || "保存しました");
    if (data.memo) fillMemo(data.memo);
    await refreshList();
  } catch (error) {
    showMessage(error.message || String(error));
  } finally {
    els.saveBtn.disabled = false;
  }
}

async function loadMemo(title) {
  const response = await fetch(`/api/memos/${encodeURIComponent(title)}`);
  const data = await response.json();
  if (!response.ok) {
    showMessage(data.error || "読み込みに失敗しました");
    return;
  }
  fillMemo(data);
  await refreshCandidates();
}

function fillMemo(memo) {
  els.title.value = memo.title || "";
  els.tags.value = (memo.tags || []).join(", ");
  els.body.value = memo.body || "";
  selectedLinks = memo.links || [];
  els.usedIn.textContent = memo.usedIn?.length
    ? `使った記事: ${memo.usedIn.join(", ")}`
    : "まだ記事に使っていません";
}

function splitTags(value) {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function showMessage(message) {
  els.message.textContent = message.message || message;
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
