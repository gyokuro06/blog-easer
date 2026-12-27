import { currentDraftId, escapeAttr, escapeHtml, hasDraft, readDraft, writeDraft } from "./draft.js";

const destIds = ["scrapbox", "hatena", "zenn", "qiita", "x"];
const destLabels = {
  scrapbox: "Scrapbox",
  hatena: "はてなブログ",
  zenn: "Zenn",
  qiita: "Qiita",
  x: "X",
};
const els = {
  empty: document.getElementById("empty"),
  form: document.getElementById("form"),
  draftTitle: document.getElementById("draftTitle"),
  draftSummary: document.getElementById("draftSummary"),
  stepLabel: document.getElementById("stepLabel"),
  slug: document.getElementById("slug"),
  emoji: document.getElementById("emoji"),
  draft: document.getElementById("draft"),
  xText: document.getElementById("xText"),
  suggestion: document.getElementById("suggestion"),
  confirmSummary: document.getElementById("confirmSummary"),
  draftHint: document.getElementById("draftHint"),
  backBtn: document.getElementById("backBtn"),
  nextBtn: document.getElementById("nextBtn"),
  saveBtn: document.getElementById("saveBtn"),
  publishBtn: document.getElementById("publishBtn"),
  results: document.getElementById("results"),
  resultList: document.getElementById("resultList"),
};

let destinationsTouched = false;
let draft = readDraft(currentDraftId());
let stepIndex = 0;

init();

async function init() {
  const id = currentDraftId();
  if (!hasDraft(id) || (!draft.meta.title && !draft.markdown.trim())) {
    els.empty.hidden = false;
    els.form.hidden = true;
    return;
  }
  const back = document.getElementById("backToArticle");
  if (back) back.href = `/articles?id=${encodeURIComponent(id)}`;
  fill();
  bind();
  await refreshSuggestion();
  showStep(0);
}

function fill() {
  els.draftTitle.textContent = draft.meta.title || "無題";
  const sources = draft.meta.sources?.length ? draft.meta.sources.join("、") : "なし";
  const links = draft.meta.links?.length ? draft.meta.links.join("、") : "なし";
  els.draftSummary.textContent = `材料: ${sources} / リンク: ${links}`;
  els.slug.value = draft.meta.slug || "";
  els.emoji.value = draft.meta.emoji || "📝";
  els.xText.value = draft.meta.xText || "";
  els.draft.checked = draft.meta.draft !== false;
  for (const dest of destIds) {
    document.getElementById(`dest-${dest}`).checked = (draft.meta.destinations || ["scrapbox"]).includes(dest);
  }
}

function bind() {
  for (const id of ["slug", "emoji", "xText"]) {
    document.getElementById(id).addEventListener("input", persist);
  }
  els.draft.addEventListener("change", () => {
    persist();
    renderConfirm();
  });
  for (const dest of destIds) {
    document.getElementById(`dest-${dest}`).addEventListener("change", () => {
      destinationsTouched = true;
      persist();
    });
  }
  els.backBtn.addEventListener("click", () => showStep(stepIndex - 1));
  els.nextBtn.addEventListener("click", () => showStep(stepIndex + 1));
  els.saveBtn.addEventListener("click", () => submit(false));
  els.publishBtn.addEventListener("click", () => submit(true));
}

function steps() {
  const selected = selectedDestinations();
  const list = ["dest"];
  if (selected.includes("zenn")) list.push("zenn");
  if (selected.includes("x")) list.push("x");
  list.push("confirm");
  return list;
}

function showStep(index) {
  const list = steps();
  stepIndex = Math.max(0, Math.min(index, list.length - 1));
  const current = list[stepIndex];
  document.querySelectorAll(".wizard-step").forEach((step) => {
    step.hidden = step.dataset.step !== current;
  });
  els.stepLabel.textContent = `${stepIndex + 1} / ${list.length}`;
  els.backBtn.hidden = stepIndex === 0;
  els.nextBtn.hidden = current === "confirm";
  els.saveBtn.hidden = current !== "confirm";
  els.publishBtn.hidden = current !== "confirm";
  if (current === "confirm") renderConfirm();
}

