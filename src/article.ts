import matter from "gray-matter";
import { DESTINATIONS, type Article, type ArticleMeta, type Destination } from "./types.js";

const DESTINATION_SET = new Set<string>(DESTINATIONS);

export function isDestination(value: string): value is Destination {
  return DESTINATION_SET.has(value);
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(/[,\s]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function asTitleArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function asDestinations(value: unknown): Destination[] {
  const items = asStringArray(value).map((item) => item.toLowerCase());
  const unique: Destination[] = [];
  for (const item of items) {
    if (isDestination(item) && !unique.includes(item)) unique.push(item);
  }
  return unique;
}

export function slugify(title: string, fallback = "article"): string {
  const ascii = title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const base = ascii || `${fallback}-${shortHash(title || fallback)}`;
  return base.slice(0, 50);
}

function shortHash(value: string): string {
  let hash = 2166136261;
  for (const char of value) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function zennSlug(title: string, explicit?: string): string {
  const raw = (explicit || slugify(title, "article")).toLowerCase();
  let slug = raw.replace(/[^a-z0-9-_]/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "");
  if (slug.length < 12) {
    const suffix = Date.now().toString(36);
    slug = `${slug || "article"}-${suffix}`.replace(/-+/g, "-");
  }
  if (slug.length < 12) slug = slug.padEnd(12, "0");
  return slug.slice(0, 50);
}

export function parseArticle(markdown: string, overrides?: Partial<ArticleMeta>): Article {
  const parsed = matter(markdown);
  const data = parsed.data as Record<string, unknown>;
  const titleFromBody = firstHeading(parsed.content);
  const title =
    overrides?.title?.trim() ||
    stringField(data.title) ||
    titleFromBody ||
    "無題の記事";

  const destinations =
    overrides?.destinations ??
    (asDestinations(data.destinations).length
      ? asDestinations(data.destinations)
      : suggestDestinations(title, parsed.content));

  const meta: ArticleMeta = {
    title,
    destinations: destinations.includes("scrapbox")
      ? destinations
      : ["scrapbox", ...destinations],
    tags: overrides?.tags ?? asStringArray(data.tags ?? data.topics),
    draft: overrides?.draft ?? Boolean(data.draft ?? data.published === false),
    emoji: overrides?.emoji || stringField(data.emoji) || "📝",
    slug: overrides?.slug || stringField(data.slug) || slugify(title),
    type: overrides?.type || (data.type === "idea" ? "idea" : "tech"),
    xText: overrides?.xText || stringField(data.x_text) || stringField(data.xText),
    published: {
      ...readPublished(data.published),
      ...(overrides?.published ?? {}),
    },
    sources: uniqueTitles(overrides?.sources ?? asTitleArray(data.sources)),
    links: uniqueTitles(overrides?.links ?? asTitleArray(data.links)),
  };

  if (overrides?.destinations) {
    meta.destinations = overrides.destinations.includes("scrapbox")
      ? overrides.destinations
      : ["scrapbox", ...overrides.destinations];
  }

  return {
    markdown: stringifyArticle(parsed.content, meta),
    body: parsed.content.replace(/^\uFEFF/, "").trimStart(),
    meta,
  };
}

export function stringifyArticle(body: string, meta: ArticleMeta): string {
  const lines = [
    "---",
    `title: ${yamlScalar(meta.title)}`,
    "destinations:",
    ...meta.destinations.map((destination) => `  - ${destination}`),
    meta.tags.length ? "tags:" : "tags: []",
    ...meta.tags.map((tag) => `  - ${yamlScalar(tag)}`),
    `draft: ${meta.draft ? "true" : "false"}`,
    `emoji: ${yamlScalar(meta.emoji)}`,
    `slug: ${yamlScalar(meta.slug)}`,
    `type: ${meta.type}`,
  ];
  if (meta.xText) lines.push(`x_text: ${yamlScalar(meta.xText)}`);
  lines.push(meta.sources.length ? "sources:" : "sources: []");
  lines.push(...meta.sources.map((title) => `  - ${yamlScalar(title)}`));
  lines.push(meta.links.length ? "links:" : "links: []");
  lines.push(...meta.links.map((title) => `  - ${yamlScalar(title)}`));
  if (Object.keys(meta.published).length > 0) {
    lines.push("published:");
    for (const [destination, url] of Object.entries(meta.published)) {
      if (url) lines.push(`  ${destination}: ${yamlScalar(url)}`);
    }
  }
  lines.push("---", body.trimEnd(), "");
  return lines.join("\n");
}

function yamlScalar(value: string): string {
  if (value === "" || /[:#{}[\],&*?|<>=!%@`'"\\\n]/.test(value) || /^\s|\s$/.test(value)) {
    return JSON.stringify(value);
  }
  return value;
}

export function suggestDestinations(title: string, body: string): Destination[] {
  const text = `${title}\n${body}`;
  const suggested: Destination[] = ["scrapbox"];
  const hasCode = /```/.test(body);
  const technical =
    hasCode ||
    /(kubernetes|k8s|api|typescript|javascript|python|実装|デプロイ|docker)/i.test(text);
  const shortNote = body.replace(/\s+/g, "").length > 0 && body.length < 400 && !/^#{1,3}\s/m.test(body);

  if (technical) {
    suggested.push("zenn", "qiita");
    return suggested;
  }
  if (shortNote) {
    suggested.push("x");
    return suggested;
  }
  suggested.push("hatena");
  return suggested;
}

function firstHeading(body: string): string {
  const match = body.match(/^#\s+(.+)$/m);
  return match?.[1]?.trim() ?? "";
}

function stringField(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function uniqueTitles(values: string[]): string[] {
  const out: string[] = [];
  for (const value of values.map((item) => item.trim()).filter(Boolean)) {
    if (!out.includes(value)) out.push(value);
  }
  return out;
}

function readPublished(value: unknown): Partial<Record<Destination, string>> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Partial<Record<Destination, string>> = {};
  for (const [key, url] of Object.entries(value as Record<string, unknown>)) {
    if (isDestination(key) && typeof url === "string" && url.trim()) {
      out[key] = url.trim();
    }
  }
  return out;
}
