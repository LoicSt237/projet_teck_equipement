import type { NextFunction, Request, RequestHandler, Response } from "express";
import { AppError } from "../errors";
import { type Action, type Role, isAllowed } from "./permissions";

export interface AuthUser {
  id: string;
  role: Role;
  email?: string;
}

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthUser;
  }
}

/** Vérifie un jeton d'accès et renvoie l'utilisateur, ou lève une erreur / renvoie null. */
export type TokenVerifier = (token: string) => AuthUser | null;

export const GUARD = Symbol.for("teck.guard");
export const PUBLIC = Symbol.for("teck.public");

type Marked = RequestHandler & { [GUARD]?: string; [PUBLIC]?: true };

function mark<T extends RequestHandler>(handler: T, key: typeof GUARD, value: string): T;
function mark<T extends RequestHandler>(handler: T, key: typeof PUBLIC, value: true): T;
function mark(handler: RequestHandler, key: typeof GUARD | typeof PUBLIC, value: string | true) {
  (handler as Marked)[key as typeof GUARD] = value as string;
  return handler;
}

/** Extrait le jeton Bearer et renseigne req.user ; 401 sinon. */
export function authenticate(verify: TokenVerifier): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      return next(AppError.unauthorized());
    }
    const user = verify(header.slice("Bearer ".length).trim());
    if (!user) {
      return next(AppError.unauthorized("INVALID_TOKEN", "Jeton invalide ou expiré"));
    }
    req.user = user;
    next();
  };
}

/** Garde de rôle : 403 si le rôle de l'appelant n'est pas autorisé pour l'action. */
export function authorize(action: Action): RequestHandler {
  const handler: RequestHandler = (req, _res, next) => {
    if (!req.user) return next(AppError.unauthorized());
    if (!isAllowed(action, req.user.role)) return next(AppError.forbidden());
    next();
  };
  return mark(handler, GUARD, action);
}

/** Déclare explicitement une route publique (inscription, connexion, fiche publique, santé). */
export function publicRoute(): RequestHandler {
  const handler: RequestHandler = (_req, _res, next) => next();
  return mark(handler, PUBLIC, true);
}

/**
 * Règle « propriétaire ou administrateur » : autorise si l'appelant est ADMIN
 * ou si le résolveur renvoie son propre identifiant.
 */
export function ownerOrAdmin(resolveOwnerId: (req: Request) => string | undefined): RequestHandler {
  const handler: RequestHandler = (req, _res, next) => {
    if (!req.user) return next(AppError.unauthorized());
    if (req.user.role === "ADMIN") return next();
    if (resolveOwnerId(req) === req.user.id) return next();
    next(AppError.forbidden());
  };
  return mark(handler, GUARD, "owner-or-admin");
}

/** Utilisateur authentifié de la requête ; à n'appeler que derrière `authenticate`. */
export function actorOf(req: Request): AuthUser {
  if (!req.user) throw AppError.unauthorized();
  return req.user;
}

/**
 * Autorise le propriétaire de la ressource, ou tout rôle autorisé pour `action`.
 * Sert aux lectures du type « sa propre fiche, ou celle d'un autre si l'on gère les utilisateurs ».
 */
export function ownerOrAllowed(action: Action, resolveOwnerId: (req: Request) => string | undefined): RequestHandler {
  const handler: RequestHandler = (req, _res, next) => {
    if (!req.user) return next(AppError.unauthorized());
    if (resolveOwnerId(req) === req.user.id || isAllowed(action, req.user.role)) return next();
    next(AppError.forbidden());
  };
  return mark(handler, GUARD, `owner-or:${action}`);
}

/** Route réservée aux utilisateurs connectés, sans restriction de rôle (ex. sa propre fiche). */
export function authenticatedOnly(): RequestHandler {
  const handler: RequestHandler = (req, _res, next) => (req.user ? next() : next(AppError.unauthorized()));
  return mark(handler, GUARD, "authenticated");
}
