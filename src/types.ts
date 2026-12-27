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
