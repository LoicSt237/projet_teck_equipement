import type { Prisma } from "@prisma/client";
import type { Db } from "../../db/client";
import { toSkipTake } from "../../shared/pagination";
import type {
  DepartmentCreate,
  DepartmentListQuery,
  DepartmentUpdate,
  PositionCreate,
  PositionListQuery,
  PositionUpdate,
} from "./organization.schemas";

export function createOrganizationRepository(db: Db) {
  return {
    // --- Départements ---
    async listDepartments(q: DepartmentListQuery) {
      const where: Prisma.DepartmentWhereInput = q.search ? { name: { contains: q.search, mode: "insensitive" } } : {};
      const [items, total] = await Promise.all([
        db.department.findMany({
          where,
          orderBy: { [q.sortBy]: q.sortOrder },
          ...toSkipTake(q),
          include: { _count: { select: { positions: true, users: true } } },
        }),
        db.department.count({ where }),
      ]);
      return { items, total };
    },
    findDepartment: (id: string) =>
      db.department.findUnique({ where: { id }, include: { _count: { select: { positions: true, users: true } } } }),
    findDepartmentByName: (name: string) => db.department.findUnique({ where: { name } }),
    createDepartment: (data: DepartmentCreate) => db.department.create({ data }),
    updateDepartment: (id: string, data: DepartmentUpdate) => db.department.update({ where: { id }, data }),
    deleteDepartment: (id: string) => db.department.delete({ where: { id } }),
    positionIdsOfDepartment: async (departmentId: string) =>
      (await db.position.findMany({ where: { departmentId }, select: { id: true } })).map((p) => p.id),

    departmentNames: (ids: string[]) => db.department.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }),

    // --- Postes ---
    async listPositions(q: PositionListQuery) {
      const where: Prisma.PositionWhereInput = {
        ...(q.departmentId ? { departmentId: q.departmentId } : {}),
        ...(q.search ? { name: { contains: q.search, mode: "insensitive" } } : {}),
      };
      const [items, total] = await Promise.all([
        db.position.findMany({
          where,
          orderBy: { [q.sortBy]: q.sortOrder },
          ...toSkipTake(q),
          include: { department: { select: { id: true, name: true } } },
        }),
        db.position.count({ where }),
      ]);
      return { items, total };
    },
    findPosition: (id: string) =>
      db.position.findUnique({ where: { id }, include: { department: { select: { id: true, name: true } } } }),
    findPositionByName: (departmentId: string, name: string) =>
      db.position.findUnique({ where: { departmentId_name: { departmentId, name } } }),
    createPosition: (data: PositionCreate) => db.position.create({ data }),
    updatePosition: (id: string, data: PositionUpdate) => db.position.update({ where: { id }, data }),
    positionNames: (ids: string[]) => db.position.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }),
    deletePosition: (id: string) => db.position.delete({ where: { id } }),
  };
}

export type OrganizationRepository = ReturnType<typeof createOrganizationRepository>;
