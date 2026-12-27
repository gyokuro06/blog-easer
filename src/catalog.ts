import { scrapboxConfigured } from "./config.js";
import { listScrapboxCatalog } from "./scrapbox.js";
import { listLocalCatalog } from "./store.js";
import type { CatalogItem } from "./types.js";

export async function listCatalog(): Promise<CatalogItem[]> {
  if (scrapboxConfigured()) return listScrapboxCatalog();
  return listLocalCatalog();
}

export function suggestRelated(
  query: { title: string; body: string; tags: string[] },
  items: CatalogItem[],
  limit = 8,
): CatalogItem[] {
  const tokens = tokenize(`${query.title}\n${query.body}`);
  return items
    .filter((item) => item.title !== query.title)
    .map((item) => ({ item, score: score(query, tokens, item) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title, "ja"))
    .slice(0, limit)
    .map((entry) => entry.item);
}

function score(
  query: { tags: string[] },
  tokens: Set<string>,
  item: CatalogItem,
): number {
  let value = 0;
  for (const tag of item.tags) {
    if (query.tags.includes(tag)) value += 4;
  }
  const haystack = tokenize(`${item.title}\n${item.excerpt}\n${item.tags.join(" ")}`);
  for (const token of tokens) {
    if (haystack.has(token)) value += 1;
  }
  if (item.title && [...tokens].some((token) => item.title.includes(token))) value += 2;
  return value;
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .map((item) => item.trim())
      .filter((item) => item.length >= 2),
  );
}
