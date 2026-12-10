import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import type { EquipmentQuery, EquipmentSortBy } from "../../data/providers";
import type { ApiEquipmentStatus } from "../../data/types";

/** Tris proposés : chacun correspond à un `sortBy` accepté par l'API (createdAt, name, serialNumber, status). */
export const SORT_OPTIONS = [
  { value: "recents", label: "Plus récents", sortBy: "createdAt", sortOrder: "desc" },
  { value: "anciens", label: "Plus anciens", sortBy: "createdAt", sortOrder: "asc" },
  { value: "nom", label: "Nom (A → Z)", sortBy: "name", sortOrder: "asc" },
  { value: "serie", label: "Numéro de série", sortBy: "serialNumber", sortOrder: "asc" },
  { value: "statut", label: "Statut", sortBy: "status", sortOrder: "asc" },
] as const satisfies ReadonlyArray<{ value: string; label: string; sortBy: EquipmentSortBy; sortOrder: "asc" | "desc" }>;

export type SortKey = (typeof SORT_OPTIONS)[number]["value"];
export const DEFAULT_SORT: SortKey = "recents";

const STATUSES: readonly ApiEquipmentStatus[] = ["AVAILABLE", "ASSIGNED", "IN_MAINTENANCE", "RETIRED", "A_COMPLETER"];

export interface EquipmentFilters {
  q: string;
  status: ApiEquipmentStatus | "";
  categoryId: string;
  sort: SortKey;
  /** Période d'ajout au parc : bornes incluses, au format AAAA-MM-JJ (vide = sans borne). */
  from: string;
  to: string;
  page: number;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Date réelle au format AAAA-MM-JJ (le 30 février n'existe pas). */
export const isIsoDate = (value: string) => {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  // Selon le moteur, le 30 février est « invalide » ou devient le 2 mars : dans les deux cas on le refuse.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};

/** Lecture tolérante de l'adresse : une valeur inconnue est ignorée (jamais d'erreur ni d'écran vide à cause d'un lien périmé). */
export function parseFilters(params: URLSearchParams): EquipmentFilters {
  const status = params.get("statut");
  const sort = params.get("tri");
  const page = Number.parseInt(params.get("page") ?? "1", 10);
  const du = params.get("du") ?? "";
  const au = params.get("au") ?? "";
  const from = isIsoDate(du) ? du : "";
  // Un lien périmé ou modifié à la main ne doit jamais produire une période impossible : la fin incohérente est ignorée.
  const to = isIsoDate(au) && (from === "" || au >= from) ? au : "";
  return {
    q: params.get("q") ?? "",
    status: STATUSES.includes(status as ApiEquipmentStatus) ? (status as ApiEquipmentStatus) : "",
    categoryId: params.get("categorie") ?? "",
    sort: SORT_OPTIONS.some((o) => o.value === sort) ? (sort as SortKey) : DEFAULT_SORT,
    from,
    to,
    page: Number.isFinite(page) && page >= 1 ? page : 1,
  };
}

export function toQuery(filters: EquipmentFilters, limit = 20): EquipmentQuery {
  const sort = SORT_OPTIONS.find((o) => o.value === filters.sort)!;
  return {
    q: filters.q || undefined,
    status: filters.status || undefined,
    categoryId: filters.categoryId || undefined,
    createdFrom: filters.from || undefined,
    createdTo: filters.to || undefined,
    sortBy: sort.sortBy,
    sortOrder: sort.sortOrder,
    page: filters.page,
    limit,
  };
}

export const hasActiveFilters = (f: EquipmentFilters) => Boolean(f.q || f.status || f.categoryId || f.from || f.to);

/**
 * Filtres, tri et page de la liste, portés par l'adresse (`?q=…&statut=…&categorie=…&tri=…&page=…`) : le bouton retour, le
 * rechargement et le partage d'un lien restituent exactement la même liste. Les autres paramètres (comme `etat`) sont conservés.
 */
export function useEquipmentFilters() {
  const [params, setParams] = useSearchParams();
  const filters = parseFilters(params);

  const update = useCallback(
    (patch: Partial<EquipmentFilters>, options: { replace?: boolean } = { replace: true }) => {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          const merged = { ...parseFilters(previous), ...patch };
          const set = (name: string, value: string | number, isDefault: boolean) => {
            if (isDefault) next.delete(name);
            else next.set(name, String(value));
          };
          set("q", merged.q, merged.q === "");
          set("statut", merged.status, merged.status === "");
          set("categorie", merged.categoryId, merged.categoryId === "");
          set("tri", merged.sort, merged.sort === DEFAULT_SORT);
          set("du", merged.from, merged.from === "");
          set("au", merged.to, merged.to === "");
          // Changer un filtre ou le tri ramène à la première page ; seul un changement de page explicite la conserve.
          set("page", "page" in patch ? merged.page : 1, ("page" in patch ? merged.page : 1) === 1);
          return next;
        },
        { replace: options.replace ?? true },
      );
    },
    [setParams],
  );

  const reset = useCallback(() => update({ q: "", status: "", categoryId: "", from: "", to: "", sort: DEFAULT_SORT }), [update]);

  return { filters, update, reset, active: hasActiveFilters(filters) };
}
