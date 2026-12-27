import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { config, destinationConfigured } from "./config.js";
import type { Article, Destination, DestinationResult } from "./types.js";

const LABELS: Record<Exclude<Destination, "scrapbox">, string> = {
  hatena: "はてなブログ",
  zenn: "Zenn",
  qiita: "Qiita",
  x: "X",
};

type MockPost = {
  destination: Exclude<Destination, "scrapbox">;
  title: string;
  body: string;
  draft: boolean;
  tags: string[];
  createdAt: string;
};

export function mockEnabled(destination: Destination): boolean {
  return !destinationConfigured(destination);
}

export async function publishMock(
  destination: Exclude<Destination, "scrapbox">,
  article: Article,
): Promise<DestinationResult> {
  if (!article.meta.destinations.includes(destination)) {
    return {
      destination,
      ok: true,
      skipped: true,
      message: "配信先に選ばれていません",
    };
  }

  const body =
    destination === "x"
      ? article.meta.xText || article.meta.title
      : article.body;
  const saved = await writeMockPost({
    destination,
    title: article.meta.title,
    body,
    draft: article.meta.draft,
    tags: article.meta.tags,
    createdAt: new Date().toISOString(),
  });

  const draftNote =
    destination === "x" && article.meta.draft
      ? "下書き確認用のモック投稿を記録しました"
      : article.meta.draft
        ? `${LABELS[destination]}のモック下書きを保存しました`
        : `${LABELS[destination]}へモック投稿しました`;

  return {
    destination,
    ok: true,
    url: saved.url,
    message: `${draftNote}（認証情報が無いため本番には出していません）`,
  };
}

async function writeMockPost(post: MockPost): Promise<{ url: string }> {
  const file = mockFile(post.destination, post.title);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(post, null, 2), "utf8");
  return {
    url: `/mock/${post.destination}/${encodeURIComponent(post.title)}`,
  };
}

export async function readMockHtml(
  destination: string,
  title: string,
): Promise<string | null> {
  if (!isMockDestination(destination)) return null;
  try {
    const raw = await readFile(mockFile(destination, title), "utf8");
    const post = JSON.parse(raw) as MockPost;
    const tags = post.tags.length ? post.tags.join(", ") : "なし";
    return `<!doctype html>
<html lang="ja">
  <meta charset="utf-8">
  <title>${escapeHtml(post.title)} | ${LABELS[destination]} モック</title>
  <body style="font-family:sans-serif;max-width:720px;margin:2rem auto;line-height:1.7">
    <p>これは ${LABELS[destination]} のモック投稿です。本番サービスには送っていません。</p>
    <p>状態: ${post.draft ? "下書き" : "公開"} / タグ: ${escapeHtml(tags)}</p>
    <h1>${escapeHtml(post.title)}</h1>
    <pre style="white-space:pre-wrap">${escapeHtml(post.body)}</pre>
  </body>
</html>`;
  } catch {
    return null;
  }
}

function mockFile(destination: string, title: string): string {
  const safe = title.replace(/[^\p{L}\p{N}._-]+/gu, "_").slice(0, 80) || "untitled";
  return path.join(config.dataDir, "mock", destination, `${safe}.json`);
}

function isMockDestination(value: string): value is Exclude<Destination, "scrapbox"> {
  return value === "hatena" || value === "zenn" || value === "qiita" || value === "x";
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
