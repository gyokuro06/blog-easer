import { randomBytes } from "node:crypto";
import { config, scrapboxConfigured } from "./config.js";
import { requestJson, requestText, HttpError } from "./http.js";
import {
  buildMemoPage,
  buildScrapboxPage,
  extractMarkdownFromScrapbox,
  extractMemoBody,
} from "./markdown-to-scrapbox.js";
import { listLocalCatalog, readLocalMemo, readLocalPage, writeLocalPage } from "./store.js";
import type { Article, CatalogItem, DestinationResult, Memo, PageContext, RelatedPage } from "./types.js";

type PageData = {
  id?: string;
  title?: string;
  persistent?: boolean;
  links?: string[];
  lines?: { id?: string; text?: string }[];
};

type PreviewResponse = {
  previewId: string;
  expireAt?: string;
  pagePreview?: { title?: string } | null;
};

type SubmitResponse = {
  commitId: string;
  page?: { title?: string } | null;
};

type RawChange =
  | { _insert: string; lines: { id: string; text: string } }
  | { _update: string; lines: { text: string } }
  | { _delete: string };

function credentialHeaders(): Record<string, string> {
  if (config.scrapbox.serviceAccount) {
    return { "x-service-account-access-key": config.scrapbox.serviceAccount };
  }
  if (config.scrapbox.pat) {
    return { "x-personal-access-token": config.scrapbox.pat };
  }
  return {};
}

function pageUrl(title: string): string {
  return `${config.scrapbox.origin}/${config.scrapbox.project}/${encodeURIComponent(title)}`;
}

function apiUrl(path: string): string {
  return `${config.scrapbox.origin}${path}`;
}

function lineId(): string {
  return randomBytes(12).toString("hex");
}

export async function saveToScrapbox(article: Article): Promise<DestinationResult> {
  const lines = buildScrapboxPage({
    title: article.meta.title,
    markdown: article.markdown,
    body: article.body,
    destinations: article.meta.destinations,
    tags: article.meta.tags,
    draft: article.meta.draft,
    sources: article.meta.sources,
    links: article.meta.links,
  });

  if (!scrapboxConfigured()) {
    const stored = await writeLocalPage(article.meta.title, lines, article.markdown, {
      kind: "article",
      tags: article.meta.tags,
      links: [...new Set([...article.meta.sources, ...article.meta.links])],
    });
    return {
      destination: "scrapbox",
      ok: true,
      url: stored.url,
      message: "Scrapboxの認証情報が未設定のため、ローカル保管に保存しました",
    };
  }

  try {
    const saved = await upsertPage(article.meta.title, lines);
    return {
      destination: "scrapbox",
      ok: true,
      url: saved.url,
      message: saved.created ? "Scrapboxに新規ページを作成しました" : "Scrapboxのページを更新しました",
    };
  } catch (error) {
    return {
      destination: "scrapbox",
      ok: false,
      message: errorMessage(error),
    };
  }
}

export async function saveMemo(memo: Memo): Promise<DestinationResult> {
  const lines = buildMemoPage(memo);
  const markdown = [`# ${memo.title}`, "", memo.body.trimEnd(), ""].join("\n");
  if (!scrapboxConfigured()) {
    const stored = await writeLocalPage(memo.title, lines, markdown, {
      kind: "memo",
      tags: memo.tags,
      links: memo.links,
      usedIn: memo.usedIn,
    });
    return {
      destination: "scrapbox",
      ok: true,
      url: stored.url,
      message: "Scrapboxの認証情報が未設定のため、メモをローカル保管に保存しました",
    };
  }
  try {
    const saved = await upsertPage(memo.title, lines);
    return {
      destination: "scrapbox",
      ok: true,
      url: saved.url,
      message: saved.created ? "メモを Scrapbox に作成しました" : "メモを Scrapbox で更新しました",
    };
  } catch (error) {
    return { destination: "scrapbox", ok: false, message: errorMessage(error) };
  }
}

export async function loadMemo(title: string): Promise<Memo | null> {
  if (!scrapboxConfigured()) return readLocalMemo(title);
  const page = await getPage(title);
  if (!page || page.persistent === false) return null;
  const texts = (page.lines ?? []).map((line) => line.text ?? "");
  if (!texts.some((line) => line.includes("#blog-easer-memo"))) return null;
  const body = extractMemoBody(texts);
  if (body == null) return null;
  return {
    title: page.title || title,
    body,
    tags: tagsFromLines(texts),
    links: titlesAfter(texts, "関連:"),
    usedIn: titlesAfter(texts, "使った記事:"),
    updatedAt: new Date().toISOString(),
  };
}

