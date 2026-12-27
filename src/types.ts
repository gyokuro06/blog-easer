export const DESTINATIONS = ["scrapbox", "hatena", "zenn", "qiita", "x"] as const;

export type Destination = (typeof DESTINATIONS)[number];

export type ArticleMeta = {
  title: string;
  destinations: Destination[];
  tags: string[];
  draft: boolean;
  emoji: string;
  slug: string;
  type: "tech" | "idea";
  xText: string;
  published: Partial<Record<Destination, string>>;
  sources: string[];
  links: string[];
};

export type Memo = {
  title: string;
  body: string;
  tags: string[];
  links: string[];
  usedIn: string[];
  updatedAt: string;
};

export type CatalogItem = {
  kind: "memo" | "article" | "page";
  reason?: string;
  title: string;
  tags: string[];
  excerpt: string;
  usedIn: string[];
  updatedAt: string;
  links?: string[];
};

export type RelatedPage = {
  title: string;
  excerpt: string;
};

export type PageContext = {
  title: string;
  kind: "memo" | "article" | "page";
  body: string;
  url: string;
  links1hop: RelatedPage[];
  links2hop: RelatedPage[];
};

export type Article = {
  markdown: string;
  body: string;
  meta: ArticleMeta;
};

export type DestinationResult = {
  destination: Destination;
  ok: boolean;
  skipped?: boolean;
  url?: string;
  message: string;
};

export type SaveResult = {
  scrapbox: DestinationResult;
  syndications: DestinationResult[];
  markdown: string;
  meta: ArticleMeta;
};
