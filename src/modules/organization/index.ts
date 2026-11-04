import type { RequestHandler } from "express";
import type { Db } from "../../db/client";
import type { ActiveAssignmentChecker } from "../../shared/ports";
import type { AuditRecorder } from "../audit";
import { createOrganizationRepository } from "./organization.repository";
import { createOrganizationRouter } from "./organization.routes";
import { createOrganizationService } from "./organization.service";

export type { OrganizationService } from "./organization.service";

/** API publique du module : son service (pour les autres modules) et son routeur (pour app.ts). */
export function createOrganizationModule(deps: {
  db: Db;
  audit: AuditRecorder;
  activeAssignments: ActiveAssignmentChecker;
  authenticate: RequestHandler;
}) {
  const repository = createOrganizationRepository(deps.db);
  const service = createOrganizationService({ repository, audit: deps.audit, activeAssignments: deps.activeAssignments });
  return { service, router: createOrganizationRouter(service, deps.authenticate) };
}
