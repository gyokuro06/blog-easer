import { escapeAttr, escapeHtml } from "./draft.js";

const memoList = document.getElementById("memoList");
const articleList = document.getElementById("articleList");

const response = await fetch("/api/catalog");
if (response.status === 401) location.href = "/login";
const data = await response.json();
const items = data.items || [];

render(
  memoList,
  items.filter((item) => item.kind === "memo"),
  (item) => `/materials?title=${encodeURIComponent(item.title)}`,
  (item) => (item.usedIn?.length ? `${item.usedIn.length}件の記事で使用` : "まだ記事に使っていません"),
);
render(
  articleList,
  items.filter((item) => item.kind === "article"),
  (item) => `/articles?title=${encodeURIComponent(item.title)}`,
  (item) => (item.tags?.length ? item.tags.join(", ") : "タグなし"),
);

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
