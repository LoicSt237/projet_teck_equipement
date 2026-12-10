import { ASSIGNEE_TYPE_SINGULAR, RETURN_CONDITION_LABELS } from "../../data/labels";
import type { Assignment, Equipment } from "../../data/types";
import { formatDate, formatFcfa } from "../../lib/format";

const DAY = 86_400_000;

export type LifecycleKind = "registered" | "purchased" | "commissioned" | "assigned" | "returned" | "transferred" | "decommissioned";

export interface LifecycleEvent {
  id: string;
  kind: LifecycleKind;
  /** Date ISO de l'événement. */
  at: string;
  title: string;
  detail?: string;
}

const RANK: Record<LifecycleKind, number> = { decommissioned: 6, returned: 5, transferred: 5, assigned: 4, commissioned: 3, purchased: 2, registered: 1 };

const holder = (a: Assignment) => a.assigneeName ?? "un bénéficiaire supprimé";
const typeOf = (a: Assignment) => ASSIGNEE_TYPE_SINGULAR[a.assigneeType].toLowerCase();

/**
 * Cycle de vie d'un équipement, du plus récent au plus ancien : enregistrement, achat, mise en service, affectations
 * (début et fin), mise hors service. Calculé à partir de la fiche et de ses affectations : l'API n'expose pas de journal
 * d'événements par équipement.
 */
export function buildLifecycle(equipment: Equipment, assignments: Assignment[]): LifecycleEvent[] {
  const events: LifecycleEvent[] = [];

  events.push({ id: "registered", kind: "registered", at: equipment.createdAt, title: "Enregistré dans le parc" });
  if (equipment.purchaseDate) {
    const parts = [
      equipment.purchasePrice !== null ? formatFcfa(equipment.purchasePrice) : null,
      equipment.supplier ? `auprès de ${equipment.supplier.name}` : null,
    ].filter(Boolean);
    events.push({ id: "purchased", kind: "purchased", at: equipment.purchaseDate, title: "Acheté", detail: parts.join(" · ") || undefined });
  }
  if (equipment.commissionedAt) events.push({ id: "commissioned", kind: "commissioned", at: equipment.commissionedAt, title: "Mis en service" });

  for (const a of assignments) {
    const details = [
      a.conditionOnAssign ? `État à la remise : ${a.conditionOnAssign.toLowerCase()}` : null,
      a.expectedReturnAt && a.status === "ACTIVE" ? `Retour prévu le ${formatDate(a.expectedReturnAt)}` : null,
      a.notes,
    ].filter(Boolean);
    events.push({
      id: `assigned-${a.id}`,
      kind: "assigned",
      at: a.assignedAt,
      title: `Affecté à ${holder(a)} (${typeOf(a)})`,
      detail: details.join(" · ") || undefined,
    });
    if (a.status === "RETURNED" && a.endedAt) {
      const condition = a.returnRecord ? RETURN_CONDITION_LABELS[a.returnRecord.condition] : null;
      events.push({
        id: `returned-${a.id}`,
        kind: "returned",
        at: a.endedAt,
        title: `Retourné par ${holder(a)}`,
        detail: [condition ? `Retour : ${condition.toLowerCase()}` : null, a.returnRecord?.notes].filter(Boolean).join(" · ") || undefined,
      });
    }
    if (a.status === "TRANSFERRED" && a.endedAt) {
      events.push({ id: `transferred-${a.id}`, kind: "transferred", at: a.endedAt, title: `Transféré : ${holder(a)} n'en a plus la charge` });
    }
  }

  if (equipment.decommissionedAt) events.push({ id: "decommissioned", kind: "decommissioned", at: equipment.decommissionedAt, title: "Mis hors service" });

  return events.sort((x, y) => {
    const byDate = Date.parse(y.at) - Date.parse(x.at);
    return byDate !== 0 ? byDate : RANK[y.kind] - RANK[x.kind] || (x.id < y.id ? -1 : 1);
  });
}

export type WarrantyState = "none" | "active" | "soon" | "expired";

export interface WarrantyInfo {
  state: WarrantyState;
  /** Jours restants (négatif si expirée). */
  daysLeft: number | null;
  /** Part de la durée de garantie déjà écoulée (0 à 1), si la date d'achat est connue. */
  elapsed: number | null;
}

/** Une garantie qui expire dans les 90 jours est « bientôt » (même seuil que le rapport des garanties). */
export function warrantyInfo(equipment: Pick<Equipment, "warrantyEndDate" | "purchaseDate">, now: number): WarrantyInfo {
  if (!equipment.warrantyEndDate) return { state: "none", daysLeft: null, elapsed: null };
  const end = Date.parse(equipment.warrantyEndDate);
  const daysLeft = Math.ceil((end - now) / DAY);
  const start = equipment.purchaseDate ? Date.parse(equipment.purchaseDate) : null;
  const elapsed = start !== null && end > start ? Math.min(1, Math.max(0, (now - start) / (end - start))) : null;
  return { state: end < now ? "expired" : daysLeft <= 90 ? "soon" : "active", daysLeft, elapsed };
}
