import { parseArticle, stringifyArticle } from "./article.js";
import { destinationConfigured } from "./config.js";
import { publishHatena } from "./destinations/hatena.js";
import { publishQiita } from "./destinations/qiita.js";
import { publishX } from "./destinations/x.js";
import { publishZenn } from "./destinations/zenn.js";
import { markMemosUsed, saveToScrapbox } from "./scrapbox.js";
import type { ArticleMeta, Destination, DestinationResult, SaveResult } from "./types.js";

export async function saveAndMaybeSyndicate(input: {
  markdown: string;
  meta?: Partial<ArticleMeta>;
  syndicate: boolean;
}): Promise<SaveResult> {
  const article = parseArticle(input.markdown, input.meta);
  const scrapbox = await saveToScrapbox(article);
  const syndications: DestinationResult[] = [];

  if (!scrapbox.ok) {
    return { scrapbox, syndications, markdown: article.markdown, meta: article.meta };
  }

  if (input.syndicate) {
    const publishers: Record<Exclude<Destination, "scrapbox">, (article: ReturnType<typeof parseArticle>) => Promise<DestinationResult>> = {
      hatena: publishHatena,
      zenn: publishZenn,
      qiita: publishQiita,
      x: publishX,
    };
    for (const destination of ["hatena", "zenn", "qiita", "x"] as const) {
      if (!article.meta.destinations.includes(destination)) continue;
      syndications.push(await publishers[destination](article));
    }
  }

  const published = { ...article.meta.published };
  if (scrapbox.url) published.scrapbox = scrapbox.url;
  for (const result of syndications) {
    if (result.ok && result.url) published[result.destination] = result.url;
  }

  const meta = { ...article.meta, published };
  const markdown = stringifyArticle(article.body, meta);

  if (Object.keys(published).length > 0) {
    await saveToScrapbox(parseArticle(markdown, meta));
  }

  await markMemosUsed(meta.sources, meta.title);

  return { scrapbox, syndications, markdown, meta };
}

export function integrationStatus() {
  return {
    scrapbox: destinationConfigured("scrapbox"),
    hatena: destinationConfigured("hatena"),
    zenn: destinationConfigured("zenn"),
    qiita: destinationConfigured("qiita"),
    x: destinationConfigured("x"),
  };
}
