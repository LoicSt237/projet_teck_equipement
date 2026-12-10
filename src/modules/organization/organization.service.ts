import { AppError } from "../../shared/errors";
import { isUniqueViolation } from "../../shared/prisma-errors";
import type { ActiveAssignmentChecker } from "../../shared/ports";
import type { AuditRecorder } from "../audit";
import type { OrganizationRepository } from "./organization.repository";
import type {
  DepartmentCreate,
  DepartmentListQuery,
  DepartmentUpdate,
  PositionCreate,
  PositionListQuery,
  PositionUpdate,
} from "./organization.schemas";

export interface OrganizationDeps {
  repository: OrganizationRepository;
  audit: AuditRecorder;
  activeAssignments: ActiveAssignmentChecker;
}

export function createOrganizationService({ repository, audit, activeAssignments }: OrganizationDeps) {
  const departmentNotFound = () => AppError.notFound("DEPARTMENT_NOT_FOUND", "Département introuvable");
  const positionNotFound = () => AppError.notFound("POSITION_NOT_FOUND", "Poste introuvable");
  const departmentConflict = () => AppError.conflict("DEPARTMENT_ALREADY_EXISTS", "Un département porte déjà ce nom");
  const positionConflict = () =>
    AppError.conflict("POSITION_ALREADY_EXISTS", "Ce département possède déjà un poste de ce nom");

  const service = {
    // ---------------- Départements ----------------
    listDepartments: (q: DepartmentListQuery) => repository.listDepartments(q),

    async getDepartment(id: string) {
      const department = await repository.findDepartment(id);
      if (!department) throw departmentNotFound();
      return department;
    },

    async createDepartment(input: DepartmentCreate, actorId: string) {
      if (await repository.findDepartmentByName(input.name)) throw departmentConflict();
      try {
        const created = await repository.createDepartment(input);
        await audit.record({
          action: "DEPARTMENT_CREATED",
          module: "organization",
          entity: "Department",
          entityId: created.id,
          actorId,
        });
        return created;
      } catch (error) {
        if (isUniqueViolation(error)) throw departmentConflict();
        throw error;
      }
    },

    async updateDepartment(id: string, input: DepartmentUpdate, actorId: string) {
      await service.getDepartment(id);
      if (input.name) {
        const same = await repository.findDepartmentByName(input.name);
        if (same && same.id !== id) throw departmentConflict();
      }
      try {
        const updated = await repository.updateDepartment(id, input);
        await audit.record({
          action: "DEPARTMENT_UPDATED",
          module: "organization",
          entity: "Department",
          entityId: id,
          actorId,
          metadata: { fields: Object.keys(input) },
        });
        return updated;
      } catch (error) {
        if (isUniqueViolation(error)) throw departmentConflict();
        throw error;
      }
    },

    /** Identifiants des postes d'un département existant (périmètre d'une campagne d'inventaire par service). */
    async positionIdsOf(departmentId: string) {
      await service.getDepartment(departmentId);
      return repository.positionIdsOfDepartment(departmentId);
    },

    /** Refusée s'il reste des équipements affectés au département ou à l'un de ses postes. */
    async deleteDepartment(id: string, actorId: string) {
      await service.getDepartment(id);
      const positionIds = await repository.positionIdsOfDepartment(id);
      const active =
        (await activeAssignments.countActiveForAssignees("DEPARTMENT", [id])) +
        (positionIds.length ? await activeAssignments.countActiveForAssignees("POSITION", positionIds) : 0);
      if (active > 0) {
        throw AppError.conflict(
          "DEPARTMENT_HAS_ACTIVE_ASSIGNMENTS",
          "Des équipements sont actuellement affectés à ce département",
          { activeAssignments: active },
        );
      }
      // Les postes sont supprimés en cascade et les utilisateurs détachés (clés étrangères).
      await repository.deleteDepartment(id);
      await audit.record({
        action: "DEPARTMENT_DELETED",
        module: "organization",
        entity: "Department",
        entityId: id,
        actorId,
      });
    },

    // ---------------- Postes ----------------
    listPositions: (q: PositionListQuery) => repository.listPositions(q),

    async getPosition(id: string) {
      const position = await repository.findPosition(id);
      if (!position) throw positionNotFound();
      return position;
    },

    async createPosition(input: PositionCreate, actorId: string) {
      if (!(await repository.findDepartment(input.departmentId))) throw departmentNotFound();
      if (await repository.findPositionByName(input.departmentId, input.name)) throw positionConflict();
      try {
        const created = await repository.createPosition(input);
        await audit.record({
          action: "POSITION_CREATED",
          module: "organization",
          entity: "Position",
          entityId: created.id,
          actorId,
        });
        return created;
      } catch (error) {
        if (isUniqueViolation(error)) throw positionConflict();
        throw error;
      }
    },

    async updatePosition(id: string, input: PositionUpdate, actorId: string) {
      const current = await service.getPosition(id);
      const departmentId = input.departmentId ?? current.departmentId;
      if (input.departmentId && !(await repository.findDepartment(input.departmentId))) throw departmentNotFound();
      const same = await repository.findPositionByName(departmentId, input.name ?? current.name);
      if (same && same.id !== id) throw positionConflict();
      try {
        const updated = await repository.updatePosition(id, input);
        await audit.record({
          action: "POSITION_UPDATED",
          module: "organization",
          entity: "Position",
          entityId: id,
          actorId,
          metadata: { fields: Object.keys(input) },
        });
        return updated;
      } catch (error) {
        if (isUniqueViolation(error)) throw positionConflict();
        throw error;
      }
    },

    async deletePosition(id: string, actorId: string) {
      await service.getPosition(id);
      const active = await activeAssignments.countActiveForAssignees("POSITION", [id]);
      if (active > 0) {
        throw AppError.conflict("POSITION_HAS_ACTIVE_ASSIGNMENTS", "Des équipements sont actuellement affectés à ce poste", {
          activeAssignments: active,
        });
      }
      await repository.deletePosition(id);
      await audit.record({
        action: "POSITION_DELETED",
        module: "organization",
        entity: "Position",
        entityId: id,
        actorId,
      });
    },

    /** Noms en lot, pour enrichir les listes des autres modules (affectations). */
    async departmentNames(ids: string[]) {
      const rows = ids.length ? await repository.departmentNames([...new Set(ids)]) : [];
      return new Map(rows.map((d) => [d.id, d.name]));
    },
    async positionNames(ids: string[]) {
      const rows = ids.length ? await repository.positionNames([...new Set(ids)]) : [];
      return new Map(rows.map((p) => [p.id, p.name]));
    },

    // ---------------- Rattachement (utilisé par `users`) ----------------
    /** Le poste doit appartenir au département choisi ; un poste sans département est refusé. */
    async assertPlacement(departmentId: string | null | undefined, positionId: string | null | undefined) {
      if (departmentId && !(await repository.findDepartment(departmentId))) throw departmentNotFound();
      if (!positionId) return;
      if (!departmentId) {
        throw AppError.badRequest("Un poste exige de choisir son département", [
          { field: "departmentId", message: "Département requis avec un poste" },
        ]);
      }
      const position = await repository.findPosition(positionId);
      if (!position) throw positionNotFound();
      if (position.departmentId !== departmentId) {
        throw AppError.badRequest("Ce poste n'appartient pas au département choisi", [
          { field: "positionId", message: "Poste d'un autre département" },
        ]);
      }
    },
  };

  return service;
}

export type OrganizationService = ReturnType<typeof createOrganizationService>;
