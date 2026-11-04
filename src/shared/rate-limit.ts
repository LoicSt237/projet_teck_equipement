import { rateLimit } from "express-rate-limit";
import type { RequestHandler } from "express";
import type { Config } from "../config";

function limiter(max: number, windowMs: number, message: string): RequestHandler {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ success: false, error: { code: "RATE_LIMITED", message } });
    },
  });
}

export interface Limiters {
  global: RequestHandler;
  auth: RequestHandler;
  publicSheet: RequestHandler;
}

/** Trois limiteurs : global, authentification (plus strict) et fiche publique (plus strict). */
export function createLimiters(config: Pick<Config, "RATE_LIMIT_GLOBAL" | "RATE_LIMIT_AUTH" | "RATE_LIMIT_PUBLIC" | "RATE_LIMIT_WINDOW_MS">): Limiters {
  const w = config.RATE_LIMIT_WINDOW_MS;
  return {
    global: limiter(config.RATE_LIMIT_GLOBAL, w, "Trop de requêtes, réessayez plus tard"),
    auth: limiter(config.RATE_LIMIT_AUTH, w, "Trop de tentatives, réessayez plus tard"),
    publicSheet: limiter(config.RATE_LIMIT_PUBLIC, w, "Trop de requêtes, réessayez plus tard"),
  };
}
