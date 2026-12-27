import { escapeAttr, escapeHtml, readDraft, writeDraft } from "./draft.js";

const memoList = document.getElementById("memoList");
const articleList = document.getElementById("articleList");
const lists = document.getElementById("lists");
const detail = document.getElementById("memoDetail");
const viewer = document.getElementById("viewer");
const readerActions = document.getElementById("readerActions");
const sourceBtn = document.getElementById("sourceBtn");
const linkBtn = document.getElementById("linkBtn");
const editMemo = document.getElementById("editMemo");
const pageEyebrow = document.getElementById("pageEyebrow");
const pageTitle = document.getElementById("pageTitle");

let openTitle = "";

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
render(
  articleList,
  items.filter((item) => item.kind === "article"),
  (item) => `/articles?title=${encodeURIComponent(item.title)}`,
  (item) => (item.tags?.length ? item.tags.join(", ") : "タグなし"),
);

sourceBtn.addEventListener("click", () => toggle("sources"));
linkBtn.addEventListener("click", () => toggle("links"));

const memo = new URLSearchParams(location.search).get("memo");
if (memo) await openMemo(memo);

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
    readerActions.hidden = true;
    return;
  }
  pageEyebrow.textContent = page.kind === "memo" ? "メモ" : "ページ";
  pageTitle.textContent = page.title;
  editMemo.href = page.kind === "memo" ? `/memos?title=${encodeURIComponent(page.title)}` : `/articles?title=${encodeURIComponent(page.title)}`;
  editMemo.textContent = page.kind === "memo" ? "このメモを編集" : "この記事を開く";
  const draft = readDraft();
  readerActions.hidden = !draft.meta.title;
  sourceBtn.hidden = page.kind !== "memo";
  sourceBtn.textContent = draft.meta.sources?.includes(title) ? "材料から外す" : "この記事の材料にする";
  linkBtn.textContent = draft.meta.links?.includes(title) ? "リンクを外す" : "リンクする";
  document.title = `${page.title} | blog-easer`;
  viewer.innerHTML = `<pre>${escapeHtml(page.body)}</pre>${related("1 hop", page.links1hop)}${related("2 hop", page.links2hop)}`;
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

function toggle(key) {
  if (!openTitle) return;
  const draft = readDraft();
  const list = new Set(draft.meta[key] || []);
  if (list.has(openTitle)) list.delete(openTitle);
  else list.add(openTitle);
  draft.meta[key] = [...list];
  writeDraft(draft);
  window.dispatchEvent(new Event("blog-easer-draft"));
  openMemo(openTitle);
}
