import { randomBytes } from "node:crypto";
import { config, scrapboxConfigured } from "./config.js";
import { requestJson, requestText, HttpError } from "./http.js";
import { buildScrapboxPage, extractMarkdownFromScrapbox } from "./markdown-to-scrapbox.js";
import { readLocalPage, writeLocalPage } from "./store.js";
import type { Article, DestinationResult } from "./types.js";

type PageData = {
  id?: string;
  title?: string;
  persistent?: boolean;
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
  });

  if (!scrapboxConfigured()) {
    const stored = await writeLocalPage(article.meta.title, lines, article.markdown);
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

function errorMessage(error: unknown): string {
  if (error instanceof HttpError) {
    return `${error.message}${error.body ? `: ${error.body}` : ""}`;
  }
  return error instanceof Error ? error.message : String(error);
}
