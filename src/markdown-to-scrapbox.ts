const FENCE = /^```([\w+-]*)\s*$/;

export function markdownToScrapboxLines(title: string, markdown: string): string[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [title];
  let inFence = false;
  let fenceLang = "";

  for (const raw of lines) {
    const fence = raw.match(FENCE);
    if (fence) {
      if (!inFence) {
        inFence = true;
        fenceLang = fence[1] || "txt";
        out.push(`code:${safeCodeName(fenceLang)}`);
      } else {
        inFence = false;
        fenceLang = "";
      }
      continue;
    }

    if (inFence) {
      out.push(` ${raw}`);
      continue;
    }

    out.push(convertBlockLine(raw));
  }

  if (inFence) {
    out.push("");
  }

  return out;
}

function convertBlockLine(line: string): string {
  if (!line.trim()) return "";

  const heading = line.match(/^(#{1,6})\s+(.*)$/);
  if (heading) {
    const level = Math.min(heading[1].length, 3);
    return `[${"*".repeat(level)} ${convertInline(heading[2])}]`;
  }

  if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
    return "[***]";
  }

  const quote = line.match(/^>\s?(.*)$/);
  if (quote) {
    return `> ${convertInline(quote[1])}`;
  }

  const unordered = line.match(/^(\s*)([-*+])\s+(.*)$/);
  if (unordered) {
    const depth = Math.floor(unordered[1].replace(/\t/g, "  ").length / 2) + 1;
    return `${" ".repeat(depth)}${convertInline(unordered[3])}`;
  }

  const ordered = line.match(/^(\s*)\d+[.)]\s+(.*)$/);
  if (ordered) {
    const depth = Math.floor(ordered[1].replace(/\t/g, "  ").length / 2) + 1;
    return `${" ".repeat(depth)}${convertInline(ordered[2])}`;
  }

  const imageOnly = line.match(/^!\[([^\]]*)\]\(([^)]+)\)\s*$/);
  if (imageOnly) {
    return `[${imageOnly[2]}]`;
  }

  return convertInline(line);
}

function convertInline(text: string): string {
  let result = text;

  result = result.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, _alt, url: string) => `[${url}]`);
  result = result.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, url: string) => {
    if (label === url) return `[${url}]`;
    return `[${label} ${url}]`;
  });
  result = result.replace(/\*\*([^*]+)\*\*/g, "[[$1]]");
  result = result.replace(/__([^_]+)__/g, "[[$1]]");
  result = result.replace(/(^|[^\*])\*([^*\n]+)\*(?!\*)/g, "$1[[$2]]");
  return result;
}

function safeCodeName(lang: string): string {
  const cleaned = lang.replace(/[^\w+-]/g, "") || "txt";
  return `${cleaned}.txt`;
}

export function buildScrapboxPage(options: {
  title: string;
  markdown: string;
  body: string;
  destinations: string[];
  tags: string[];
  draft: boolean;
  sources?: string[];
  links?: string[];
}): string[] {
  const header = [
    options.title,
    "",
    ["#blog-easer", ...options.tags.map((tag) => `#${sanitizeTag(tag)}`)].join(" "),
    `destinations: ${options.destinations.map((d) => `[${d}]`).join(" ")}`,
    `status: ${options.draft ? "draft" : "ready"}`,
    "",
  ];
  const rendered = markdownToScrapboxLines(options.title, options.body).slice(1);
  const materials = linkSection("材料", options.sources ?? []);
  const related = linkSection("関連", options.links ?? []);
  const source = ["", "code:article.md", ...options.markdown.replace(/\r\n/g, "\n").split("\n").map((line) => `\t${line}`)];
  return [...header, ...rendered, ...materials, ...related, ...source];
}

export function buildMemoPage(options: {
  title: string;
  body: string;
  tags: string[];
  links: string[];
  usedIn: string[];
}): string[] {
  const markdown = [`# ${options.title}`, "", options.body.trimEnd(), ""].join("\n");
  return [
    options.title,
    "",
    ["#blog-easer-memo", ...options.tags.map((tag) => `#${sanitizeTag(tag)}`)].join(" "),
    ...linkSection("関連", options.links),
    ...linkSection("使った記事", options.usedIn),
    "",
    ...markdownToScrapboxLines(options.title, options.body).slice(1),
    "",
    "code:memo.md",
    ...markdown.split("\n").map((line) => `\t${line}`),
  ];
}

export function extractMemoBody(lines: string[]): string | null {
  const markdown = extractCodeBlock(lines, "code:memo.md");
  if (!markdown) return null;
  return markdown.replace(/^#\s+.+\n+/, "").trimEnd();
}

function linkSection(label: string, titles: string[]): string[] {
  if (titles.length === 0) return [];
  return ["", `${label}:`, ...titles.map((title) => ` [${title}]`)];
}

function extractCodeBlock(lines: string[], marker: string): string | null {
  const start = lines.findIndex((line) => line === marker);
  if (start < 0) return null;
  const collected: string[] = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    if (line.startsWith("\t") || line.startsWith(" ")) {
      collected.push(line.slice(1));
      continue;
    }
    if (line === "") {
      collected.push("");
      continue;
    }
    break;
  }
  return collected.join("\n").replace(/\n+$/, "") + "\n";
}

export function extractMarkdownFromScrapbox(lines: string[]): string | null {
  return extractCodeBlock(lines, "code:article.md");
}

function sanitizeTag(tag: string): string {
  return tag.replace(/[\[\]#\s]/g, "");
}
