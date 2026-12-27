import { escapeAttr, escapeHtml, listDrafts } from "./draft.js";

const memoList = document.getElementById("memoList");
const articleList = document.getElementById("articleList");
const lists = document.getElementById("lists");
const detail = document.getElementById("memoDetail");
const viewer = document.getElementById("viewer");
const readerNote = document.getElementById("readerNote");
const editMemo = document.getElementById("editMemo");
const pageEyebrow = document.getElementById("pageEyebrow");
const pageTitle = document.getElementById("pageTitle");
const writeLink = document.getElementById("writeLink");
const backToList = document.getElementById("backToList");
const memoPanel = document.getElementById("memoPanel");
const articlePanel = document.getElementById("articlePanel");

let openTitle = "";
let listKind = new URLSearchParams(location.search).get("tab") === "article" ? "article" : "memo";
let returnTab = listKind;

const response = await fetch("/api/catalog");
if (response.status === 401) location.href = "/login";
const data = await response.json();
const items = data.items || [];

render(
  memoList,
  items.filter((item) => item.kind === "memo"),
  (item) => `/?memo=${encodeURIComponent(item.title)}`,
  (item) => (item.usedIn?.length ? `${item.usedIn.length}件の記事で使用` : "まだ記事に使っていません"),
);
renderArticles();

document.querySelectorAll(".list-tabs .tab").forEach((tab) => {
  tab.addEventListener("click", () => showTab(tab.dataset.tab));
});
const memo = new URLSearchParams(location.search).get("memo");
showTab(listKind);
if (memo) await openMemo(memo);

function showTab(kind) {
  listKind = kind === "article" ? "article" : "memo";
  memoPanel.hidden = listKind !== "memo";
  articlePanel.hidden = listKind !== "article";
  document.querySelectorAll(".list-tabs .tab").forEach((tab) => {
    const active = tab.dataset.tab === listKind;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  writeLink.href = listKind === "article" ? "/articles?new=1" : "/memos";
  writeLink.textContent = listKind === "article" ? "記事を書く" : "メモを書く";
  backToList.href = listKind === "article" ? "/?tab=article" : "/";
  if (!openTitle && !memo) history.replaceState(null, "", listKind === "article" ? "/?tab=article" : "/");
}

function renderArticles() {
  const articles = items.filter((item) => item.kind === "article");
  const savedTitles = new Set(articles.map((item) => item.title));
  const drafts = listDrafts().filter((draft) => !draft.meta.title || !savedTitles.has(draft.meta.title));
  const rows = [
    ...drafts.map(
      (draft) =>
        `<li><a href="/articles?id=${encodeURIComponent(draft.id)}">${escapeHtml(draft.meta.title || "無題の記事")}</a><span>書きかけ</span></li>`,
    ),
    ...articles.map(
      (item) =>
        `<li><a href="/articles?title=${encodeURIComponent(item.title)}">${escapeHtml(item.title)}</a><span>${escapeHtml(item.tags?.length ? item.tags.join(", ") : "タグなし")}</span></li>`,
    ),
  ];
  articleList.innerHTML = rows.length ? rows.join("") : "<li class=\"hint\">まだありません。</li>";
}

function render(root, items, hrefFor, noteFor) {
  root.innerHTML = items.length
    ? items
        .map(
          (item) =>
            `<li><a href="${escapeAttr(hrefFor(item))}">${escapeHtml(item.title)}</a><span>${escapeHtml(noteFor(item))}</span></li>`,
        )
        .join("")
    : "<li class=\"hint\">まだありません。</li>";
}

async function openMemo(title) {
  openTitle = title;
  lists.hidden = true;
  detail.hidden = false;
  const response = await fetch(`/api/context/${encodeURIComponent(title)}`);
  const page = await response.json();
  if (!response.ok) {
    viewer.textContent = page.error || "メモを開けませんでした";
    return;
  }
  backToList.href = returnTab === "article" ? "/?tab=article" : "/";
  pageEyebrow.textContent = page.kind === "memo" ? "メモ" : "記事";
  pageTitle.textContent = page.title;
  editMemo.href = page.kind === "memo" ? `/memos?title=${encodeURIComponent(page.title)}` : `/articles?title=${encodeURIComponent(page.title)}`;
  editMemo.textContent = page.kind === "memo" ? "このメモを編集" : "この記事を開く";
  readerNote.textContent = page.kind === "memo"
    ? "開いているメモの本文です。記事の本文には入りません。"
    : "開いている記事の本文です。";
  document.title = `${page.title} | blog-easer`;
  viewer.innerHTML = `<pre>${escapeHtml(page.body)}</pre>${related("直接つながるページ", page.links1hop)}${related("ひとつ先のページ", page.links2hop)}`;
  viewer.querySelectorAll("a[data-related]").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      const next = link.dataset.related;
      history.replaceState(null, "", `/?memo=${encodeURIComponent(next)}`);
      openMemo(next);
    });
  });
}

function related(label, pages) {
  if (!pages?.length) return "";
  return `<h3>${label}</h3><ul class="related">${pages
    .map(
      (item) =>
        `<li><a href="/?memo=${encodeURIComponent(item.title)}" data-related="${escapeAttr(item.title)}">${escapeHtml(item.title)}</a><span>${escapeHtml(item.excerpt || "")}</span></li>`,
    )
    .join("")}</ul>`;
}
