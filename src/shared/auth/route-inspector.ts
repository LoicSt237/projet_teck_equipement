import type { Express } from "express";
import { GUARD, PUBLIC } from "./middleware";

export interface RouteInfo {
  method: string;
  path: string;
  guard?: string;
  public: boolean;
}

interface Layer {
  route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
  name?: string;
  handle: { stack?: Layer[] } & Record<symbol, unknown>;
  matchers?: unknown[];
  path?: string;
}

/** Parcourt récursivement les routeurs Express 5 et décrit chaque route (méthode, chemin, garde). */
export function listRoutes(app: Express, prefix = ""): RouteInfo[] {
  const router = (app as unknown as { router?: { stack: Layer[] } }).router;
  if (!router) return [];
  return walk(router.stack, prefix);
}

function walk(stack: Layer[], prefix: string): RouteInfo[] {
  const out: RouteInfo[] = [];
  for (const layer of stack) {
    if (layer.route) {
      const handlers = layer.route.stack.map((s) => s.handle as Record<symbol, unknown>);
      const guard = handlers.map((h) => h[GUARD] as string | undefined).find(Boolean);
      const isPublic = handlers.some((h) => h[PUBLIC] === true);
      for (const method of Object.keys(layer.route.methods)) {
        out.push({ method: method.toUpperCase(), path: prefix + layer.route.path, guard, public: isPublic });
      }
    } else if (layer.handle?.stack) {
      out.push(...walk(layer.handle.stack, prefix + (layer.path ?? "")));
    }
  }
  return out;
}

/** Routes sans garde ni déclaration publique — doit toujours être vide. */
export function unguardedRoutes(app: Express): RouteInfo[] {
  return listRoutes(app).filter((r) => !r.guard && !r.public);
}
