import type { RequestHandler } from "express";
import type { Db } from "../../db/client";
import type { ActiveAssignmentChecker, SessionRevoker } from "../../shared/ports";
import type { FileStorage } from "../../shared/storage/file-storage";
import type { AuditRecorder } from "../audit";
import type { OrganizationService } from "../organization";
import { createUsersRepository } from "./users.repository";
import { createUsersRouter } from "./users.routes";
import { createUsersService } from "./users.service";

export type { UsersService } from "./users.service";

/** API publique du module : son service (pour auth et assignments) et son routeur (pour app.ts). */
export function createUsersModule(deps: {
  db: Db;
  audit: AuditRecorder;
  organization: Pick<OrganizationService, "assertPlacement">;
  activeAssignments: ActiveAssignmentChecker;
  sessions: SessionRevoker;
  storage: FileStorage;
  bcryptRounds: number;
  authenticate: RequestHandler;
}) {
  const repository = createUsersRepository(deps.db);
  const service = createUsersService({ ...deps, repository });
  return { service, router: createUsersRouter(service, deps.authenticate) };
}
