import type { Prisma } from "@prisma/client";
import type { Db } from "../../db/client";
import { AppError } from "../../shared/errors";
import { verifyPassword } from "../../shared/passwords";
import type { AuditRecorder } from "../audit";

export type PurgeList = "equipments" | "categories" | "users" | "departments" | "positions";

/** Module d'audit par liste (les catégories sont journalisées avec le parc, comme leur création). */
const AUDIT: Record<PurgeList, { action: string; module: string; entity: string }> = {
  equipments: { action: "EQUIPMENT_LIST_PURGED", module: "equipment", entity: "Equipment" },
  categories: { action: "CATEGORY_LIST_PURGED", module: "equipment", entity: "Category" },
  users: { action: "USER_LIST_PURGED", module: "users", entity: "User" },
  departments: { action: "DEPARTMENT_LIST_PURGED", module: "organization", entity: "Department" },
  positions: { action: "POSITION_LIST_PURGED", module: "organization", entity: "Position" },
};

/**
 * Vidage d'une liste entière. Opération destructrice et irréversible : le mot de passe de l'administrateur est revérifié ici
 * (et non seulement par le client), chaque vidage est une seule transaction et laisse une trace d'audit sans secret.
 */
export function createPurgeService({ db, audit }: { db: Db; audit: AuditRecorder }) {
  async function confirmPassword(actorId: string, password: string) {
    const actor = await db.user.findUnique({ where: { id: actorId }, select: { passwordHash: true, isActive: true } });
    const valid = actor?.isActive ? await verifyPassword(password, actor.passwordHash) : false;
    if (!valid) throw AppError.unauthorized("INVALID_PASSWORD", "Mot de passe incorrect");
  }

  async function activeAssignments(where: Prisma.AssignmentWhereInput): Promise<number> {
    return db.assignment.count({ where: { status: "ACTIVE", ...where } });
  }

  const purgers: Record<PurgeList, (actorId: string) => Promise<number>> = {
    // Supprime aussi tout ce qui référence les équipements (restreint par clé étrangère).
    async equipments() {
      return db.$transaction(async (tx) => {
        await tx.inventoryItem.deleteMany();
        await tx.return.deleteMany();
        await tx.transfer.deleteMany();
        await tx.assignment.deleteMany();
        return (await tx.equipment.deleteMany()).count;
      });
    },

    async categories() {
      const equipments = await db.equipment.count();
      if (equipments > 0) {
        throw AppError.conflict("CATEGORY_LIST_HAS_EQUIPMENTS", `Impossible de vider les catégories : ${equipments} équipement(s) y sont encore rattaché(s)`, { equipments });
      }
      return (await db.category.deleteMany()).count;
    },

    // Tous les utilisateurs sauf les administrateurs et le compte connecté.
    async users(actorId) {
      const where: Prisma.UserWhereInput = { role: { not: "ADMIN" }, id: { not: actorId } };
      const ids = (await db.user.findMany({ where, select: { id: true } })).map((u) => u.id);
      const active = await activeAssignments({ assigneeType: "USER", assigneeId: { in: ids } });
      if (active > 0) {
        throw AppError.conflict("USER_LIST_HAS_ACTIVE_ASSIGNMENTS", `Impossible de vider les utilisateurs : ${active} affectation(s) active(s) les concernent`, { activeAssignments: active });
      }
      return db.$transaction(async (tx) => {
        await tx.refreshToken.deleteMany({ where: { userId: { in: ids } } });
        await tx.transfer.deleteMany({ where: { toUserId: { in: ids } } });
        return (await tx.user.deleteMany({ where: { id: { in: ids } } })).count;
      });
    },

    // Les postes d'un département disparaissent avec lui : une affectation active sur l'un ou l'autre bloque.
    async departments() {
      const active = await activeAssignments({ assigneeType: { in: ["DEPARTMENT", "POSITION"] } });
      if (active > 0) {
        throw AppError.conflict("DEPARTMENT_LIST_HAS_ACTIVE_ASSIGNMENTS", `Impossible de vider les départements : ${active} affectation(s) active(s) les concernent`, { activeAssignments: active });
      }
      return (await db.department.deleteMany()).count;
    },

    async positions() {
      const active = await activeAssignments({ assigneeType: "POSITION" });
      if (active > 0) {
        throw AppError.conflict("POSITION_LIST_HAS_ACTIVE_ASSIGNMENTS", `Impossible de vider les postes : ${active} affectation(s) active(s) les concernent`, { activeAssignments: active });
      }
      return (await db.position.deleteMany()).count;
    },
  };

  return {
    async purge(list: PurgeList, actorId: string, password: string): Promise<{ deletedCount: number }> {
      await confirmPassword(actorId, password);
      const deletedCount = await purgers[list](actorId);
      const entry = AUDIT[list];
      await audit.record({ action: entry.action, module: entry.module, entity: entry.entity, entityId: "all", actorId, metadata: { deletedCount } });
      return { deletedCount };
    },
  };
}

export type PurgeService = ReturnType<typeof createPurgeService>;
