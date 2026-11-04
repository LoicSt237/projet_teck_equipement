import type { RequestHandler } from "express";
import type { Db } from "../../db/client";
import type { AuditRecorder } from "../audit";
import type { EquipmentService } from "../equipment";
import type { OrganizationService } from "../organization";
import type { UsersService } from "../users";
import { createActiveAssignmentChecker, createAssignmentsRepository } from "./assignments.repository";
import { createAssignmentsRouter } from "./assignments.routes";
import { createAssignmentsService } from "./assignments.service";

export type { AssignmentsService } from "./assignments.service";

/**
 * Vérificateur d'affectations actives, construit EN PREMIER : users, organization et equipment en dépendent,
 * alors que le service d'affectation dépend lui-même de ces modules (inversion de dépendance, D3).
 */
export function createAssignmentChecker(db: Db) {
  return createActiveAssignmentChecker(createAssignmentsRepository(db));
}

/** API publique du module : service (import, export, fiche publique, tableau de bord) et routeur. */
export function createAssignmentsModule(deps: {
  db: Db;
  audit: AuditRecorder;
  equipment: Pick<EquipmentService, "statusPort">;
  users: Pick<UsersService, "get" | "displayNames">;
  organization: Pick<OrganizationService, "getDepartment" | "getPosition" | "departmentNames" | "positionNames">;
  authenticate: RequestHandler;
}) {
  const repository = createAssignmentsRepository(deps.db);
  const service = createAssignmentsService({
    db: deps.db,
    repository,
    equipment: deps.equipment,
    users: deps.users,
    organization: deps.organization,
    audit: deps.audit,
  });
  return { service, router: createAssignmentsRouter(service, deps.authenticate) };
}
