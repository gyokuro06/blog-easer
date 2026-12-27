import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";
import type { CatalogItem, Memo } from "./types.js";

type StoredPage = {
  kind?: "memo" | "article";
  title: string;
  lines: string[];
  markdown: string;
  tags?: string[];
  links?: string[];
  usedIn?: string[];
  updatedAt: string;
};

function safeName(title: string): string {
  return title.replace(/[^\p{L}\p{N}._-]+/gu, "_").slice(0, 80) || "untitled";
}

function fileFor(kind: "memo" | "article", title: string): string {
  const folder = kind === "memo" ? "memos" : "scrapbox";
  return path.join(config.dataDir, folder, `${safeName(title)}.json`);
}

export async function writeLocalPage(
  title: string,
  lines: string[],
  markdown: string,
  extra?: Partial<StoredPage>,
): Promise<{ url: string }> {
  const kind = extra?.kind ?? "article";
  const file = fileFor(kind, title);
  await mkdir(path.dirname(file), { recursive: true });
  const payload: StoredPage = {
    kind,
    title,
    lines,
    markdown,
    tags: extra?.tags ?? [],
    links: extra?.links ?? [],
    usedIn: extra?.usedIn ?? [],
    updatedAt: new Date().toISOString(),
  };
  await writeFile(file, JSON.stringify(payload, null, 2), "utf8");
  return {
    url: kind === "memo" ? `/local/memos/${encodeURIComponent(title)}` : `/local/scrapbox/${encodeURIComponent(title)}`,
  };
}

export async function readLocalPage(
  title: string,
): Promise<{ markdown: string; url: string } | null> {
  const parsed = await readStored("article", title);
  if (!parsed) return null;
  return {
    markdown: parsed.markdown,
    url: `/local/scrapbox/${encodeURIComponent(title)}`,
  };
}

export async function readLocalStoredPage(
  title: string,
): Promise<{ kind: "memo" | "article"; title: string; body: string; links: string[]; url: string } | null> {
  const memo = await readStored("memo", title);
  if (memo) {
    return {
      kind: "memo",
      title: memo.title,
      body: memo.markdown.replace(/^#\s+.+\n+/, "").trimEnd(),
      links: memo.links ?? [],
      url: `/local/memos/${encodeURIComponent(title)}`,
    };
  }
  const article = await readStored("article", title);
  if (!article) return null;
  return {
    kind: "article",
    title: article.title,
    body: article.markdown.replace(/^---[\s\S]*?---/, "").trim(),
    links: article.links ?? [],
    url: `/local/scrapbox/${encodeURIComponent(title)}`,
  };
}

export async function readLocalMemo(title: string): Promise<Memo | null> {
  const parsed = await readStored("memo", title);
  if (!parsed) return null;
  return {
    title: parsed.title,
    body: parsed.markdown.replace(/^#\s+.+\n+/, "").trimEnd(),
    tags: parsed.tags ?? [],
    links: parsed.links ?? [],
    usedIn: parsed.usedIn ?? [],
    updatedAt: parsed.updatedAt,
  };
}

export async function listLocalCatalog(): Promise<CatalogItem[]> {
  const memos = await listFolder("memo");
  const articles = await listFolder("article");
  return [...memos, ...articles].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function readLocalPageHtml(title: string, kind: "memo" | "article" = "article"): Promise<string | null> {
  const parsed = await readStored(kind, title);
  if (!parsed) return null;
  const body = parsed.lines.map(escapeHtml).join("<br>\n");
  const label = kind === "memo" ? "ローカル保管のメモページです。" : "ローカル保管の Scrapbox 代替ページです。";
  return `<!doctype html><html lang="ja"><meta charset="utf-8"><title>${escapeHtml(parsed.title)}</title><body style="font-family:sans-serif;max-width:720px;margin:2rem auto;line-height:1.7"><p>${label}</p><h1>${escapeHtml(parsed.title)}</h1><pre style="white-space:pre-wrap">${body}</pre></body></html>`;
}

async function listFolder(kind: "memo" | "article"): Promise<CatalogItem[]> {
  const folder = path.join(config.dataDir, kind === "memo" ? "memos" : "scrapbox");
  try {
    const files = await readdir(folder);
    const items: CatalogItem[] = [];
    for (const file of files) {
      if (!file.endsWith(".json")) continue;
      const raw = await readFile(path.join(folder, file), "utf8");
      const parsed = JSON.parse(raw) as StoredPage;
      items.push({
        kind,
        title: parsed.title,
        tags: parsed.tags ?? [],
        excerpt: plainExcerpt(parsed.markdown),
        usedIn: parsed.usedIn ?? [],
        links: [...new Set(parsed.links ?? [])],
        updatedAt: parsed.updatedAt,
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function readStored(kind: "memo" | "article", title: string): Promise<StoredPage | null> {
  try {
    const raw = await readFile(fileFor(kind, title), "utf8");
    return JSON.parse(raw) as StoredPage;
  } catch {
    return null;
  }
}

function plainExcerpt(markdown: string): string {
  return markdown
    .replace(/^---[\s\S]*?---/, "")
    .replace(/^#+\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
