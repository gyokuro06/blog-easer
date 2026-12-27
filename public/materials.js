import { escapeAttr, escapeHtml, readDraft, writeDraft } from "./draft.js";

const itemList = document.getElementById("itemList");
const viewer = document.getElementById("viewer");
const readerActions = document.getElementById("readerActions");
const sourceBtn = document.getElementById("sourceBtn");
const linkBtn = document.getElementById("linkBtn");
const draftNote = document.getElementById("draftNote");

let kind = "memo";
let items = [];
let openTitle = "";

init();

async function init() {
  const draft = readDraft();
  draftNote.textContent = draft.meta.title
    ? `いまの記事: ${draft.meta.title}。読んだメモは材料にできます。本文は記事に入りません。`
    : "記事をまだ書いていないので、ここでは読むだけです。";
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      kind = tab.dataset.kind;
      document.querySelectorAll(".tab").forEach((item) => item.classList.toggle("active", item === tab));
      renderList();
    });
  });
  sourceBtn.addEventListener("click", () => toggle("sources"));
  linkBtn.addEventListener("click", () => toggle("links"));

  const response = await fetch("/api/catalog");
  if (response.status === 401) location.href = "/login";
  const data = await response.json();
  items = data.items || [];
  renderList();
  const title = new URLSearchParams(location.search).get("title");
  if (title) await openItem(title);
}

function renderList() {
  const visible = items.filter((item) => item.kind === kind);
  itemList.innerHTML = visible.length
    ? visible
        .map((item) => {
          const draft = readDraft();
          const marks = [
            draft.meta.sources?.includes(item.title) ? "材料" : "",
            draft.meta.links?.includes(item.title) ? "リンク" : "",
          ].filter(Boolean);
          return `<li><button type="button" class="ghost" data-title="${escapeAttr(item.title)}">${escapeHtml(item.title)}</button><span>${escapeHtml(marks.join(" · ") || item.excerpt || "")}</span></li>`;
        })
        .join("")
    : "<li class=\"hint\">まだありません。</li>";
  itemList.querySelectorAll("button[data-title]").forEach((button) => {
    button.addEventListener("click", () => openItem(button.dataset.title));
  });
}

async function openItem(title) {
  openTitle = title;
  const response = await fetch(`/api/context/${encodeURIComponent(title)}`);
  const page = await response.json();
  if (!response.ok) {
    viewer.textContent = page.error || "開けませんでした";
    readerActions.hidden = true;
    return;
  }
  const draft = readDraft();
  readerActions.hidden = !draft.meta.title;
  sourceBtn.hidden = page.kind !== "memo";
  sourceBtn.textContent = draft.meta.sources?.includes(title) ? "材料から外す" : "この記事の材料にする";
  linkBtn.textContent = draft.meta.links?.includes(title) ? "リンクを外す" : "リンクする";
  viewer.innerHTML = `<h2>${escapeHtml(page.title)}</h2><pre>${escapeHtml(page.body)}</pre>${related("1 hop", page.links1hop)}${related("2 hop", page.links2hop)}`;
  viewer.querySelectorAll("button[data-related]").forEach((button) => {
    button.addEventListener("click", () => openItem(button.dataset.related));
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
  const list = new Set(draft.meta[key] || []);
  if (list.has(openTitle)) list.delete(openTitle);
  else list.add(openTitle);
  draft.meta[key] = [...list];
  writeDraft(draft);
  window.dispatchEvent(new Event("blog-easer-draft"));
  openItem(openTitle);
  renderList();
}
