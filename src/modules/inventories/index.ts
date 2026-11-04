import type { RequestHandler } from "express";
import type { Db } from "../../db/client";
import type { AuditRecorder } from "../audit";
import type { EquipmentService } from "../equipment";
import type { UsersService } from "../users";
import { createInventoriesRepository } from "./inventories.repository";
import { createInventoriesRouter } from "./inventories.routes";
import { createInventoriesService } from "./inventories.service";

export type { InventoriesService } from "./inventories.service";

/** API publique du module : son service et son routeur. */
export function createInventoriesModule(deps: {
  db: Db;
  audit: AuditRecorder;
  equipment: Pick<EquipmentService, "statusPort">;
  users: Pick<UsersService, "displayNames">;
  authenticate: RequestHandler;
}) {
  const repository = createInventoriesRepository(deps.db);
  const service = createInventoriesService({
    db: deps.db,
    repository,
    equipment: deps.equipment,
    users: deps.users,
    audit: deps.audit,
  });
  return { service, router: createInventoriesRouter(service, deps.authenticate) };
}
