import { scrapboxConfigured } from "./config.js";
import {
  listHopLinks,
  listScrapboxCatalog,
  readPageContext,
  searchFullText,
  searchVector,
} from "./scrapbox.js";
import { listLocalCatalog, readLocalStoredPage } from "./store.js";
import type { CatalogItem, PageContext, RelatedPage } from "./types.js";

export async function listCatalog(): Promise<CatalogItem[]> {
  if (scrapboxConfigured()) return listScrapboxCatalog();
  return listLocalCatalog();
}

export async function suggestCandidates(query: {
  title: string;
  body: string;
  tags: string[];
}): Promise<CatalogItem[]> {
  const catalog = await listCatalog();
  if (!scrapboxConfigured()) return suggestFromLocalGraph(query, catalog);
  try {
    return await suggestFromScrapbox(query, catalog);
  } catch {
    return suggestFromLocalGraph(query, catalog);
  }
}

export async function loadPageContext(title: string): Promise<PageContext | null> {
  if (scrapboxConfigured()) return readPageContext(title);
  return readLocalContext(title);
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

export function searchQueries(query: { title: string; body: string; tags: string[] }): string[] {
  const queries: string[] = [];
  if (query.title.trim()) queries.push(query.title.trim());
  const snippet = query.body.replace(/\s+/g, " ").trim().slice(0, 80);
  if (snippet) queries.push(snippet);
  const words = [...tokenize(`${query.title} ${query.body}`)];
  if (words.length >= 2) queries.push(words.slice(0, 3).join(" "));
  for (const tag of query.tags.slice(0, 2)) queries.push(tag);
  for (const word of words.slice(0, 2)) queries.push(word);
  return [...new Set(queries.filter(Boolean))].slice(0, 6);
}

export function suggestFromLocalGraph(
  query: { title: string; body: string; tags: string[] },
  items: CatalogItem[],
): CatalogItem[] {
  const ranked = new Map<string, CatalogItem>();
  for (const item of suggestRelated(query, items, 6)) {
    ranked.set(item.title, { ...item, reason: item.reason ?? localReason(query, item) });
  }
  const seeds = [...ranked.values()].slice(0, 3);
  for (const seed of seeds) {
    const hops = localHops(seed.title, items);
    for (const item of hops.one) {
      if (item.title === query.title || ranked.has(item.title)) continue;
      ranked.set(item.title, { ...item, reason: `1 hop: ${seed.title}` });
    }
    for (const item of hops.two) {
      if (item.title === query.title || ranked.has(item.title)) continue;
      ranked.set(item.title, { ...item, reason: `2 hop: ${seed.title}` });
    }
  }
  return [...ranked.values()].slice(0, 8);
}

async function suggestFromScrapbox(
  query: { title: string; body: string; tags: string[] },
  catalog: CatalogItem[],
): Promise<CatalogItem[]> {
  const byTitle = new Map(catalog.map((item) => [item.title, item]));
  const ranked = new Map<string, { item: CatalogItem; score: number }>();

  const remember = (title: string, score: number, excerpt: string, reason: string) => {
    if (!title || title === query.title) return;
    const known = byTitle.get(title);
    const item: CatalogItem = known ?? {
      kind: "page",
      title,
      tags: [],
      excerpt,
      usedIn: [],
      updatedAt: "",
      reason,
    };
    const current = ranked.get(title);
    if (!current || score > current.score) {
      ranked.set(title, { item: { ...item, reason, excerpt: item.excerpt || excerpt }, score });
    }
  };

  for (const q of searchQueries(query)) {
    const [vector, fullText] = await Promise.all([
      searchVector(q).catch(() => []),
      searchFullText(q).catch(() => []),
    ]);
    for (const page of vector.slice(0, 8)) {
      if (page.exists === false && !(page.linked && page.linked > 0)) continue;
      const empty = page.exists === false ? "・空ページ" : "";
      remember(page.title, 8 + (page.score ?? 0), "", `ベクトル検索${empty}`);
    }
    for (const page of fullText.slice(0, 8)) {
      remember(page.title, 6, (page.lines ?? []).join(" "), "全文検索");
    }
  }

  const seeds = [...ranked.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((entry) => entry.item.title);

  for (const seed of seeds) {
    const [one, two] = await Promise.all([
      listHopLinks(seed, 1).catch(() => []),
      listHopLinks(seed, 2).catch(() => []),
    ]);
    for (const page of one.slice(0, 12)) {
      remember(page.title, 5, (page.descriptions ?? []).join(" "), `1 hop: ${seed}`);
    }
    for (const page of two.slice(0, 12)) {
      remember(page.title, 3, (page.descriptions ?? []).join(" "), `2 hop: ${seed}`);
    }
  }

  const fromGraph = [...ranked.values()]
    .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title, "ja"))
    .map((entry) => entry.item);

  if (fromGraph.length > 0) return fromGraph.slice(0, 12);
  return suggestFromLocalGraph(query, catalog);
}

async function readLocalContext(title: string): Promise<PageContext | null> {
  const page = await readLocalStoredPage(title);
  const catalog = await listLocalCatalog();
  const hops = localHops(title, catalog);
  if (!page && hops.one.length === 0) return null;
  return {
    title,
    kind: page?.kind ?? "page",
    body: page?.body || "本文はまだありません。関連ページから文脈を読めます。",
    url: page?.url ?? "",
    links1hop: hops.one.map(toRelated),
    links2hop: hops.two.map(toRelated),
  };
}

function localHops(title: string, items: CatalogItem[]): { one: CatalogItem[]; two: CatalogItem[] } {
  const byTitle = new Map(items.map((item) => [item.title, item]));
  const oneTitles = new Set<string>();
  const self = byTitle.get(title);
  for (const link of self?.links ?? []) oneTitles.add(link);
  for (const item of items) {
    if (item.title !== title && (item.links ?? []).includes(title)) oneTitles.add(item.title);
  }
  oneTitles.delete(title);
  const one = [...oneTitles].map((name) => byTitle.get(name)).filter((item): item is CatalogItem => Boolean(item));
  const twoTitles = new Set<string>();
  for (const neighbor of one) {
    for (const link of neighbor.links ?? []) twoTitles.add(link);
    for (const item of items) {
      if ((item.links ?? []).includes(neighbor.title)) twoTitles.add(item.title);
    }
  }
  twoTitles.delete(title);
  for (const name of oneTitles) twoTitles.delete(name);
  const two = [...twoTitles].map((name) => byTitle.get(name)).filter((item): item is CatalogItem => Boolean(item));
  return { one, two };
}

function localReason(
  query: { tags: string[] },
  item: CatalogItem,
): string {
  if (item.tags.some((tag) => query.tags.includes(tag))) return "同じタグ";
  return "本文が近い";
}

function toRelated(item: CatalogItem): RelatedPage {
  return { title: item.title, excerpt: item.excerpt };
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