function renderConfirm() {
  const selected = selectedDestinations();
  const lines = [`配信先: ${selected.map((dest) => destLabels[dest]).join("、")}`];
  if (selected.includes("zenn")) {
    lines.push(`Zenn slug: ${els.slug.value.trim() || "自動生成"}`);
    lines.push(`絵文字: ${els.emoji.value.trim() || "📝"}`);
  }
  if (selected.includes("x")) {
    lines.push(`X のテキスト: ${els.xText.value.trim() || "タイトルを使う"}`);
  }
  els.confirmSummary.innerHTML = lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("");
  const draftDestinations = selected.filter((dest) => dest === "hatena" || dest === "zenn" || dest === "qiita");
  if (els.draft.checked) {
    const notes = [];
    if (draftDestinations.length) notes.push(`${draftDestinations.map((dest) => destLabels[dest]).join("、")}は下書きとして保存します`);
    if (selected.includes("x")) notes.push("X は投稿しません");
    els.draftHint.textContent = notes.length ? `${notes.join("。")}。` : "Scrapbox に保存します。";
  } else {
    els.draftHint.textContent = selected.some((dest) => dest !== "scrapbox")
      ? "選んだ配信先へ公開します。"
      : "Scrapbox に保存します。";
  }
}

function selectedDestinations() {
  return destIds.filter((dest) => document.getElementById(`dest-${dest}`).checked);
}

function persist() {
  draft.meta.slug = els.slug.value.trim();
  draft.meta.emoji = els.emoji.value.trim() || "📝";
  draft.meta.xText = els.xText.value.trim();
  draft.meta.draft = els.draft.checked;
  draft.meta.destinations = selectedDestinations();
  writeDraft(draft);
}

async function refreshSuggestion() {
  const response = await fetch("/api/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload()),
  });
  const data = await response.json();
  if (!response.ok) return;
  if (!destinationsTouched && !(draft.meta.destinations || []).some((dest) => dest !== "scrapbox")) {
    for (const dest of destIds) {
      if (dest === "scrapbox") continue;
      document.getElementById(`dest-${dest}`).checked = (data.suggested || []).includes(dest);
    }
    persist();
  }
  els.suggestion.textContent = `内容からの候補: ${(data.suggested || []).join(", ") || "なし"}`;
}

function payload() {
  persist();
  return {
    markdown: draft.markdown,
    meta: draft.meta,
  };
}

async function submit(syndicate) {
  els.saveBtn.disabled = true;
  els.publishBtn.disabled = true;
  try {
    const response = await fetch(syndicate ? "/api/publish" : "/api/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload()),
    });
    const data = await response.json();
    if (data.markdown) {
      draft.markdown = data.markdown;
      if (data.meta) draft.meta = { ...draft.meta, ...data.meta };
      writeDraft(draft);
      fill();
      showStep(steps().length - 1);
    }
    renderResults(data);
    if (!response.ok && data.error) throw new Error(data.error);
  } catch (error) {
    els.results.hidden = false;
    els.resultList.innerHTML = `<li class="ng">${escapeHtml(error.message || error)}</li>`;
  } finally {
    els.saveBtn.disabled = false;
    els.publishBtn.disabled = false;
  }
}

function renderResults(data) {
  const items = [data.scrapbox, ...(data.syndications || [])].filter(Boolean);
  els.results.hidden = false;
  els.resultList.innerHTML = items
    .map((item) => {
      const state = !item.ok ? "ng" : item.skipped ? "skip" : "ok";
      const prefix = item.skipped ? "スキップ: " : "";
      const link = item.url
        ? ` <a href="${escapeAttr(item.url)}" target="_blank" rel="noreferrer">${escapeHtml(item.url)}</a>`
        : "";
      return `<li class="${state}"><strong>${escapeHtml(item.destination)}</strong> ${prefix}${escapeHtml(item.message)}${link}</li>`;
    })
    .join("");
}
