import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { parseArticle, suggestDestinations } from "./article.js";
import { authRequired, checkPassword, clearSessionCookie, issueSessionCookie, requireAuth } from "./auth.js";
import { config, scrapboxConfigured } from "./config.js";
import { markdownToScrapboxLines } from "./markdown-to-scrapbox.js";
import { renderMarkdown } from "./preview.js";
import { integrationStatus, saveAndMaybeSyndicate } from "./publish.js";
import { loadFromScrapbox } from "./scrapbox.js";
import { readMockHtml } from "./mock.js";
import { readLocalPageHtml } from "./store.js";
import { DESTINATIONS, type ArticleMeta, type Destination } from "./types.js";

const root = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(root, "../public");

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use(requireAuth);
app.use(express.static(publicDir));

app.get("/healthz", (_req, res) => {
  res.json({ ok: true });
});

app.get("/login", (_req, res) => {
  res.sendFile(path.join(publicDir, "login.html"));
});

app.post("/api/login", (req, res) => {
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!checkPassword(password)) {
    res.status(401).json({ error: "パスワードが違います" });
    return;
  }
  res.setHeader("Set-Cookie", issueSessionCookie());
  res.json({ ok: true });
});

app.post("/api/logout", (_req, res) => {
  res.setHeader("Set-Cookie", clearSessionCookie());
  res.json({ ok: true });
});

app.get("/api/status", (_req, res) => {
  res.json({
    authRequired: authRequired(),
    scrapboxConfigured: scrapboxConfigured(),
    scrapboxProject: config.scrapbox.project || null,
    mock: !scrapboxConfigured(),
    integrations: integrationStatus(),
    destinations: DESTINATIONS,
  });
});

app.post("/api/preview", (req, res) => {
  try {
    const markdown = readMarkdown(req.body);
    const article = parseArticle(markdown, readMeta(req.body));
    res.json({
      meta: article.meta,
      suggested: suggestDestinations(article.meta.title, article.body),
      html: renderMarkdown(article.body),
      scrapboxLines: markdownToScrapboxLines(article.meta.title, article.body),
      markdown: article.markdown,
    });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.post("/api/save", async (req, res) => {
  try {
    const result = await saveAndMaybeSyndicate({
      markdown: readMarkdown(req.body),
      meta: readMeta(req.body),
      syndicate: false,
    });
    res.status(result.scrapbox.ok ? 200 : 502).json(result);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.post("/api/publish", async (req, res) => {
  try {
    const result = await saveAndMaybeSyndicate({
      markdown: readMarkdown(req.body),
      meta: readMeta(req.body),
      syndicate: true,
    });
    const syndicationFailed = result.syndications.some((item) => !item.ok);
    const status = !result.scrapbox.ok || syndicationFailed ? 502 : 200;
    res.status(status).json(result);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.get("/api/pages/:title", async (req, res) => {
  try {
    const loaded = await loadFromScrapbox(req.params.title);
    if (!loaded) {
      res.status(404).json({ error: "ページが見つかりません" });
      return;
    }
    res.json(loaded);
  } catch (error) {
    res.status(502).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.get("/mock/:destination/:title", async (req, res) => {
  const html = await readMockHtml(req.params.destination, req.params.title);
  if (!html) {
    res.status(404).send("not found");
    return;
  }
  res.type("html").send(html);
});

app.get("/local/scrapbox/:title", async (req, res) => {
  const html = await readLocalPageHtml(req.params.title);
  if (!html) {
    res.status(404).send("not found");
    return;
  }
  res.type("html").send(html);
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

app.listen(config.port, config.host, () => {
  console.log(`blog-easer listening on http://${config.host}:${config.port}`);
});

function readMarkdown(body: unknown): string {
  if (!body || typeof body !== "object" || typeof (body as { markdown?: unknown }).markdown !== "string") {
    throw new Error("markdown が必要です");
  }
  const markdown = (body as { markdown: string }).markdown;
  if (!markdown.trim()) throw new Error("本文が空です");
  if (markdown.length > 200_000) throw new Error("本文が長すぎます");
  return markdown;
}

function readMeta(body: unknown): Partial<ArticleMeta> | undefined {
  if (!body || typeof body !== "object") return undefined;
  const meta = (body as { meta?: unknown }).meta;
  if (!meta || typeof meta !== "object") return undefined;
  const input = meta as Record<string, unknown>;
  const destinations = Array.isArray(input.destinations)
    ? input.destinations.filter((item): item is Destination =>
        typeof item === "string" && (DESTINATIONS as readonly string[]).includes(item),
      )
    : undefined;
  return {
    title: typeof input.title === "string" ? input.title : undefined,
    destinations,
    tags: Array.isArray(input.tags) ? input.tags.map(String) : undefined,
    draft: typeof input.draft === "boolean" ? input.draft : undefined,
    emoji: typeof input.emoji === "string" ? input.emoji : undefined,
    slug: typeof input.slug === "string" ? input.slug : undefined,
    type: input.type === "idea" ? "idea" : input.type === "tech" ? "tech" : undefined,
    xText: typeof input.xText === "string" ? input.xText : undefined,
  };
}
