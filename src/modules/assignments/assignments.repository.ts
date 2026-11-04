import type { Prisma } from "@prisma/client";
import type { Db } from "../../db/client";
import { toSkipTake } from "../../shared/pagination";
import type { ActiveAssignmentChecker, AssigneeKind } from "../../shared/ports";
import type { AssignmentListQuery } from "./assignments.schemas";

type Client = Db | Prisma.TransactionClient;

/** Requêtes Prisma du module `assignments`. Les méthodes à `client` s'exécutent dans la transaction de l'appelant. */
export function createAssignmentsRepository(db: Db) {
  return {
    // ----- Comptages (contrat ActiveAssignmentChecker)
    countActiveForAssignees: (kind: AssigneeKind, ids: string[]) =>
      db.assignment.count({ where: { status: "ACTIVE", assigneeType: kind, assigneeId: { in: ids } } }),
    countActiveForEquipment: (equipmentId: string) => db.assignment.count({ where: { status: "ACTIVE", equipmentId } }),

    // ----- Lectures
    async list(q: AssignmentListQuery) {
      const where: Prisma.AssignmentWhereInput = {
        ...(q.equipmentId ? { equipmentId: q.equipmentId } : {}),
        ...(q.assigneeType ? { assigneeType: q.assigneeType } : {}),
        ...(q.assigneeId ? { assigneeId: q.assigneeId } : {}),
        ...(q.status ? { status: q.status } : {}),
      };
      const [items, total] = await Promise.all([
        db.assignment.findMany({ where, orderBy: { [q.sortBy]: q.sortOrder }, ...toSkipTake(q), include: { returnRecord: true } }),
        db.assignment.count({ where }),
      ]);
      return { items, total };
    },

    findById: (id: string, client: Client = db) =>
      client.assignment.findUnique({ where: { id }, include: { returnRecord: true } }),

    /** Une entrée par équipement actuellement affecté. */
    listActive: () => db.assignment.findMany({ where: { status: "ACTIVE" }, orderBy: { assignedAt: "desc" } }),

    activeForEquipments: (equipmentIds: string[]) =>
      equipmentIds.length
        ? db.assignment.findMany({ where: { status: "ACTIVE", equipmentId: { in: equipmentIds } } })
        : Promise.resolve([]),

    // ----- Écritures (transaction fournie par le service)
    createMany: (rows: Prisma.AssignmentUncheckedCreateInput[], client: Client) =>
      Promise.all(rows.map((data) => client.assignment.create({ data }))),

    /** Termine une affectation seulement si elle est encore ACTIVE ; renvoie le nombre de lignes modifiées (0 ou 1). */
    async endActive(id: string, status: "RETURNED" | "TRANSFERRED", client: Client) {
      const result = await client.assignment.updateMany({
        where: { id, status: "ACTIVE" },
        data: { status, endedAt: new Date() },
      });
      return result.count;
    },

    createReturn: (data: Prisma.ReturnUncheckedCreateInput, client: Client) => client.return.create({ data }),
    createTransfer: (data: Prisma.TransferUncheckedCreateInput, client: Client) => client.transfer.create({ data }),
  };
}

export type AssignmentsRepository = ReturnType<typeof createAssignmentsRepository>;

/** Implémentation du contrat `ActiveAssignmentChecker` consommé par users, organization et equipment (D3). */
export function createActiveAssignmentChecker(repository: Pick<AssignmentsRepository, "countActiveForAssignees" | "countActiveForEquipment">): ActiveAssignmentChecker {
  return {
    countActiveForAssignees: (kind, ids) => (ids.length ? repository.countActiveForAssignees(kind, ids) : Promise.resolve(0)),
    countActiveForEquipment: (equipmentId) => repository.countActiveForEquipment(equipmentId),
  };
}
