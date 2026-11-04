import type { Prisma } from "@prisma/client";
import type { Db } from "../../db/client";
import { toSkipTake } from "../../shared/pagination";
import type { AuditListQuery } from "./audit.schemas";

export interface AuditEntryInput {
  action: string;
  module: string;
  entity?: string | null;
  entityId?: string | null;
  actorId?: string | null;
  actorName?: string | null;
  metadata?: Prisma.InputJsonValue;
}

export function createAuditRepository(db: Db) {
  return {
    create(entry: AuditEntryInput) {
      return db.auditLog.create({
        data: {
          action: entry.action,
          module: entry.module,
          entity: entry.entity ?? null,
          entityId: entry.entityId ?? null,
          actorId: entry.actorId ?? null,
          actorName: entry.actorName ?? null,
          metadata: entry.metadata ?? undefined,
        },
      });
    },

    /** Du plus récent au plus ancien. `date` (AAAA-MM-JJ, UTC) ne garde que les entrées de ce jour. */
    async list(q: AuditListQuery) {
      const where = auditWhere(q);
      const [items, total] = await Promise.all([
        db.auditLog.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], ...toSkipTake(q) }),
        db.auditLog.count({ where }),
      ]);
      return { items, total };
    },

    findById: (id: string) => db.auditLog.findUnique({ where: { id } }),

    /** Compteurs en agrégation SQL : total, aujourd'hui (UTC), répartition par module, échecs de connexion du jour. */
    async summary() {
      const startOfDay = new Date();
      startOfDay.setUTCHours(0, 0, 0, 0);
      const [total, today, byModule, failedLogins] = await Promise.all([
        db.auditLog.count(),
        db.auditLog.count({ where: { createdAt: { gte: startOfDay } } }),
        db.auditLog.groupBy({ by: ["module"], _count: { _all: true } }),
        db.auditLog.count({ where: { action: "LOGIN_FAILED", createdAt: { gte: startOfDay } } }),
      ]);
      return { total, today, failedLoginsToday: failedLogins, byModule: Object.fromEntries(byModule.map((m) => [m.module, m._count._all])) };
    },
  };
}

export function auditWhere(q: Pick<AuditListQuery, "search" | "category" | "date" | "actorId">): Prisma.AuditLogWhereInput {
  const where: Prisma.AuditLogWhereInput = {};
  if (q.category) where.module = q.category;
  if (q.actorId) where.actorId = q.actorId;
  if (q.date) {
    const start = new Date(`${q.date}T00:00:00.000Z`);
    where.createdAt = { gte: start, lt: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
  }
  if (q.search) {
    where.OR = [
      { action: { contains: q.search, mode: "insensitive" } },
      { entity: { contains: q.search, mode: "insensitive" } },
      { entityId: { contains: q.search, mode: "insensitive" } },
      { actorName: { contains: q.search, mode: "insensitive" } },
    ];
  }
  return where;
}

export type AuditRepository = ReturnType<typeof createAuditRepository>;
