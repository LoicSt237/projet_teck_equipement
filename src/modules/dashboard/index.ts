import { Router, type RequestHandler } from "express";
import type { Db } from "../../db/client";
import { authorize } from "../../shared/auth/middleware";
import { ok } from "../../shared/response";
import { createDashboardRepository } from "./dashboard.repository";
import { createDashboardService } from "./dashboard.service";

export type { DashboardService } from "./dashboard.service";

/**
 * Lecture seule : une seule route. Il n'existe volontairement aucune route de reconstruction des indicateurs
 * (`POST /dashboard/kpis/rebuild` répond 404), puisque rien n'est stocké.
 */
export function createDashboardModule(deps: { db: Db; authenticate: RequestHandler }) {
  const service = createDashboardService(createDashboardRepository(deps.db));
  const router = Router();
  router.get("/dashboard/kpis", deps.authenticate, authorize("dashboard:read"), async (_req, res) => {
    ok(res, await service.getKpis());
  });
  return { service, router };
}