export async function markMemosUsed(sources: string[], articleTitle: string): Promise<void> {
  for (const title of sources) {
    const memo = await loadMemo(title);
    if (!memo) continue;
    if (!memo.usedIn.includes(articleTitle)) memo.usedIn.push(articleTitle);
    await saveMemo(memo);
  }
}

export async function searchVector(
  query: string,
): Promise<{ title: string; score?: number; exists?: boolean; linked?: number }[]> {
  const result = await requestJson<{ pages?: { title: string; score?: number; exists?: boolean; linked?: number }[] }>(
    apiUrl(`/api/pages/${encodeURIComponent(config.scrapbox.project)}/search/vector/titles?q=${encodeURIComponent(query)}`),
    { headers: credentialHeaders() },
  );
  return result.pages ?? [];
}

export async function searchFullText(query: string): Promise<{ title: string; lines?: string[] }[]> {
  const result = await requestJson<{ pages?: { title: string; lines?: string[] }[] }>(
    apiUrl(
      `/api/pages/${encodeURIComponent(config.scrapbox.project)}/search/query?q=${encodeURIComponent(query)}&op=or`,
    ),
    { headers: credentialHeaders() },
  );
  return result.pages ?? [];
}

export async function listHopLinks(
  title: string,
  hop: 1 | 2,
): Promise<{ title: string; descriptions?: string[] }[]> {
  const result = await requestJson<{
    links1hop?: { title: string; descriptions?: string[] }[];
    links2hop?: { title: string; descriptions?: string[] }[];
  }>(
    apiUrl(
      `/api/pages/v2/${encodeURIComponent(config.scrapbox.project)}/${encodeURIComponent(title)}/links${hop}hop`,
    ),
    { headers: credentialHeaders() },
  );
  return hop === 1 ? (result.links1hop ?? []) : (result.links2hop ?? []);
}

export async function listScrapboxCatalog(): Promise<CatalogItem[]> {
  if (!scrapboxConfigured()) return listLocalCatalog();
  const items: CatalogItem[] = [];
  let skip = 0;
  for (;;) {
    const result = await requestJson<{
      pages?: { title: string; descriptions?: string[]; updated?: number }[];
    }>(
      apiUrl(`/api/pages/${encodeURIComponent(config.scrapbox.project)}?limit=100&skip=${skip}&sort=updated`),
      { headers: credentialHeaders() },
    );
    const pages = result.pages ?? [];
    for (const page of pages) {
      const descriptions = page.descriptions ?? [];
      const joined = descriptions.join("\n");
      const kind = joined.includes("#blog-easer-memo")
        ? "memo"
        : joined.includes("#blog-easer")
          ? "article"
          : null;
      if (!kind) continue;
      items.push({
        kind,
        title: page.title,
        tags: tagsFromLines(descriptions),
        excerpt: descriptions.join(" ").slice(0, 120),
        usedIn: [],
        updatedAt: page.updated ? new Date(page.updated * 1000).toISOString() : "",
      });
    }
    if (pages.length < 100) break;
    skip += pages.length;
  }
  return items;
}

export async function readPageContext(title: string): Promise<PageContext | null> {
  if (!scrapboxConfigured()) return null;
  const page = await getPage(title);
  const [one, two] = await Promise.all([
    listHopLinks(title, 1).catch(() => []),
    listHopLinks(title, 2).catch(() => []),
  ]);
  if ((!page || page.persistent === false) && one.length === 0 && two.length === 0) return null;
  const texts = (page?.lines ?? []).map((line) => line.text ?? "");
  const memoBody = texts.some((line) => line.includes("#blog-easer-memo")) ? extractMemoBody(texts) : null;
  const articleBody = extractMarkdownFromScrapbox(texts);
  const kind = memoBody != null ? "memo" : articleBody != null ? "article" : "page";
  const body =
    memoBody ??
    articleBody?.replace(/^---[\s\S]*?---/, "").trim() ??
    texts.slice(1, 40).join("\n").trim();
  return {
    title: page?.title || title,
    kind,
    body: body || "本文はまだありません。関連ページから文脈を読めます。",
    url: pageUrl(page?.title || title),
    links1hop: toRelated(one),
    links2hop: toRelated(two),
  };
}

