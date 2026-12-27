import { Buffer } from "node:buffer";
import { zennSlug } from "../article.js";
import { config, destinationConfigured } from "../config.js";
import { requestJson, requestText } from "../http.js";
import { publishMock } from "../mock.js";
import type { Article, DestinationResult } from "../types.js";

type GithubFile = {
  sha?: string;
  content?: string;
  html_url?: string;
};

export async function publishZenn(article: Article): Promise<DestinationResult> {
  if (!destinationConfigured("zenn")) {
    return publishMock("zenn", article);
  }
  if (!article.meta.destinations.includes("zenn")) {
    return skip("配信先に選ばれていません");
  }

  const slug = zennSlug(article.meta.title, article.meta.slug);
  const path = `articles/${slug}.md`;
  const topics = (article.meta.tags.length ? article.meta.tags : ["blog"]).slice(0, 5);
  const content = `---
title: ${yamlString(article.meta.title)}
emoji: ${yamlString(article.meta.emoji)}
type: ${article.meta.type}
topics: [${topics.map((topic) => yamlString(topic)).join(", ")}]
published: ${article.meta.draft ? "false" : "true"}
---

${article.body.trimEnd()}
`;

  try {
    const sha = await existingSha(path);
    const saved = await requestJson<GithubFile>(
      `https://api.github.com/repos/${config.zenn.repo}/contents/${path}`,
      {
        method: "PUT",
        headers: githubHeaders(),
        body: JSON.stringify({
          message: `blog-easer: ${article.meta.title}`,
          content: Buffer.from(content, "utf8").toString("base64"),
          branch: config.zenn.branch,
          ...(sha ? { sha } : {}),
        }),
      },
    );
    return {
      destination: "zenn",
      ok: true,
      url: saved.html_url || `https://github.com/${config.zenn.repo}/blob/${config.zenn.branch}/${path}`,
      message: article.meta.draft
        ? "Zenn連携リポジトリに下書きを置きました"
        : "Zenn連携リポジトリへ push しました",
    };
  } catch (error) {
    return {
      destination: "zenn",
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

async function existingSha(path: string): Promise<string | undefined> {
  const result = await requestText(
    `https://api.github.com/repos/${config.zenn.repo}/contents/${path}?ref=${encodeURIComponent(config.zenn.branch)}`,
    { headers: githubHeaders() },
  );
  if (result.status === 404) return undefined;
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`Zennリポジトリの確認に失敗しました (HTTP ${result.status})`);
  }
  const parsed = JSON.parse(result.text) as GithubFile;
  return parsed.sha;
}

function githubHeaders(): Record<string, string> {
  return {
    Authorization: `Bearer ${config.zenn.githubToken}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "blog-easer",
    "Content-Type": "application/json",
  };
}

function yamlString(value: string): string {
  return JSON.stringify(value);
}

function skip(message: string): DestinationResult {
  return { destination: "zenn", ok: true, skipped: true, message };
}
