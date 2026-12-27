import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { config } from "./config.js";

const COOKIE = "blog_easer_session";

export function authRequired(): boolean {
  return Boolean(config.appPassword);
}

export function issueSessionCookie(): string {
  const token = sign("ok");
  return `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`;
}

export function clearSessionCookie(): string {
  return `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

export function checkPassword(password: string): boolean {
  if (!config.appPassword) return true;
  const left = Buffer.from(password);
  const right = Buffer.from(config.appPassword);
  if (left.length !== right.length) {
    timingSafeEqual(right, right);
    return false;
  }
  return timingSafeEqual(left, right);
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!authRequired()) {
    next();
    return;
  }
  if (
    req.path === "/healthz" ||
    req.path === "/api/login" ||
    req.path === "/login" ||
    req.path === "/login.js" ||
    req.path === "/styles.css"
  ) {
    next();
    return;
  }
  if (isAuthed(req)) {
    next();
    return;
  }
  if (req.path.startsWith("/api/")) {
    res.status(401).json({ error: "ログインが必要です" });
    return;
  }
  res.redirect("/login");
}

function isAuthed(req: Request): boolean {
  const cookie = req.headers.cookie ?? "";
  const match = cookie.match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`));
  if (!match?.[1]) return false;
  const expected = sign("ok");
  const actual = match[1];
  const left = Buffer.from(actual);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function sign(value: string): string {
  return createHmac("sha256", config.appPassword || "blog-easer").update(value).digest("hex");
}
