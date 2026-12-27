import { config, destinationConfigured } from "../config.js";
import { basicAuth, requestText, xmlEscape } from "../http.js";
import { publishMock } from "../mock.js";
import type { Article, DestinationResult } from "../types.js";

export async function publishHatena(article: Article): Promise<DestinationResult> {
  if (!destinationConfigured("hatena")) {
    return publishMock("hatena", article);
  }
  if (!article.meta.destinations.includes("hatena")) {
    return skip("配信先に選ばれていません");
  }

  const endpoint = `https://blog.hatena.ne.jp/${encodeURIComponent(config.hatena.id)}/${encodeURIComponent(config.hatena.blogId)}/atom/entry`;
  const categories = article.meta.tags
    .map((tag) => `  <category term="${xmlEscape(tag)}" />`)
    .join("\n");
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<entry xmlns="http://www.w3.org/2005/Atom" xmlns:app="http://www.w3.org/2007/app">
  <title>${xmlEscape(article.meta.title)}</title>
  <author><name>${xmlEscape(config.hatena.id)}</name></author>
  <content type="text/x-markdown">${xmlEscape(article.body)}</content>
${categories}
  <app:control>
    <app:draft>${article.meta.draft ? "yes" : "no"}</app:draft>
  </app:control>
</entry>`;

  try {
    const result = await requestText(endpoint, {
      method: "POST",
      headers: {
        Authorization: basicAuth(config.hatena.id, config.hatena.apiKey),
        "Content-Type": "application/atom+xml; charset=utf-8",
      },
      body: xml,
    });
    if (result.status !== 201) {
      return fail(`はてなブログへの投稿に失敗しました (HTTP ${result.status})`);
    }
    const url =
      matchHref(result.text, "alternate") ||
      result.headers.get("location") ||
      undefined;
    return {
      destination: "hatena",
      ok: true,
      url,
      message: article.meta.draft ? "はてなブログに下書き保存しました" : "はてなブログに公開しました",
    };
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}

function matchHref(xml: string, rel: string): string | undefined {
  const pattern = new RegExp(`<link[^>]*rel="${rel}"[^>]*href="([^"]+)"`, "i");
  const alt = new RegExp(`<link[^>]*href="([^"]+)"[^>]*rel="${rel}"`, "i");
  return xml.match(pattern)?.[1] || xml.match(alt)?.[1];
}

function skip(message: string, skipped = true): DestinationResult {
  return { destination: "hatena", ok: true, skipped, message };
}

function fail(message: string): DestinationResult {
  return { destination: "hatena", ok: false, message };
}
