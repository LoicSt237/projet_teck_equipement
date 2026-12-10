import { Router, type RequestHandler } from "express";
import { actorOf, authenticatedOnly, publicRoute } from "../../shared/auth/middleware";
import { ok } from "../../shared/response";
import { validate } from "../../shared/validate";
import { changePasswordSchema, loginSchema, refreshSchema, registerSchema, verifyPasswordSchema } from "./auth.schemas";
import type { AuthService } from "./auth.service";

/**
 * Routes d'authentification. Les routes publiques sont déclarées explicitement (`publicRoute`) et soumises
 * au limiteur strict `authLimiter` ; la vérification du mot de passe exige un jeton d'accès.
 */
export function createAuthRouter(service: AuthService, deps: { authenticate: RequestHandler; authLimiter: RequestHandler }) {
  const router = Router();
  const { authenticate, authLimiter } = deps;

  router.post("/auth/register", publicRoute(), authLimiter, validate({ body: registerSchema }), async (req, res) => {
    ok(res, await service.register(req.body), 201);
  });

  router.post("/auth/login", publicRoute(), authLimiter, validate({ body: loginSchema }), async (req, res) => {
    ok(res, await service.login(req.body));
  });

  router.post("/auth/refresh", publicRoute(), authLimiter, validate({ body: refreshSchema }), async (req, res) => {
    ok(res, await service.refresh(req.body.refreshToken));
  });

  router.post("/auth/logout", publicRoute(), authLimiter, validate({ body: refreshSchema }), async (req, res) => {
    await service.logout(req.body.refreshToken);
    ok(res, { loggedOut: true });
  });

  router.patch(
    "/auth/password",
    authenticate,
    authenticatedOnly(),
    authLimiter,
    validate({ body: changePasswordSchema }),
    async (req, res) => {
      ok(res, await service.changePassword(actorOf(req).id, req.body));
    },
  );

  router.post(
    "/auth/verify-password",
    authenticate,
    authenticatedOnly(),
    validate({ body: verifyPasswordSchema }),
    async (req, res) => {
      ok(res, await service.verifyCurrentPassword(actorOf(req).id, req.body.password));
    },
  );

  return router;
}
