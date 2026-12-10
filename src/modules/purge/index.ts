import { Router, type RequestHandler } from "express";
import { z } from "zod";
import type { Db } from "../../db/client";
import { actorOf, authorize } from "../../shared/auth/middleware";
import { ok } from "../../shared/response";
import { validate } from "../../shared/validate";
import type { AuditRecorder } from "../audit";
import { createPurgeService, type PurgeList } from "./purge.service";

export type { PurgeService } from "./purge.service";

const purgeBody = z.object({ password: z.string({ error: "Mot de passe requis" }).min(1, "Mot de passe requis").max(128) });

const ROUTES: Array<[string, PurgeList]> = [
  ["/equipments/purge", "equipments"],
  ["/categories/purge", "categories"],
  ["/users/purge", "users"],
  ["/departments/purge", "departments"],
  ["/positions/purge", "positions"],
];

/**
 * Vidage des listes (ADMIN seulement, mot de passe revérifié). Monté AVANT les routeurs des listes : « /…/purge » ne doit
 * jamais être lu comme « /…/:id ». Le limiteur des routes d'authentification s'applique (essais de mot de passe).
 */
export function createPurgeModule(deps: { db: Db; audit: AuditRecorder; authenticate: RequestHandler; limiter: RequestHandler }) {
  const service = createPurgeService(deps);
  const router = Router();
  for (const [path, list] of ROUTES) {
    router.post(path, deps.authenticate, authorize("list:purge"), deps.limiter, validate({ body: purgeBody }), async (req, res) => {
      ok(res, await service.purge(list, actorOf(req).id, req.body.password));
    });
  }
  return { service, router };
}
