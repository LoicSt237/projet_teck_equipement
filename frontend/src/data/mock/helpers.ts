import type { Page } from "../types";

/** Identifiants déterministes au format UUID (les captures et tests restent stables d'une exécution à l'autre). */
const PREFIX = {
  user: "a1000000",
  department: "d1000000",
  position: "e1000000",
  category: "c1000000",
  supplier: "f1000000",
  equipment: "b1000000",
  assignment: "a5000000",
  returnRecord: "a6000000",
  inventory: "1a000000",
  inventoryItem: "1b000000",
  audit: "a7000000",
} as const;

export type IdKind = keyof typeof PREFIX;

export const uid = (kind: IdKind, n: number): string => `${PREFIX[kind]}-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** « Maintenant » fictif et fixe : aucune donnée ne dépend de l'horloge réelle. */
export const NOW = Date.parse("2026-11-04T09:00:00.000Z");

export const ago = (days: number, hours = 0): string => new Date(NOW - days * 86_400_000 - hours * 3_600_000).toISOString();

export const inDays = (days: number): string => new Date(NOW + days * 86_400_000).toISOString();

/** Découpe une liste en page, comme l'API (meta.totalPages ≥ 1 même pour une liste vide). */
export function paginate<T>(all: T[], page = 1, limit = 20): Page<T> {
  const safeLimit = Math.max(1, limit);
  const safePage = Math.max(1, page);
  const start = (safePage - 1) * safeLimit;
  return {
    items: all.slice(start, start + safeLimit),
    meta: { page: safePage, limit: safeLimit, total: all.length, totalPages: Math.max(1, Math.ceil(all.length / safeLimit)) },
  };
}
