import { escapeAttr, escapeHtml, readDraft, writeDraft } from "./draft.js";

const openBtn = document.getElementById("memoPeekBtn");
const closeBtn = document.getElementById("peekClose");
const backBtn = document.getElementById("peekBack");
const backdrop = document.getElementById("peekBackdrop");
const peek = document.getElementById("memoPeek");
const list = document.getElementById("peekList");
const detail = document.getElementById("peekDetail");
const titleEl = document.getElementById("peekTitle");
const viewer = document.getElementById("peekViewer");
const actions = document.getElementById("peekActions");
const sourceBtn = document.getElementById("peekSourceBtn");
const linkBtn = document.getElementById("peekLinkBtn");
const peekContext = document.getElementById("peekContext");

let items = [];
let openTitle = "";

openBtn.addEventListener("click", () => openPeek());
closeBtn.addEventListener("click", closePeek);
backdrop.addEventListener("click", closePeek);
backBtn.addEventListener("click", showList);
sourceBtn.addEventListener("click", () => toggle("sources"));
linkBtn.addEventListener("click", () => toggle("links"));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !peek.hidden) closePeek();
});

async function openPeek() {
  const response = await fetch("/api/catalog");
  if (response.status === 401) {
    location.href = "/login";
    return;
  }
  const data = await response.json();
  items = (data.items || []).filter((item) => item.kind === "memo");
  showList();
  peek.hidden = false;
  backdrop.hidden = false;
  document.body.classList.add("peek-open");
}

function closePeek() {
  peek.hidden = true;
  backdrop.hidden = true;
  document.body.classList.remove("peek-open");
  openBtn.focus();
}

function showList() {
  openTitle = "";
  titleEl.textContent = "メモ";
  list.hidden = false;
  detail.hidden = true;
  list.innerHTML = items.length
    ? items
        .map((item) => {
          const draft = readDraft();
          const marks = [
            draft.meta.sources?.includes(item.title) ? "材料" : "",
            draft.meta.links?.includes(item.title) ? "リンク" : "",
          ].filter(Boolean);
          return `<li><button type="button" class="ghost" data-title="${escapeAttr(item.title)}">${escapeHtml(item.title)}</button><span>${escapeHtml(marks.join(" · ") || item.excerpt || "")}</span></li>`;
        })
        .join("")
    : "<li class=\"hint\">まだメモがありません。</li>";
  list.querySelectorAll("button[data-title]").forEach((button) => {
    button.addEventListener("click", () => openMemo(button.dataset.title));
  });
}

async function openMemo(title) {
  openTitle = title;
  list.hidden = true;
  detail.hidden = false;
  const response = await fetch(`/api/context/${encodeURIComponent(title)}`);
  const page = await response.json();
  if (!response.ok) {
    titleEl.textContent = title;
    viewer.textContent = page.error || "メモを開けませんでした";
    actions.hidden = true;
    return;
  }
  titleEl.textContent = page.title;
  const draft = readDraft();
  actions.hidden = !draft.meta.title;
  peekContext.textContent = draft.meta.title
    ? `いま書いている記事「${draft.meta.title}」との関係です。メモ本文は記事に入りません。材料にすると Scrapbox の記事末尾にリンクが残ります。リンクは、材料とは別に関連ページとしてつなぎます。`
    : "";
  sourceBtn.hidden = page.kind !== "memo";
  sourceBtn.textContent = draft.meta.sources?.includes(title) ? "この記事の材料から外す" : "この記事の材料にする";
  linkBtn.textContent = draft.meta.links?.includes(title) ? "この記事からのリンクを外す" : "この記事からリンクする";
  viewer.innerHTML = `<pre>${escapeHtml(page.body)}</pre>${related("直接つながるページ", page.links1hop)}${related("ひとつ先のページ", page.links2hop)}`;
  viewer.querySelectorAll("button[data-related]").forEach((button) => {
    button.addEventListener("click", () => openMemo(button.dataset.related));
  });
}

function related(label, pages) {
  if (!pages?.length) return "";
  return `<h3>${label}</h3><ul class="related">${pages
    .map(
      (item) =>
        `<li><button type="button" class="ghost" data-related="${escapeAttr(item.title)}">${escapeHtml(item.title)}</button><span>${escapeHtml(item.excerpt || "")}</span></li>`,
    )
    .join("")}</ul>`;
}

function toggle(key) {
  if (!openTitle) return;
  const draft = readDraft();
  const set = new Set(draft.meta[key] || []);
  if (set.has(openTitle)) set.delete(openTitle);
  else set.add(openTitle);
  draft.meta[key] = [...set];
  writeDraft(draft);
  window.dispatchEvent(new Event("blog-easer-draft"));
  window.dispatchEvent(new Event("blog-easer-materials"));
  openMemo(openTitle);
}
