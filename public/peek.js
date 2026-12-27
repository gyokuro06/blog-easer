import { currentDraftId, escapeAttr, escapeHtml, readDraft, writeDraft } from "./draft.js";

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

let catalog = [];
let recommended = [];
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
  const draft = currentDraft();
  const [catalogResponse, suggestResponse] = await Promise.all([
    fetch("/api/catalog"),
    fetch("/api/suggest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: draft.meta.title || "",
        body: draft.markdown || "",
        tags: draft.meta.tags || [],
      }),
    }),
  ]);
  if (catalogResponse.status === 401 || suggestResponse.status === 401) {
    location.href = "/login";
    return;
  }
  const catalogData = await catalogResponse.json();
  const suggestData = await suggestResponse.json();
  catalog = catalogData.items || [];
  recommended = (suggestData.items || []).filter((item) => item.kind === "memo");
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
  titleEl.textContent = "関連";
  list.hidden = false;
  detail.hidden = true;
  const draft = currentDraft();
  const current = draft.meta.title || "";
  const linked = new Set(draft.meta.links || []);
  const articles = catalog.filter((item) => item.kind === "article" && item.title !== current);
  const linkedArticles = articles.filter((item) => linked.has(item.title));
  const unlinkedArticles = articles.filter((item) => !linked.has(item.title));
  const relatedMemos = uniqueByTitle([
    ...recommended,
    ...catalog.filter((item) => item.kind === "memo" && isRelatedMemo(item.title, draft)),
  ]);
  list.innerHTML = [
    section("リンク済みの記事", linkedArticles, "リンクしている記事はまだありません。"),
    section("推奨メモ", relatedMemos, "近いメモはまだありません。"),
    section("リンクしていない記事", unlinkedArticles, "リンクしていない記事はありません。"),
  ].join("");
  list.querySelectorAll("button[data-title]").forEach((button) => {
    button.addEventListener("click", () => openPage(button.dataset.title));
  });
}

function section(heading, items, empty) {
  const body = items.length
    ? `<ul class="plain-list">${items.map((item) => row(item)).join("")}</ul>`
    : `<p class="hint">${escapeHtml(empty)}</p>`;
  return `<section class="peek-section"><h2>${escapeHtml(heading)}</h2>${body}</section>`;
}

function row(item) {
  const draft = currentDraft();
  const marks = [
    item.kind === "memo" && draft.meta.sources?.includes(item.title) ? "材料" : "",
    draft.meta.links?.includes(item.title) ? "リンク" : "",
    item.kind === "memo" ? item.reason || "" : "",
  ].filter(Boolean);
  return `<li><button type="button" class="ghost" data-title="${escapeAttr(item.title)}">${escapeHtml(item.title)}</button><span>${escapeHtml(marks.join(" · ") || item.excerpt || "")}</span></li>`;
}

function isRelatedMemo(title, draft) {
  return Boolean(draft.meta.sources?.includes(title) || draft.meta.links?.includes(title));
}

function uniqueByTitle(items) {
  const seen = new Set();
  return items.filter((item) => {
    if (!item?.title || seen.has(item.title)) return false;
    seen.add(item.title);
    return true;
  });
}

async function openPage(title) {
  openTitle = title;
  list.hidden = true;
  detail.hidden = false;
  const response = await fetch(`/api/context/${encodeURIComponent(title)}`);
  const page = await response.json();
  if (!response.ok) {
    titleEl.textContent = title;
    viewer.textContent = page.error || "ページを開けませんでした";
    actions.hidden = true;
    return;
  }
  titleEl.textContent = page.title;
  const draft = currentDraft();
  actions.hidden = !draft.id;
  peekContext.textContent = draft.meta.title
    ? page.kind === "article"
      ? `この記事「${draft.meta.title}」との関係です。記事本文は入れません。リンクすると Scrapbox の記事ページで関連ページとしてつなぎます。`
      : `この記事「${draft.meta.title}」との関係です。メモ本文は記事に入りません。材料にすると Scrapbox の記事末尾にリンクが残ります。リンクは、材料とは別に関連ページとしてつなぎます。`
    : "";
  sourceBtn.hidden = page.kind !== "memo";
  sourceBtn.textContent = draft.meta.sources?.includes(title) ? "この記事の材料から外す" : "この記事の材料にする";
  linkBtn.textContent = draft.meta.links?.includes(title) ? "この記事からのリンクを外す" : "この記事からリンクする";
  viewer.innerHTML = `<pre>${escapeHtml(page.body)}</pre>${related("直接つながるページ", page.links1hop)}${related("ひとつ先のページ", page.links2hop)}`;
  viewer.querySelectorAll("button[data-related]").forEach((button) => {
    button.addEventListener("click", () => openPage(button.dataset.related));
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

function currentDraft() {
  return readDraft(currentDraftId());
}

function toggle(key) {
  if (!openTitle) return;
  const draft = currentDraft();
  if (!draft.id) return;
  const set = new Set(draft.meta[key] || []);
  if (set.has(openTitle)) set.delete(openTitle);
  else set.add(openTitle);
  draft.meta[key] = [...set];
  writeDraft(draft);
  window.dispatchEvent(new Event("blog-easer-draft"));
  window.dispatchEvent(new Event("blog-easer-materials"));
  openPage(openTitle);
}
