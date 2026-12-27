const items = [
  ["/", "一覧"],
  ["/articles", "記事を書く"],
];

const side = document.getElementById("side");
if (side) {
  const path = location.pathname === "/publish" ? "/articles" : location.pathname === "/memos" ? "/" : location.pathname;
  side.innerHTML = `
    <div class="brand">
      <p class="eyebrow">blog-easer</p>
      <strong>書く場所を分ける</strong>
    </div>
    <nav class="side-nav">
      ${items
        .map(([href, label]) => `<a href="${href}" class="${path === href ? "active" : ""}">${label}</a>`)
        .join("")}
    </nav>
    <p class="side-draft" id="sideDraft"></p>
    <p class="status" id="status">接続を確認しています…</p>
  `;
  updateDraftLabel();
  refreshStatus();
}

window.addEventListener("blog-easer-draft", updateDraftLabel);
window.addEventListener("storage", updateDraftLabel);

document.getElementById("menuBtn")?.addEventListener("click", () => {
  const open = document.body.classList.toggle("menu-open");
  document.getElementById("menuBtn").textContent = open ? "閉じる" : "メニュー";
});

document.addEventListener("click", (event) => {
  if (!document.body.classList.contains("menu-open")) return;
  const side = document.getElementById("side");
  const button = document.getElementById("menuBtn");
  if (side?.contains(event.target) || button?.contains(event.target)) return;
  document.body.classList.remove("menu-open");
  if (button) button.textContent = "メニュー";
});

function updateDraftLabel() {
  const draftEl = document.getElementById("sideDraft");
  if (!draftEl) return;
  const draft = readDraftTitle();
  draftEl.textContent = draft ? `編集中: ${draft}` : "編集中の記事はありません";
}

function readDraftTitle() {
  try {
    const saved = JSON.parse(localStorage.getItem("blog-easer-draft") || "null");
    return saved?.meta?.title || "";
  } catch {
    return "";
  }
}

async function refreshStatus() {
  const statusEl = document.getElementById("status");
  if (!statusEl) return;
  const response = await fetch("/api/status");
  if (response.status === 401) {
    location.href = "/login";
    return;
  }
  const status = await response.json();
  statusEl.textContent = status.mock ? "モック動作中" : `Scrapbox: ${status.scrapboxProject}`;
}
