import { Router, type RequestHandler } from "express";
import type { Db } from "../../db/client";
import { authorize } from "../../shared/auth/middleware";
import { isAllowed } from "../../shared/auth/permissions";
import { ok } from "../../shared/response";
import { createDashboardRepository } from "./dashboard.repository";
import { createDashboardService } from "./dashboard.service";

export type { DashboardService } from "./dashboard.service";

/**
 * Lecture seule : une seule route. Il n'existe volontairement aucune route de reconstruction des indicateurs
 * (`POST /dashboard/kpis/rebuild` répond 404), puisque rien n'est stocké.
 */
export function createDashboardModule(deps: { db: Db; authenticate: RequestHandler; ghostCount?: () => Promise<number> }) {
  const service = createDashboardService(createDashboardRepository(deps.db));
  const router = Router();
  router.get("/dashboard/kpis", deps.authenticate, authorize("dashboard:read"), async (req, res) => {
    // Les équipements fantômes viennent des inventaires : seuls les rôles qui peuvent les lire reçoivent ce compteur.
    const canSeeGhosts = deps.ghostCount !== undefined && req.user !== undefined && isAllowed("inventory:read", req.user.role);
    ok(res, await service.getKpis(canSeeGhosts ? { ghostEquipments: await deps.ghostCount!() } : {}));
  });
  return { service, router };
}
