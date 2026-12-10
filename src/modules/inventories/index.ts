import type { RequestHandler } from "express";
import type { Db } from "../../db/client";
import type { AssignmentsService } from "../assignments";
import type { AuditRecorder } from "../audit";
import type { OrganizationService } from "../organization";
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
  users: Pick<UsersService, "displayNames" | "idsOfDepartment">;
  organization: Pick<OrganizationService, "getDepartment" | "positionIdsOf">;
  assignments: Pick<AssignmentsService, "activeEquipmentIdsOf">;
  authenticate: RequestHandler;
}) {
  const repository = createInventoriesRepository(deps.db);
  const service = createInventoriesService({
    db: deps.db,
    repository,
    equipment: deps.equipment,
    users: deps.users,
    audit: deps.audit,
    scope: {
      getDepartment: (id) => deps.organization.getDepartment(id),
      positionIdsOf: (id) => deps.organization.positionIdsOf(id),
      userIdsOf: (id) => deps.users.idsOfDepartment(id),
      activeEquipmentIdsOf: (groups) => deps.assignments.activeEquipmentIdsOf(groups),
    },
  });
  return { service, router: createInventoriesRouter(service, deps.authenticate) };
}
