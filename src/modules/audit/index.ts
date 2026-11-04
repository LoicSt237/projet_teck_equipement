import type { RequestHandler } from "express";
import type { Db } from "../../db/client";
import { createAuditQueryService, createAuditRouter, type ActorNameResolver } from "./audit.query";
import { createAuditRepository } from "./audit.repository";

export { createAuditRepository } from "./audit.repository";
export type { AuditEntryInput, AuditRepository } from "./audit.repository";
export { createAuditService } from "./audit.service";
export type { AuditRecorder } from "./audit.service";
export type { ActorNameResolver } from "./audit.query";

/** Consultation du journal : service et routeur (lecture seule). L'écriture passe par `AuditRecorder`. */
export function createAuditQueryModule(deps: { db: Db; authenticate: RequestHandler; resolveActorNames: ActorNameResolver }) {
  const service = createAuditQueryService(createAuditRepository(deps.db), deps.resolveActorNames);
  return { service, router: createAuditRouter(service, deps.authenticate) };
}
