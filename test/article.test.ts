import assert from "node:assert/strict";
import test from "node:test";
import { parseArticle, suggestDestinations, zennSlug } from "../src/article.js";
import { buildScrapboxPage, extractMarkdownFromScrapbox, markdownToScrapboxLines } from "../src/markdown-to-scrapbox.js";
import { searchQueries, suggestFromLocalGraph, suggestRelated } from "../src/catalog.js";
import { buildPostText } from "../src/destinations/x.js";
import { publishMock } from "../src/mock.js";

test("front matter から配信先を読む", () => {
  const article = parseArticle(`---
title: Kubernetes入門
destinations: [scrapbox, zenn, qiita]
tags: [k8s]
draft: true
---

# Kubernetes入門

本文です。
`);
  assert.equal(article.meta.title, "Kubernetes入門");
  assert.deepEqual(article.meta.destinations, ["scrapbox", "zenn", "qiita"]);
  assert.equal(article.meta.draft, true);
});

test("技術記事は Zenn と Qiita を候補にする", () => {
  const suggested = suggestDestinations("APIメモ", "```ts\nconsole.log(1)\n```\n実装した");
  assert.deepEqual(suggested, ["scrapbox", "zenn", "qiita"]);
});

test("短いメモは X を候補にする", () => {
  const suggested = suggestDestinations("ひとこと", "今日の学びを短く残す。");
  assert.deepEqual(suggested, ["scrapbox", "x"]);
});

test("Markdown を Scrapbox 記法へ変換する", () => {
  const lines = markdownToScrapboxLines("見出し", "# 見出し\n\n**太字** と [リンク](https://example.com)\n\n- 項目\n");
  assert.equal(lines[0], "見出し");
  assert.ok(lines.includes("[* 見出し]"));
  assert.ok(lines.some((line) => line.includes("[[太字]]")));
  assert.ok(lines.some((line) => line.includes("[リンク https://example.com]")));
  assert.ok(lines.includes(" 項目"));
});

test("Scrapbox ページから元の Markdown を取り出せる", () => {
  const markdown = "---\ntitle: hi\n---\n\nhello\n";
  const page = ["hi", "code:article.md", ...markdown.trimEnd().split("\n").map((line) => `\t${line}`)];
  assert.equal(extractMarkdownFromScrapbox(page)?.trim(), markdown.trim());
});

test("Zenn slug は 12 文字以上にする", () => {
  const slug = zennSlug("短い");
  assert.ok(slug.length >= 12);
  assert.match(slug, /^[a-z0-9-_]+$/);
});

test("日本語タイトルでも記事ごとに違う slug になる", () => {
  const first = parseArticle("本文", { title: "再確認メモ" });
  const second = parseArticle("本文", { title: "別の記事" });
  assert.notEqual(first.meta.slug, second.meta.slug);
  assert.notEqual(first.meta.slug, "article");
});

test("保存用 front matter は絵文字をそのまま書く", () => {
  const article = parseArticle("# hi\n\nhello", { title: "hi", emoji: "📝", destinations: ["scrapbox"] });
  assert.match(article.markdown, /emoji: 📝/);
  assert.doesNotMatch(article.markdown, /\\U0001F4DD/);
});

test("認証情報が無い配信先はモック投稿になる", async () => {
  const article = parseArticle("# モック確認\n\nKubernetes のメモ", {
    title: "モック確認",
    destinations: ["scrapbox", "qiita"],
    draft: true,
  });
  const result = await publishMock("qiita", article);
  assert.equal(result.ok, true);
  assert.equal(result.skipped, undefined);
  assert.match(result.url ?? "", /^\/mock\/qiita\//);
  assert.match(result.message, /モック/);
});

test("記事ページの末尾に材料メモへのリンクを残す", () => {
  const lines = buildScrapboxPage({
    title: "記事",
    markdown: "# 記事\n\n本文",
    body: "# 記事\n\n本文",
    destinations: ["scrapbox"],
    tags: ["k8s"],
    draft: true,
    sources: ["材料メモ"],
    links: ["関連記事"],
  });
  assert.ok(lines.includes("材料:"));
  assert.ok(lines.includes(" [材料メモ]"));
  assert.ok(lines.includes(" [関連記事]"));
  assert.equal(lines.includes("材料メモの本文"), false);
});

test("Scrapbox 検索用の問いをタイトルとタグから作る", () => {
  const queries = searchQueries({
    title: "Kubernetes入門",
    body: "Pod の再起動を見る",
    tags: ["k8s"],
  });
  assert.ok(queries.includes("Kubernetes入門"));
  assert.ok(queries.includes("k8s"));
  assert.ok(queries.length >= 2);
  assert.ok(queries.length <= 6);
});

test("ローカルでもリンクを 1 hop と 2 hop 辿って候補にする", () => {
  const items = suggestFromLocalGraph(
    { title: "新しい記事", body: "Kubernetes の入口", tags: ["k8s"] },
    [
      {
        kind: "memo",
        title: "Podのメモ",
        tags: ["k8s"],
        excerpt: "Pod の再起動",
        usedIn: [],
        links: ["クラスタ"],
        updatedAt: "",
      },
      {
        kind: "page",
        title: "クラスタ",
        tags: [],
        excerpt: "ノードの集まり",
        usedIn: [],
        links: ["運用メモ"],
        updatedAt: "",
      },
      {
        kind: "memo",
        title: "運用メモ",
        tags: [],
        excerpt: "夜中の再起動",
        usedIn: [],
        links: [],
        updatedAt: "",
      },
    ],
  );
  assert.equal(items.some((item) => item.title === "クラスタ" && item.reason?.startsWith("1 hop")), true);
  assert.equal(items.some((item) => item.title === "運用メモ" && item.reason?.startsWith("2 hop")), true);
});

test("関連候補は同じタグを優先する", () => {
  const items = suggestRelated(
    { title: "新しい記事", body: "Kubernetes の入口", tags: ["k8s"] },
    [
      {
        kind: "memo",
        title: "Podのメモ",
        tags: ["k8s"],
        excerpt: "Pod の再起動",
        usedIn: [],
        updatedAt: "",
      },
      {
        kind: "memo",
        title: "料理メモ",
        tags: ["food"],
        excerpt: "味噌汁",
        usedIn: [],
        updatedAt: "",
      },
    ],
  );
  assert.equal(items[0]?.title, "Podのメモ");
  assert.equal(items.some((item) => item.title === "料理メモ"), false);
});

test("X 投稿文はタイトルを使う", () => {
  const text = buildPostText({
    markdown: "",
    body: "本文",
    meta: {
      title: "公開しました",
      destinations: ["scrapbox", "x"],
      tags: [],
      draft: false,
      emoji: "📝",
      slug: "published-note",
      type: "idea",
      xText: "",
      published: {},
      sources: [],
      links: [],
    },
  });
  assert.equal(text, "公開しました");
});
