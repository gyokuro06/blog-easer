# blog-easer

blog-easer: Edit Anywhere, Syndicate Everywhere, Relaxed

ブラウザで記事の材料になるメモを残し、そのメモを見ながら Markdown の記事を書き、まず Scrapbox に保存してから、内容に合わせて Scrapbox 公開・はてなブログ・Zenn・Qiita・X へ配信するための小さなアプリです。Kubernetes 上で動かす前提で作っています。

置き場はブログ専用の Scrapbox プロジェクトです。メモと記事はリンクでゆるくつながります。

## できること

- 一覧を起点にする。メモと記事の新規作成と編集は一覧から開く。記事の書きかけは記事ごとに残る。投稿は、その記事から進む
- 一覧はメモと記事をタブで切り替え、メモを開くと本文と関連ページを読める
- 記事を書いている途中でも、ページを移らずに関連を開ける。リンク済みの記事、推奨メモ、リンクしていない記事を分けて出す
- メモ画面で記事の材料を保存する
- 開いたメモを、いまの記事の材料やリンクにできる
- 関連するメモや記事の候補を、Scrapbox の検索と 1 hop / 2 hop から出し、選んだものだけリンクする
- 候補を開くと本文に加えて関連ページも読める
- 記事に使ったメモへ使用済みの印を付け、Scrapbox の記事ページ末尾に材料リンクを残す
- Web 画面で Markdown を編集し、プレビューと Scrapbox 記法を確認する
- 保存時は必ず Scrapbox にページを作る、または同じタイトルのページを更新する
- 本文の傾向から配信先を提案し、先に配信先を選んでから、その媒体に必要な項目だけを順に入力する
- はてなブログは AtomPub、Qiita は公式 API、Zenn は GitHub 連携リポジトリへの push、X は API v2 で投稿する
- 認証情報が無い配信先はモック投稿としてローカルに記録し、画面から結果を開ける

## 記事の書き方

画面のタイトル・タグ・配信先は、保存時に front matter へ書き戻します。

```markdown
---
title: Kubernetesでブログを楽に出す
destinations:
  - scrapbox
  - zenn
  - qiita
tags:
  - kubernetes
draft: true
emoji: 📝
slug: k8s-blog-easer
type: tech
x_text: 新しい記事を書きました
---

# Kubernetesでブログを楽に出す

本文は普通の Markdown です。
```

配信の流れは次のとおりです。

1. Scrapbox に保存する
2. 選んだ配信先へ出す
3. 公開 URL を Scrapbox ページの front matter に書き戻す

`draft: true` のあいだ、はてなブログと Qiita は下書き、Zenn は `published: false`、X は投稿しません。

内容からの候補は次の目安です。

- 短いメモ: Scrapbox と X
- コードや技術語がある記事: Scrapbox と Zenn と Qiita
- それ以外: Scrapbox とはてなブログ

## ローカルで動かす

```bash
cp .env.example .env
npm install
npm test
npm run dev
```

ブラウザで `http://127.0.0.1:8080/` を開きます。メモは一覧の「メモを書く」か、開いたメモの「このメモを編集」から書きます。記事は一覧の記事タブにある「記事を書く」か、一覧の記事から開きます。保存前の書きかけは、記事ごとに記事一覧へ出ます。記事画面の「関連を見る」では、リンク済みの記事、推奨メモ、リンクしていない記事を分けて見られます。投稿は記事画面の「投稿へ」から進みます。メモの詳細は一覧から開きます。`.env` を読む処理は入れていません。必要な値は環境変数で渡してください。

```bash
set -a
source .env
set +a
npm run dev
```

## Kubernetes

イメージを作り、Secret と ConfigMap を自分の値に置き換えてから適用します。

```bash
docker build -t blog-easer:latest .
kubectl apply -k k8s
```

`k8s/secret.example.yaml` は置き換え用のひな形です。本番の値を Git に入れないでください。Ingress の host は `blog-easer.local` です。

画面のパスワードは `APP_PASSWORD` です。クラスタの外に出す場合は必ず設定してください。

### 必要な認証情報

| 用途 | 環境変数 |
| --- | --- |
| Scrapbox | `SCRAPBOX_PROJECT`, `COSENSE_PAT` または `COSENSE_SERVICE_ACCOUNT` |
| はてなブログ | `HATENA_ID`, `HATENA_API_KEY`, `HATENA_BLOG_ID` |
| Qiita | `QIITA_TOKEN`（`write_qiita`） |
| Zenn | `GITHUB_TOKEN`, `ZENN_REPO`, `ZENN_BRANCH` |
| X | `X_USER_ACCESS_TOKEN`、または OAuth 1.0a の4点 |

Scrapbox への書き込みは Cosense の Personal Access Token と `page-edit-for-ai` API を使います。PAT は [ユーザー設定](https://scrapbox.io/settings/personal-access-tokens) から発行します。`connect.sid` は使いません。

関連候補は、Cosense の Agent Skill と同じ見方に寄せています。タイトルのベクトル検索、本文の全文検索、見つかったページの 1 hop / 2 hop を辿り、選んだページだけを `[タイトル]` でつなぎます。候補を開くと、本文だけでなく関連ページも表示します。認証情報が無いあいだは、ローカル保管のリンクを同じように辿ります。

Zenn の記事投稿用公式 REST API は記事向けには使わず、連携済み GitHub リポジトリの `articles/` へ Markdown を置きます。

## 今後

- 既存記事の再配信と更新
- 外部ブログへ出す本文には、材料メモへのリンクを含めない
