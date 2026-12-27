import { config, destinationConfigured } from "../config.js";
import { requestJson } from "../http.js";
import { publishMock } from "../mock.js";
import type { Article, DestinationResult } from "../types.js";

type QiitaItem = {
  url?: string;
  id?: string;
};

export async function publishQiita(article: Article): Promise<DestinationResult> {
  if (!destinationConfigured("qiita")) {
    return publishMock("qiita", article);
  }
  if (!article.meta.destinations.includes("qiita")) {
    return skip("配信先に選ばれていません");
  }

  const tags = (article.meta.tags.length ? article.meta.tags : ["blog"]).slice(0, 5).map((name) => ({
    name,
  }));

  try {
    const item = await requestJson<QiitaItem>("https://qiita.com/api/v2/items", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.qiita.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: article.meta.title,
        body: article.body,
        tags,
        private: article.meta.draft,
        tweet: false,
      }),
    });
    return {
      destination: "qiita",
      ok: true,
      url: item.url,
      message: article.meta.draft ? "Qiitaに限定共有で保存しました" : "Qiitaに公開しました",
    };
  } catch (error) {
    return {
      destination: "qiita",
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

function skip(message: string): DestinationResult {
  return { destination: "qiita", ok: true, skipped: true, message };
}
