import type { RequestHandler } from "express";
import type { Db } from "../../db/client";
import type { AuditRecorder } from "../audit";
import type { UsersService } from "../users";
import { createAuthRepository } from "./auth.repository";
import { createAuthRouter } from "./auth.routes";
import { createAuthService } from "./auth.service";
import type { TokenService } from "./auth.tokens";

export type { AuthService } from "./auth.service";
export { createTokenService } from "./auth.tokens";
export type { TokenConfig, TokenService } from "./auth.tokens";

/** API publique du module : vérification des jetons d'accès, révocation de sessions et routeur. */
export function createAuthModule(deps: {
  db: Db;
  audit: AuditRecorder;
  users: Pick<UsersService, "registerEmployee" | "findCredentialsByEmail" | "findCredentialsById" | "setPassword" | "get">;
  tokens: TokenService;
  accessTokenTtl: string;
  bcryptRounds: number;
  authLimiter: RequestHandler;
  authenticate: RequestHandler;
}) {
  const repository = createAuthRepository(deps.db);
  const service = createAuthService({
    repository,
    tokens: deps.tokens,
    users: deps.users,
    audit: deps.audit,
    bcryptRounds: deps.bcryptRounds,
    accessTokenTtl: deps.accessTokenTtl,
  });
  return {
    service,
    sessions: service.sessionRevoker,
    router: createAuthRouter(service, { authenticate: deps.authenticate, authLimiter: deps.authLimiter }),
  };
}
