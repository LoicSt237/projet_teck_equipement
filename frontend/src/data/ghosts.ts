import type { Assignment, Equipment, Ghost, InventoryDetail } from "./types";
import { formatInventoryNumber } from "../lib/inventoryNumber";

const MONTH_MS = 30.44 * 86_400_000;

/**
 * Équipements « fantômes » calculés sur les jeux fictifs, avec les mêmes règles que l'API (`GET /inventories/ghosts`) :
 *  - MISSING_TWICE : non trouvés dans leurs deux dernières campagnes clôturées, et pas retrouvés depuis ;
 *  - NOT_VERIFIED : affectés, sans vérification depuis `months` mois (délai compté depuis le plus récent de la dernière
 *    vérification, de l'affectation en cours et de la création). Les équipements retirés sont ignorés.
 */
export function computeGhosts(equipments: Equipment[], assignments: Assignment[], campaigns: InventoryDetail[], now: number, months = 6): Ghost[] {
  const closed = campaigns.filter((c) => c.status === "COMPLETED").sort((a, b) => Date.parse(b.endedAt ?? b.startedAt) - Date.parse(a.endedAt ?? a.startedAt));
  const lastSeen = new Map<string, number>();
  for (const c of campaigns) for (const i of c.items) if (i.found && i.checkedAt) lastSeen.set(i.equipmentId, Math.max(lastSeen.get(i.equipmentId) ?? 0, Date.parse(i.checkedAt)));
  const held = new Map(assignments.filter((a) => a.status === "ACTIVE").map((a) => [a.equipmentId, Date.parse(a.assignedAt)]));

  const ghosts: Ghost[] = [];
  for (const e of equipments) {
    if (e.status === "RETIRED") continue;
    const lines = closed.map((c) => ({ ended: Date.parse(c.endedAt ?? c.startedAt), item: c.items.find((i) => i.equipmentId === e.id) })).filter((l) => l.item);
    const lastTwo = lines.slice(0, 2);
    const seen = lastSeen.get(e.id) ?? null;
    const missedTwice = lastTwo.length === 2 && lastTwo.every((l) => !l.item!.found) && (seen === null || seen <= lastTwo[0]!.ended);
    const reference = Math.max(seen ?? 0, held.get(e.id) ?? 0, Date.parse(e.createdAt));
    const stale = held.has(e.id) && reference < now - months * MONTH_MS;
    if (!missedTwice && !stale) continue;
    ghosts.push({
      equipmentId: e.id,
      name: e.name,
      serialNumber: e.serialNumber,
      inventoryNumber: e.inventoryNumber ?? formatInventoryNumber(0),
      location: e.location,
      reason: missedTwice ? "MISSING_TWICE" : "NOT_VERIFIED",
      missedInventories: missedTwice ? 2 : 0,
      lastVerifiedAt: seen === null ? null : new Date(seen).toISOString(),
      monthsSinceVerified: Math.max(0, Math.floor((now - reference) / MONTH_MS)),
    });
  }
  // Introuvables deux fois d'abord, puis les plus anciennement vérifiés.
  return ghosts.sort((a, b) => (a.reason === b.reason ? b.monthsSinceVerified - a.monthsSinceVerified : a.reason === "MISSING_TWICE" ? -1 : 1));
}
