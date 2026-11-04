import { Router, type RequestHandler } from "express";
import { authorize } from "../../shared/auth/middleware";
import { AppError } from "../../shared/errors";
import { ok, paginated } from "../../shared/response";
import { validate } from "../../shared/validate";
import type { AuditRepository } from "./audit.repository";
import { auditIdParams, auditListQuery, type AuditListQuery } from "./audit.schemas";

/** Résout des identifiants d'utilisateurs en noms d'affichage (injecté : `audit` n'importe aucun autre module). */
export type ActorNameResolver = (ids: string[]) => Promise<Map<string, string>>;

type Row = Awaited<ReturnType<AuditRepository["list"]>>["items"][number];

export function createAuditQueryService(repository: AuditRepository, resolveActorNames: ActorNameResolver) {
  /** Un nom enregistré à l'écriture prime ; sinon on le résout à la lecture, en une seule requête pour la page. */
  async function withActorNames(rows: Row[]) {
    const ids = [...new Set(rows.filter((r) => !r.actorName && r.actorId).map((r) => r.actorId as string))];
    const names = ids.length ? await resolveActorNames(ids) : new Map<string, string>();
    return rows.map((r) => ({ ...r, actorName: r.actorName ?? (r.actorId ? (names.get(r.actorId) ?? null) : null) }));
  }

  return {
    async list(q: AuditListQuery) {
      const { items, total } = await repository.list(q);
      return { items: await withActorNames(items), total };
    },
    async get(id: string) {
      const row = await repository.findById(id);
      if (!row) throw AppError.notFound("AUDIT_ENTRY_NOT_FOUND", "Entrée d'audit introuvable");
      return (await withActorNames([row]))[0]!;
    },
    summary: () => repository.summary(),
  };
}

export type AuditQueryService = ReturnType<typeof createAuditQueryService>;

/**
 * Consultation seule. Il n'existe volontairement AUCUNE route d'écriture, de modification ou de suppression : le
 * journal ne peut être alimenté que par le code interne (`POST /audit-logs` répond 404).
 */
export function createAuditRouter(service: AuditQueryService, authenticate: RequestHandler) {
  const router = Router();

  router.get("/audit-logs", authenticate, authorize("audit:read"), validate({ query: auditListQuery }), async (req, res) => {
    const q = req.query as unknown as AuditListQuery;
    const { items, total } = await service.list(q);
    paginated(res, items, q.page, q.limit, total);
  });

  // Route statique avant « /audit-logs/:id ».
  router.get("/audit-logs/summary", authenticate, authorize("audit:read"), async (_req, res) => {
    ok(res, await service.summary());
  });

  router.get("/audit-logs/:id", authenticate, authorize("audit:read"), validate({ params: auditIdParams }), async (req, res) => {
    ok(res, await service.get(String(req.params.id)));
  });

  return router;
}