function toRelated(pages: { title: string; descriptions?: string[] }[]): RelatedPage[] {
  return pages.slice(0, 12).map((page) => ({
    title: page.title,
    excerpt: (page.descriptions ?? []).join(" ").slice(0, 80),
  }));
}

export async function loadFromScrapbox(title: string): Promise<{ markdown: string; url: string } | null> {
  if (!scrapboxConfigured()) {
    return readLocalPage(title);
  }
  const page = await getPage(title);
  if (!page || page.persistent === false) return null;
  const texts = (page.lines ?? []).map((line) => line.text ?? "");
  const markdown = extractMarkdownFromScrapbox(texts);
  if (!markdown) return null;
  return { markdown, url: pageUrl(page.title || title) };
}

async function upsertPage(title: string, lines: string[]): Promise<{ url: string; created: boolean }> {
  const existing = await getPage(title);
  if (!existing || existing.persistent === false || !existing.id) {
    await commitChanges(linesToInserts(lines));
    return { url: pageUrl(title), created: true };
  }

  const current = existing.lines ?? [];
  const changes: RawChange[] = [];
  const first = current[0];
  if (first?.id && (first.text ?? "") !== lines[0]) {
    changes.push({ _update: first.id, lines: { text: lines[0] ?? title } });
  }
  for (const line of current.slice(1)) {
    if (line.id) changes.push({ _delete: line.id });
  }
  changes.push(...linesToInserts(lines.slice(1)));
  await commitChanges(changes, existing.id);
  return { url: pageUrl(existing.title || title), created: false };
}

function linesToInserts(lines: string[]): RawChange[] {
  return lines.map((text) => ({
    _insert: "_end",
    lines: { id: lineId(), text },
  }));
}

async function commitChanges(changes: RawChange[], pageId?: string): Promise<void> {
  const preview = await requestJson<PreviewResponse>(
    apiUrl(`/api/pages/v2/${encodeURIComponent(config.scrapbox.project)}/page-edit-for-ai/preview`),
    {
      method: "POST",
      headers: {
        ...credentialHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(pageId ? { pageId, changes } : { changes }),
    },
  );
  const submitted = await requestJson<SubmitResponse>(
    apiUrl(`/api/pages/v2/${encodeURIComponent(config.scrapbox.project)}/page-edit-for-ai/submit`),
    {
      method: "POST",
      headers: {
        ...credentialHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ previewId: preview.previewId }),
    },
  );
  if (!submitted.page?.title) {
    throw new Error("Scrapboxの保存結果にタイトルがありません");
  }
}

async function getPage(title: string): Promise<PageData | null> {
  const url = apiUrl(
    `/api/pages/v2/${encodeURIComponent(config.scrapbox.project)}/${encodeURIComponent(title)}`,
  );
  const result = await requestText(url, { headers: credentialHeaders() });
  if (result.status === 404) return null;
  if (result.status < 200 || result.status >= 300) {
    throw new HttpError(result.status, `Scrapboxのページ取得に失敗しました`, result.text.slice(0, 500));
  }
  return JSON.parse(result.text) as PageData;
}

function tagsFromLines(lines: string[]): string[] {
  const tags: string[] = [];
  for (const line of lines) {
    for (const match of line.matchAll(/#([^\s#]+)/g)) {
      const tag = match[1] ?? "";
      if (tag && tag !== "blog-easer" && tag !== "blog-easer-memo" && !tags.includes(tag)) tags.push(tag);
    }
  }
  return tags;
}

function titlesAfter(lines: string[], label: string): string[] {
  const start = lines.findIndex((line) => line === label);
  if (start < 0) return [];
  const titles: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const match = line.match(/^\s*\[(.+)\]$/);
    if (!match?.[1]) break;
    titles.push(match[1]);
  }
  return titles;
}

function errorMessage(error: unknown): string {
  if (error instanceof HttpError) {
    return `${error.message}${error.body ? `: ${error.body}` : ""}`;
  }
  return error instanceof Error ? error.message : String(error);
}
