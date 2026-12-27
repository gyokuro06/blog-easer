function env(name: string): string {
  return (process.env[name] ?? "").trim();
}

function flag(name: string, fallback = false): boolean {
  const value = env(name).toLowerCase();
  if (!value) return fallback;
  return value === "1" || value === "true" || value === "yes";
}

export const config = {
  port: Number(env("PORT") || "8080"),
  host: env("HOST") || "0.0.0.0",
  appPassword: env("APP_PASSWORD"),
  dataDir: env("DATA_DIR") || "./data",
  scrapbox: {
    origin: env("SCRAPBOX_ORIGIN") || "https://scrapbox.io",
    project: env("SCRAPBOX_PROJECT"),
    pat: env("COSENSE_PAT"),
    serviceAccount: env("COSENSE_SERVICE_ACCOUNT"),
  },
  hatena: {
    id: env("HATENA_ID"),
    apiKey: env("HATENA_API_KEY"),
    blogId: env("HATENA_BLOG_ID"),
  },
  qiita: {
    token: env("QIITA_TOKEN"),
  },
  zenn: {
    githubToken: env("GITHUB_TOKEN"),
    repo: env("ZENN_REPO"),
    branch: env("ZENN_BRANCH") || "main",
  },
  x: {
    userAccessToken: env("X_USER_ACCESS_TOKEN"),
    apiKey: env("X_API_KEY"),
    apiSecret: env("X_API_SECRET"),
    accessToken: env("X_ACCESS_TOKEN"),
    accessTokenSecret: env("X_ACCESS_TOKEN_SECRET"),
    longPost: flag("X_LONG_POST"),
  },
};

export function scrapboxConfigured(): boolean {
  return Boolean(
    config.scrapbox.project && (config.scrapbox.pat || config.scrapbox.serviceAccount),
  );
}

export function destinationConfigured(destination: string): boolean {
  switch (destination) {
    case "scrapbox":
      return scrapboxConfigured();
    case "hatena":
      return Boolean(config.hatena.id && config.hatena.apiKey && config.hatena.blogId);
    case "qiita":
      return Boolean(config.qiita.token);
    case "zenn":
      return Boolean(config.zenn.githubToken && config.zenn.repo);
    case "x":
      return Boolean(
        config.x.userAccessToken ||
          (config.x.apiKey &&
            config.x.apiSecret &&
            config.x.accessToken &&
            config.x.accessTokenSecret),
      );
    default:
      return false;
  }
}
