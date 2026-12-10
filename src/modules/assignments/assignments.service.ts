import type { Db } from "../../db/client";
import type { AuthUser } from "../../shared/auth/middleware";
import { AppError } from "../../shared/errors";
import { isUniqueViolation } from "../../shared/prisma-errors";
import type { AuditRecorder } from "../audit";
import type { EquipmentService } from "../equipment";
import type { OrganizationService } from "../organization";
import type { UsersService } from "../users";
import type { AssignmentsRepository } from "./assignments.repository";
import type {
  AssigneeType,
  AssignmentCreate,
  AssignmentListQuery,
  BulkAssignment,
  ReturnInput,
  TransferInput,
} from "./assignments.schemas";

export interface AssignmentsDeps {
  db: Db;
  repository: AssignmentsRepository;
  equipment: Pick<EquipmentService, "statusPort">;
  users: Pick<UsersService, "get" | "displayNames">;
  organization: Pick<OrganizationService, "getDepartment" | "getPosition" | "departmentNames" | "positionNames">;
  audit: AuditRecorder;
}

interface Refusal {
  equipmentId: string;
  code: "EQUIPMENT_NOT_FOUND" | "EQUIPMENT_NOT_AVAILABLE";
  message: string;
}

type AssignmentRow = NonNullable<Awaited<ReturnType<AssignmentsRepository["findById"]>>>;

