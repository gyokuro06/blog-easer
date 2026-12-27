export const draftKey = "blog-easer-draft";

export function emptyDraft() {
  return {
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

export function readDraft() {
  try {
    const saved = JSON.parse(localStorage.getItem(draftKey) || "null");
    if (!saved || typeof saved !== "object") return emptyDraft();
    const base = emptyDraft();
    return {
      markdown: typeof saved.markdown === "string" ? saved.markdown : "",
      meta: { ...base.meta, ...(saved.meta || {}) },
    };
  } catch {
    return emptyDraft();
  }
}

export function writeDraft(draft) {
  localStorage.setItem(draftKey, JSON.stringify(draft));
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
