import type { Assignment, Equipment, MockDb } from "./types";

/** Une garantie est « à échéance » quand elle expire dans ce délai (ou l'est déjà). */
export const WARRANTY_HORIZON_DAYS = 90;

const DAY = 86_400_000;

export interface CategoryValue {
  categoryId: string;
  name: string;
  /** Somme des prix d'achat connus, en FCFA. */
  total: number;
  /** Équipements de la catégorie. */
  count: number;
  /** Équipements sans prix d'achat renseigné (exclus de la somme). */
  withoutPrice: number;
}

export interface ReportsData {
  /** Équipements dont la garantie est expirée ou expire sous 90 jours, les plus urgents d'abord. */
  warranty: Equipment[];
  /** Affectations en cours dont le retour prévu est dépassé, les plus en retard d'abord. */
  overdue: Assignment[];
  /** Équipements à compléter (numéro de série provisoire). */
  toComplete: Equipment[];
  /** Valeur d'acquisition par catégorie, la plus élevée d'abord. */
  valueByCategory: CategoryValue[];
  totalValue: number;
  equipmentCount: number;
}

/**
 * Rapports calculés à partir des listes de l'API (équipements et affectations) : aucun point d'accès dédié n'existe
 * côté backend. `now` est l'horloge des maquettes (ou Date.now() en production).
 */
export function computeReports(db: MockDb, now: number): ReportsData {
  const horizon = now + WARRANTY_HORIZON_DAYS * DAY;

  const warranty = db.equipments
    .filter((e) => e.status !== "RETIRED" && e.warrantyEndDate !== null && Date.parse(e.warrantyEndDate) <= horizon)
    .sort((a, b) => Date.parse(a.warrantyEndDate!) - Date.parse(b.warrantyEndDate!));

  const overdue = db.assignments
    .filter((a) => a.status === "ACTIVE" && a.expectedReturnAt !== null && Date.parse(a.expectedReturnAt) < now)
    .sort((a, b) => Date.parse(a.expectedReturnAt!) - Date.parse(b.expectedReturnAt!));

  const toComplete = db.equipments.filter((e) => e.status === "A_COMPLETER");

  const byCategory = new Map<string, CategoryValue>();
  for (const e of db.equipments) {
    const entry = byCategory.get(e.categoryId) ?? { categoryId: e.categoryId, name: e.category.name, total: 0, count: 0, withoutPrice: 0 };
    entry.count += 1;
    if (e.purchasePrice === null) entry.withoutPrice += 1;
    else entry.total += e.purchasePrice;
    byCategory.set(e.categoryId, entry);
  }
  const valueByCategory = [...byCategory.values()].sort((a, b) => b.total - a.total);

  return {
    warranty,
    overdue,
    toComplete,
    valueByCategory,
    totalValue: valueByCategory.reduce((sum, c) => sum + c.total, 0),
    equipmentCount: db.equipments.length,
  };
}
