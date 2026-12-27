import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";

type StoredPage = {
  title: string;
  lines: string[];
  markdown: string;
  updatedAt: string;
};

function fileFor(title: string): string {
  const safe = title.replace(/[^\p{L}\p{N}._-]+/gu, "_").slice(0, 80) || "untitled";
  return path.join(config.dataDir, "scrapbox", `${safe}.json`);
}

export async function writeLocalPage(
  title: string,
  lines: string[],
  markdown: string,
): Promise<{ url: string }> {
  const file = fileFor(title);
  await mkdir(path.dirname(file), { recursive: true });
  const payload: StoredPage = {
    title,
    lines,
    markdown,
    updatedAt: new Date().toISOString(),
  };
  await writeFile(file, JSON.stringify(payload, null, 2), "utf8");
  return { url: `/local/scrapbox/${encodeURIComponent(title)}` };
}

export async function readLocalPage(
  title: string,
): Promise<{ markdown: string; url: string } | null> {
  try {
    const raw = await readFile(fileFor(title), "utf8");
    const parsed = JSON.parse(raw) as StoredPage;
    return {
      markdown: parsed.markdown,
      url: `/local/scrapbox/${encodeURIComponent(title)}`,
    };
  } catch {
    return null;
  }
}

export async function readLocalPageHtml(title: string): Promise<string | null> {
  try {
    const raw = await readFile(fileFor(title), "utf8");
    const parsed = JSON.parse(raw) as StoredPage;
    const body = parsed.lines.map(escapeHtml).join("<br>\n");
    return `<!doctype html><html lang="ja"><meta charset="utf-8"><title>${escapeHtml(parsed.title)}</title><body style="font-family:sans-serif;max-width:720px;margin:2rem auto;line-height:1.7"><p>ローカル保管の Scrapbox 代替ページです。</p><h1>${escapeHtml(parsed.title)}</h1><pre style="white-space:pre-wrap">${body}</pre></body></html>`;
  } catch {
    return null;
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
