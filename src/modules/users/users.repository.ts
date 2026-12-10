import type { Prisma, Role } from "@prisma/client";
import type { Db } from "../../db/client";
import { toSkipTake } from "../../shared/pagination";
import type { UserListQuery } from "./users.schemas";

/** Champs exposés : le hachage du mot de passe n'en fait jamais partie. */
export const publicUserSelect = {
  id: true,
  email: true,
  role: true,
  isActive: true,
  firstName: true,
  lastName: true,
  phone: true,
  country: true,
  avatarKey: true,
  departmentId: true,
  positionId: true,
  createdAt: true,
  updatedAt: true,
  department: { select: { id: true, name: true } },
  position: { select: { id: true, name: true } },
} satisfies Prisma.UserSelect;

export type UserRecord = Prisma.UserGetPayload<{ select: typeof publicUserSelect }>;

/** Opérations autorisées dans la section critique « administrateurs » (verrou transactionnel). */
export interface AdminSection {
  countOtherActiveAdmins(excludeUserId: string): Promise<number>;
  update(id: string, data: Prisma.UserUpdateInput): Promise<UserRecord>;
  remove(id: string): Promise<void>;
}

// Clé fixe du verrou consultatif qui sérialise les opérations pouvant retirer un administrateur actif.
const ADMIN_LOCK_KEY = 428_001;

export function createUsersRepository(db: Db) {
  return {
    idsOfDepartment: async (departmentId: string) => (await db.user.findMany({ where: { departmentId }, select: { id: true } })).map((u) => u.id),

    async list(q: UserListQuery) {
      const where: Prisma.UserWhereInput = {
        ...(q.role ? { role: q.role } : {}),
        ...(q.isActive !== undefined ? { isActive: q.isActive } : {}),
        ...(q.departmentId ? { departmentId: q.departmentId } : {}),
        ...(q.search
          ? {
              OR: [
                { firstName: { contains: q.search, mode: "insensitive" } },
                { lastName: { contains: q.search, mode: "insensitive" } },
                { email: { contains: q.search, mode: "insensitive" } },
              ],
            }
          : {}),
      };
      const [items, total] = await Promise.all([
        db.user.findMany({
          where,
          select: publicUserSelect,
          orderBy: { [q.sortBy]: q.sortOrder },
          ...toSkipTake(q),
        }),
        db.user.count({ where }),
      ]);
      return { items, total };
    },

    findById: (id: string) => db.user.findUnique({ where: { id }, select: publicUserSelect }),

    /** Pour l'authentification uniquement : inclut le hachage du mot de passe. */
    findWithCredentialsByEmail: (email: string) => db.user.findUnique({ where: { email } }),
    findWithCredentialsById: (id: string) => db.user.findUnique({ where: { id } }),

    /** Remplace le hachage du mot de passe (changement par l'utilisateur lui-même, via le module auth). */
    async setPasswordHash(id: string, passwordHash: string) {
      await db.user.update({ where: { id }, data: { passwordHash } });
    },

    /** Candidats actifs dont le nom, le prénom ou l'e-mail contient l'un des fragments (filtrage exact fait par le service). */
    searchActiveByTokens: (tokens: string[]) =>
      db.user.findMany({
        where: {
          isActive: true,
          OR: tokens.flatMap((token) => [
            { firstName: { contains: token, mode: "insensitive" as const } },
            { lastName: { contains: token, mode: "insensitive" as const } },
            { email: { contains: token, mode: "insensitive" as const } },
          ]),
        },
        select: { id: true, firstName: true, lastName: true, email: true },
        take: 200,
      }),

    findNames: (ids: string[]) =>
      db.user.findMany({ where: { id: { in: ids } }, select: { id: true, firstName: true, lastName: true } }),

    emailExists: async (email: string) => (await db.user.count({ where: { email } })) > 0,

    create: (data: Prisma.UserUncheckedCreateInput) => db.user.create({ data, select: publicUserSelect }),

    remove: async (id: string) => {
      await db.user.delete({ where: { id } });
    },

    update: (id: string, data: Prisma.UserUncheckedUpdateInput) =>
      db.user.update({ where: { id }, data, select: publicUserSelect }),

    /**
     * Exécute `fn` dans une transaction qui détient le verrou des administrateurs : deux opérations simultanées
     * ne peuvent donc pas retirer chacune « l'autre » administrateur et laisser le système sans administrateur.
     */
    async withAdminLock<T>(fn: (section: AdminSection) => Promise<T>): Promise<T> {
      return db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADMIN_LOCK_KEY})`;
        return fn({
          countOtherActiveAdmins: (excludeUserId) =>
            tx.user.count({ where: { role: "ADMIN" satisfies Role, isActive: true, id: { not: excludeUserId } } }),
          update: (id, data) => tx.user.update({ where: { id }, data, select: publicUserSelect }),
          remove: async (id) => {
            await tx.user.delete({ where: { id } });
          },
        });
      });
    },
  };
}

export type UsersRepository = ReturnType<typeof createUsersRepository>;
