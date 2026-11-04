import type { RequestHandler } from "express";
import type { Db } from "../../db/client";
import type { ActiveAssignmentChecker } from "../../shared/ports";
import type { FileStorage } from "../../shared/storage/file-storage";
import type { AuditRecorder } from "../audit";
import { createEquipmentRepository } from "./equipment.repository";
import { createEquipmentRouter } from "./equipment.routes";
import { createEquipmentService } from "./equipment.service";

export type { EquipmentService } from "./equipment.service";
export { categoryKey } from "./equipment.service";
export type { DbOrTx } from "./equipment.repository";
export type { EquipmentStatus } from "./equipment.schemas";

/** API publique du module : son service (pour assignments, import-export, public-sheet...) et son routeur. */
export function createEquipmentModule(deps: {
  db: Db;
  audit: AuditRecorder;
  activeAssignments: ActiveAssignmentChecker;
  storage: FileStorage;
  authenticate: RequestHandler;
}) {
  const repository = createEquipmentRepository(deps.db);
  const service = createEquipmentService({
    repository,
    audit: deps.audit,
    activeAssignments: deps.activeAssignments,
    storage: deps.storage,
  });
  return { service, router: createEquipmentRouter(service, deps.authenticate) };
}
