import type { RequestHandler } from "express";
import type { Db } from "../../db/client";
import type { AssignmentsService } from "../assignments";
import type { AuditRecorder } from "../audit";
import type { EquipmentService } from "../equipment";
import type { UsersService } from "../users";
import { createImportExportRouter } from "./import-export.routes";
import { createImportExportService } from "./import-export.service";

export type { ImportExportService } from "./import-export.service";

/** API publique du module : import (aperçu, import, catégories), export, et son routeur. */
export function createImportExportModule(deps: {
  db: Db;
  audit: AuditRecorder;
  equipment: Pick<EquipmentService, "importPort" | "listForExport">;
  users: Pick<UsersService, "matchActiveByName">;
  assignments: Pick<AssignmentsService, "assignNewEquipment" | "currentAssignees">;
  authenticate: RequestHandler;
}) {
  const service = createImportExportService(deps);
  return { service, router: createImportExportRouter(service, deps.authenticate) };
}
