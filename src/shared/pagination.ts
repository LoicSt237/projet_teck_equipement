import { z } from "zod";

export const MAX_LIMIT = 100;
export const DEFAULT_LIMIT = 20;

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .default(DEFAULT_LIMIT)
    .transform((v) => Math.min(v, MAX_LIMIT)),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export type Pagination = z.infer<typeof paginationSchema>;

/** Construit skip/take Prisma à partir de page/limit déjà validés. */
export function toSkipTake({ page, limit }: { page: number; limit: number }) {
  return { skip: (page - 1) * limit, take: limit };
}

/** Tri sûr : n'accepte qu'un champ de la liste blanche, sinon repli. */
export function resolveSort<T extends string>(requested: string | undefined, allowed: readonly T[], fallback: T): T {
  return allowed.includes(requested as T) ? (requested as T) : fallback;
}

export function sliceForPage<T>(items: T[], { page, limit }: { page: number; limit: number }) {
  const { skip, take } = toSkipTake({ page, limit });
  return items.slice(skip, skip + take);
}
