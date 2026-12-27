import assert from "node:assert/strict";
import test from "node:test";
import { parseArticle, suggestDestinations, zennSlug } from "../src/article.js";
import { extractMarkdownFromScrapbox, markdownToScrapboxLines } from "../src/markdown-to-scrapbox.js";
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
    },
  });
  assert.equal(text, "公開しました");
});
