import { Router, type RequestHandler } from "express";
import { publicRoute } from "../../shared/auth/middleware";
import { ok } from "../../shared/response";
import type { FileStorage } from "../../shared/storage/file-storage";
import type { AssignmentsService } from "../assignments";
import type { EquipmentService } from "../equipment";
import { createPublicSheetService } from "./public-sheet.service";

export type { PublicSheet, PublicSheetService } from "./public-sheet.service";

/**
 * Fiche d'identification en lecture seule, SANS connexion (scan d'un QR code). Déclarée explicitement publique et
 * soumise à son propre limiteur de débit, plus strict que celui des routes authentifiées.
 */
export function createPublicSheetModule(deps: {
  equipment: Pick<EquipmentService, "statusPort">;
  assignments: Pick<AssignmentsService, "currentAssignees">;
  storage: FileStorage;
  publicLimiter: RequestHandler;
}) {
  const service = createPublicSheetService(deps);
  const router = Router();
  router.get("/public/equipments/:id", publicRoute(), deps.publicLimiter, async (req, res) => {
    ok(res, await service.get(String(req.params.id)));
  });
  return { service, router };
}
