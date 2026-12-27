export const draftStoreKey = "blog-easer-drafts";
const legacyDraftKey = "blog-easer-draft";

export function emptyDraft() {
  return {
    id: "",
    markdown: "",
    meta: {
      title: "",
      tags: [],
      slug: "",
      emoji: "📝",
      draft: true,
      xText: "",
      destinations: ["scrapbox"],
      sources: [],
      links: [],
    },
  };
}

export function newDraftId() {
  return crypto.randomUUID();
}

export function hasDraft(id) {
  return Boolean(id && readStore()[id]);
}

export function readDraft(id) {
  if (!id) return emptyDraft();
  const saved = readStore()[id];
  if (!saved || typeof saved !== "object") return { ...emptyDraft(), id };
  const base = emptyDraft();
  return {
    id,
    markdown: typeof saved.markdown === "string" ? saved.markdown : "",
    meta: { ...base.meta, ...(saved.meta || {}) },
  };
}

export function writeDraft(draft) {
  if (!draft?.id) return;
  const store = readStore();
  store[draft.id] = {
    markdown: draft.markdown || "",
    meta: draft.meta || emptyDraft().meta,
    updatedAt: new Date().toISOString(),
  };
  localStorage.setItem(draftStoreKey, JSON.stringify(store));
}

export function findDraftByTitle(title) {
  const wanted = String(title || "").trim();
  if (!wanted) return null;
  const matches = listDrafts().filter((draft) => draft.meta.title === wanted);
  return matches[0] || null;
}

export function listDrafts() {
  return Object.entries(readStore())
    .map(([id, saved]) => readDraft(id))
    .filter((draft) => draft.markdown.trim() || draft.meta.title.trim())
    .sort((a, b) => String(readStore()[b.id]?.updatedAt || "").localeCompare(String(readStore()[a.id]?.updatedAt || "")));
}

export function currentDraftId() {
  return new URLSearchParams(location.search).get("id") || "";
}

function readStore() {
  migrateLegacyDraft();
  try {
    const saved = JSON.parse(localStorage.getItem(draftStoreKey) || "null");
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

function migrateLegacyDraft() {
  const legacy = localStorage.getItem(legacyDraftKey);
  if (!legacy) return;
  localStorage.removeItem(legacyDraftKey);
  try {
    const saved = JSON.parse(legacy);
    if (!saved || typeof saved !== "object") return;
    const id = newDraftId();
    const store = JSON.parse(localStorage.getItem(draftStoreKey) || "{}");
    store[id] = {
      markdown: typeof saved.markdown === "string" ? saved.markdown : "",
      meta: { ...emptyDraft().meta, ...(saved.meta || {}) },
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(draftStoreKey, JSON.stringify(store));
  } catch {
    // Ignore a broken leftover draft.
  }
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function escapeAttr(value) {
  return escapeHtml(value);
}
