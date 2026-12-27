import { createHmac, randomBytes } from "node:crypto";
import { config, destinationConfigured } from "../config.js";
import { requestJson } from "../http.js";
import { publishMock } from "../mock.js";
import type { Article, DestinationResult } from "../types.js";

type TweetResponse = {
  data?: { id?: string; text?: string };
};

export async function publishX(article: Article): Promise<DestinationResult> {
  if (!destinationConfigured("x")) {
    return publishMock("x", article);
  }
  if (!article.meta.destinations.includes("x")) {
    return skip("配信先に選ばれていません");
  }
  if (article.meta.draft) {
    return skip("下書きのため X には投稿しません");
  }

  const text = buildPostText(article);
  try {
    const posted = await requestJson<TweetResponse>("https://api.x.com/2/tweets", {
      method: "POST",
      headers: {
        ...authHeaders("POST", "https://api.x.com/2/tweets"),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text }),
    });
    const id = posted.data?.id;
    return {
      destination: "x",
      ok: true,
      url: id ? `https://x.com/i/web/status/${id}` : undefined,
      message: "X に投稿しました",
    };
  } catch (error) {
    return {
      destination: "x",
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

export function buildPostText(article: Article): string {
  const source = (article.meta.xText || `${article.meta.title}`).trim();
  const limit = config.x.longPost ? 4000 : 280;
  if (source.length <= limit) return source;
  return `${source.slice(0, limit - 1)}…`;
}

function authHeaders(method: string, url: string): Record<string, string> {
  if (config.x.userAccessToken) {
    return { Authorization: `Bearer ${config.x.userAccessToken}` };
  }
  return { Authorization: oauth1Header(method, url) };
}

function oauth1Header(method: string, url: string): string {
  const params: Record<string, string> = {
    oauth_consumer_key: config.x.apiKey,
    oauth_nonce: randomBytes(16).toString("hex"),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: config.x.accessToken,
    oauth_version: "1.0",
  };
  const base = [
    method.toUpperCase(),
    encode(url),
    encode(
      Object.keys(params)
        .sort()
        .map((key) => `${encode(key)}=${encode(params[key] ?? "")}`)
        .join("&"),
    ),
  ].join("&");
  const signingKey = `${encode(config.x.apiSecret)}&${encode(config.x.accessTokenSecret)}`;
  params.oauth_signature = createHmac("sha1", signingKey).update(base).digest("base64");
  const header = Object.keys(params)
    .sort()
    .map((key) => `${encode(key)}="${encode(params[key] ?? "")}"`)
    .join(", ");
  return `OAuth ${header}`;
}

function encode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function skip(message: string): DestinationResult {
  return { destination: "x", ok: true, skipped: true, message };
}