export function createAssignmentsService({ db, repository, equipment, users, organization, audit }: AssignmentsDeps) {
  const notFound = () => AppError.notFound("ASSIGNMENT_NOT_FOUND", "Affectation introuvable");
  const notActive = () => AppError.conflict("ASSIGNMENT_NOT_ACTIVE", "Cette affectation n'est plus active");
  const alreadyReturned = () => AppError.conflict("ASSIGNMENT_ALREADY_RETURNED", "Cette affectation a déjà été retournée");
  const beneficiaryNotFound = () => AppError.notFound("BENEFICIARY_NOT_FOUND", "Bénéficiaire introuvable");
  const beneficiaryInactive = () => AppError.conflict("BENEFICIARY_INACTIVE", "Le bénéficiaire est inactif");

  /** Le bénéficiaire doit exister et être actif ; sinon l'affectation est refusée et l'équipement garde son statut. */
  async function validateBeneficiary(type: AssigneeType, id: string) {
    try {
      if (type === "USER") {
        const user = await users.get(id);
        if (!user.isActive) throw beneficiaryInactive();
      } else if (type === "DEPARTMENT") {
        const department = await organization.getDepartment(id);
        if (!department.isActive) throw beneficiaryInactive();
      } else {
        await organization.getPosition(id);
      }
    } catch (error) {
      if (error instanceof AppError && error.status === 404) throw beneficiaryNotFound();
      throw error;
    }
  }

  /** Ajoute le nom de l'équipement et du bénéficiaire (3 requêtes en lot, jamais une par ligne). */
  async function enrich(rows: AssignmentRow[] | Awaited<ReturnType<AssignmentsRepository["listActive"]>>) {
    const ids = (type: AssigneeType) => rows.filter((r) => r.assigneeType === type).map((r) => r.assigneeId);
    const [equipmentRows, userNames, departmentNames, positionNames] = await Promise.all([
      rows.length ? equipment.statusPort.findByIds([...new Set(rows.map((r) => r.equipmentId))]) : Promise.resolve([]),
      users.displayNames(ids("USER")),
      organization.departmentNames(ids("DEPARTMENT")),
      organization.positionNames(ids("POSITION")),
    ]);
    const equipmentById = new Map(equipmentRows.map((e) => [e.id, e]));
    const names = { USER: userNames, DEPARTMENT: departmentNames, POSITION: positionNames };
    return rows.map((row) => ({
      ...row,
      equipmentName: equipmentById.get(row.equipmentId)?.name ?? null,
      serialNumber: equipmentById.get(row.equipmentId)?.serialNumber ?? null,
      assigneeName: names[row.assigneeType].get(row.assigneeId) ?? null,
    }));
  }

  /** Refus : 404 pour un équipement inconnu (cas unitaire), sinon conflit détaillé. */
  function refusalError(refused: Refusal[], bulk: boolean) {
    if (bulk) {
      return AppError.conflict("BULK_ASSIGNMENT_REFUSED", "Affectation groupée refusée : aucun équipement n'a été modifié", {
        refused,
      });
    }
    const first = refused[0]!;
    if (first.code === "EQUIPMENT_NOT_FOUND") return AppError.notFound("EQUIPMENT_NOT_FOUND", first.message);
    return AppError.conflict("EQUIPMENT_NOT_AVAILABLE", first.message, { refused });
  }

  /**
   * Création unitaire ou groupée : UNE transaction qui valide, réserve les équipements, crée toutes les affectations
   * ou annule tout (D7). La réservation conditionnelle et l'index unique partiel garantissent qu'un équipement n'a
   * jamais deux affectations actives, même sous requêtes concurrentes.
   */
  async function assign(
    equipmentIds: string[],
    target: Pick<AssignmentCreate, "assigneeType" | "assigneeId" | "expectedReturnAt" | "conditionOnAssign" | "notes">,
    actor: AuthUser,
    bulk: boolean,
  ) {
    const ids = [...new Set(equipmentIds)];
    await validateBeneficiary(target.assigneeType, target.assigneeId);

    const concurrent = (): Refusal[] =>
      ids.map((equipmentId) => ({
        equipmentId,
        code: "EQUIPMENT_NOT_AVAILABLE",
        message: "Équipement devenu indisponible pendant l'opération",
      }));

    let created;
    try {
      created = await db.$transaction(async (tx) => {
        const found = new Map((await equipment.statusPort.findByIds(ids, tx)).map((e) => [e.id, e]));
        const refused: Refusal[] = [];
        for (const equipmentId of ids) {
          const item = found.get(equipmentId);
          if (!item) {
            refused.push({ equipmentId, code: "EQUIPMENT_NOT_FOUND", message: "Équipement introuvable" });
          } else if (item.status !== "AVAILABLE") {
            refused.push({
              equipmentId,
              code: "EQUIPMENT_NOT_AVAILABLE",
              message: `Équipement « ${item.name} » indisponible (statut ${item.status})`,
            });
          }
        }
        if (refused.length) throw refusalError(refused, bulk);

        const claimed = await equipment.statusPort.claimAvailable(ids, tx);
        if (claimed !== ids.length) throw refusalError(concurrent(), bulk);

        return repository.createMany(
          ids.map((equipmentId) => ({
            equipmentId,
            assigneeType: target.assigneeType,
            assigneeId: target.assigneeId,
            status: "ACTIVE" as const,
            expectedReturnAt: target.expectedReturnAt ?? null,
            conditionOnAssign: target.conditionOnAssign ?? null,
            notes: target.notes ?? null,
            assignedById: actor.id,
          })),
          tx,
        );
      });
    } catch (error) {
      // Filet de sécurité : l'index unique partiel a refusé une seconde affectation active.
      if (isUniqueViolation(error)) throw refusalError(concurrent(), bulk);
      throw error;
    }

    // Une seule entrée d'audit par opération, même groupée.
    await audit.record({
      action: "ASSIGNMENTS_CREATED",
      module: "assignments",
      entity: "Assignment",
      actorId: actor.id,
      metadata: {
        equipmentIds: ids,
        count: ids.length,
        assigneeType: target.assigneeType,
        assigneeId: target.assigneeId,
      },
    });
    return enrich(created as AssignmentRow[]);
  }

  const service = {
    /** Affectation d'un seul équipement. */
    async create(input: AssignmentCreate, actor: AuthUser) {
      const { equipmentId, ...target } = input;
      const [assignment] = await assign([equipmentId], target, actor, false);
      return assignment!;
    },

    /** Affectation groupée atomique : si un équipement est refusé, aucun statut ne change. */
    async createBulk(input: BulkAssignment, actor: AuthUser) {
      const { equipmentIds, ...target } = input;
      const assignments = await assign(equipmentIds, target, actor, true);
      return { count: assignments.length, assignments };
    },

    async transfer(id: string, input: TransferInput, actor: AuthUser) {
      const current = await repository.findById(id);
      if (!current) throw notFound();
      if (current.status !== "ACTIVE") throw notActive();
      await validateBeneficiary("USER", input.toUserId);
      if (current.assigneeType === "USER" && current.assigneeId === input.toUserId) {
        throw AppError.badRequest("L'équipement est déjà affecté à cet utilisateur", [
          { field: "toUserId", message: "Destinataire identique au détenteur actuel" },
        ]);
      }

      const created = await db.$transaction(async (tx) => {
        // Le passage ACTIVE -> TRANSFERRED doit précéder la création de la nouvelle affectation active.
        if ((await repository.endActive(id, "TRANSFERRED", tx)) === 0) throw notActive();
        const [next] = await repository.createMany(
          [
            {
              equipmentId: current.equipmentId,
              assigneeType: "USER",
              assigneeId: input.toUserId,
              status: "ACTIVE",
              expectedReturnAt: current.expectedReturnAt,
              assignedById: actor.id,
            },
          ],
          tx,
        );
        await repository.createTransfer(
          {
            fromAssignmentId: id,
            toAssignmentId: next!.id,
            fromUserId: current.assigneeType === "USER" ? current.assigneeId : null,
            toUserId: input.toUserId,
            reason: input.reason ?? null,
          },
          tx,
        );
        return next!;
      });

      await audit.record({
        action: "ASSIGNMENT_TRANSFERRED",
        module: "assignments",
        entity: "Assignment",
        entityId: id,
        actorId: actor.id,
        metadata: { equipmentId: current.equipmentId, toUserId: input.toUserId, newAssignmentId: created.id },
      });
      const [enriched] = await enrich([(await repository.findById(created.id))!]);
      return enriched!;
    },

    async returnEquipment(id: string, input: ReturnInput, actor: AuthUser) {
      const current = await repository.findById(id);
      if (!current) throw notFound();
      if (current.status === "RETURNED") throw alreadyReturned();
      if (current.status !== "ACTIVE") throw notActive();

      await db.$transaction(async (tx) => {
        if ((await repository.endActive(id, "RETURNED", tx)) === 0) throw alreadyReturned();
        await repository.createReturn(
          { assignmentId: id, condition: input.condition, notes: input.notes ?? null, returnedById: actor.id },
          tx,
        );
        // Bon état : l'équipement redevient disponible ; endommagé ou perdu : il passe en maintenance.
        await equipment.statusPort.setStatus(
          [current.equipmentId],
          input.condition === "GOOD" ? "AVAILABLE" : "IN_MAINTENANCE",
          tx,
        );
      });

      await audit.record({
        action: "ASSIGNMENT_RETURNED",
        module: "assignments",
        entity: "Assignment",
        entityId: id,
        actorId: actor.id,
        metadata: { equipmentId: current.equipmentId, condition: input.condition },
      });
      const [enriched] = await enrich([(await repository.findById(id))!]);
      return enriched!;
    },

    async get(id: string) {
      const row = await repository.findById(id);
      if (!row) throw notFound();
      const [enriched] = await enrich([row]);
      return enriched!;
    },

    async list(q: AssignmentListQuery) {
      const { items, total } = await repository.list(q);
      return { items: await enrich(items), total };
    },

    /** Une entrée par équipement actuellement affecté. */
    async activeSummary() {
      const rows = await enrich(await repository.listActive());
      return rows.map((r) => ({
        assignmentId: r.id,
        equipmentId: r.equipmentId,
        equipmentName: r.equipmentName,
        serialNumber: r.serialNumber,
        assigneeType: r.assigneeType,
        assigneeId: r.assigneeId,
        assigneeName: r.assigneeName,
        assignedAt: r.assignedAt,
        expectedReturnAt: r.expectedReturnAt,
      }));
    },

    /**
     * Affecte à des utilisateurs des équipements créés DANS la transaction de l'appelant (import) : ils sont encore
     * sans affectation, donc pas de contrôle de disponibilité ; le statut passe à ASSIGNED. Renvoie le nombre créé.
     */
    async assignNewEquipment(items: { equipmentId: string; userId: string }[], actor: AuthUser, tx: Parameters<AssignmentsRepository["createMany"]>[1]) {
      if (!items.length) return 0;
      await repository.createMany(
        items.map(({ equipmentId, userId }) => ({
          equipmentId,
          assigneeType: "USER" as const,
          assigneeId: userId,
          status: "ACTIVE" as const,
          assignedById: actor.id,
          notes: "Affectation automatique à l'import",
        })),
        tx,
      );
      await equipment.statusPort.setStatus(items.map((i) => i.equipmentId), "ASSIGNED", tx);
      return items.length;
    },

    /** Équipements actuellement détenus par ces bénéficiaires (campagne d'inventaire par service). */
    activeEquipmentIdsOf: (groups: { userIds: string[]; positionIds: string[]; departmentIds: string[] }) => repository.activeEquipmentIdsOf(groups),

    /** Bénéficiaire actuel de plusieurs équipements (fiche publique, export) : equipmentId -> { type, name }. */
    async currentAssignees(equipmentIds: string[]) {
      const rows = await enrich(await repository.activeForEquipments(equipmentIds));
      return new Map(rows.map((r) => [r.equipmentId, { type: r.assigneeType, name: r.assigneeName, id: r.assigneeId }]));
    },
  };

  return service;
}

export type AssignmentsService = ReturnType<typeof createAssignmentsService>;
