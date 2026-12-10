import type { Equipment, Inventory, InventoryDetail, InventoryItem, InventoryTotals, User } from "../types";
import { ago, uid } from "./helpers";
import { userDisplayName } from "./users";

interface Seed {
  n: number;
  title: string;
  status: "IN_PROGRESS" | "COMPLETED";
  startedDaysAgo: number;
  endedDaysAgo: number | null;
  /** Plage d'équipements (indices dans la liste) contrôlés par cette campagne. */
  from: number;
  count: number;
  /** Combien d'éléments sont contrôlés ET retrouvés ; les suivants sont soit « introuvables » soit « pas encore contrôlés ». */
  foundCount: number;
  /** Nombre d'éléments contrôlés mais introuvables (avec une note). */
  missingChecked: number;
  creatorN: number;
}

const SEEDS: Seed[] = [
  { n: 1, title: "Inventaire annuel 2026 – Siège", status: "IN_PROGRESS", startedDaysAgo: 12, endedDaysAgo: null, from: 0, count: 24, foundCount: 15, missingChecked: 3, creatorN: 4 },
  { n: 2, title: "Inventaire du premier semestre 2026", status: "COMPLETED", startedDaysAgo: 210, endedDaysAgo: 198, from: 30, count: 18, foundCount: 17, missingChecked: 1, creatorN: 4 },
  // Campagne tout juste créée : aucun équipement ajouté.
  { n: 3, title: "Contrôle de la salle serveur", status: "IN_PROGRESS", startedDaysAgo: 1, endedDaysAgo: null, from: 0, count: 0, foundCount: 0, missingChecked: 0, creatorN: 2 },
  // Titre très long.
  {
    n: 4,
    title: "Campagne exceptionnelle de recensement du matériel des agences régionales de l'Ouest, du Littoral et du Centre avant la migration vers le nouveau système de gestion",
    status: "COMPLETED",
    startedDaysAgo: 400,
    endedDaysAgo: 380,
    from: 60,
    count: 8,
    foundCount: 8,
    missingChecked: 0,
    creatorN: 3,
  },
];

const NOTES_MISSING = [
  "Introuvable au bureau 12, à rechercher auprès de l'utilisateur précédent.",
  "Déclaré perdu lors du déménagement de l'agence de Douala.",
  "Remplacé par un modèle récent, ancien numéro de série à retirer.",
];

function itemsFor(seed: Seed, equipments: Equipment[]): InventoryItem[] {
  const subset = equipments.slice(seed.from, seed.from + seed.count);
  return subset.map((eq, i) => {
    const found = i < seed.foundCount;
    const missingChecked = !found && i < seed.foundCount + seed.missingChecked;
    const checked = found || missingChecked;
    return {
      id: uid("inventoryItem", seed.n * 100 + i + 1),
      equipmentId: eq.id,
      equipmentName: eq.name,
      serialNumber: eq.serialNumber,
      inventoryNumber: eq.inventoryNumber,
      expectedLocation: eq.location,
      found,
      note: missingChecked ? NOTES_MISSING[i % NOTES_MISSING.length] : found && i % 7 === 0 ? "Étiquette à remplacer." : null,
      checkedAt: checked ? ago(Math.max(0, seed.startedDaysAgo - 1 - (i % 5))) : null,
      // Une ligne sur dix, trouvée, l'a été dans une autre salle (cas affiché par le détail).
      foundLocation: found && i % 10 === 3 ? "Salle de réunion B" : null,
      result: resultOf(found, found && i % 10 === 3, checked, seed.status),
    };
  });
}

/** Résultat d'une ligne, comme l'API : trouvée (ailleurs ou non), pointée sans être trouvée, ou jamais pointée. */
function resultOf(found: boolean, elsewhere: boolean, checked: boolean, status: "IN_PROGRESS" | "COMPLETED"): InventoryItem["result"] {
  if (found) return elsewhere ? "OTHER_LOCATION" : "VERIFIED";
  return checked || status === "COMPLETED" ? "NOT_FOUND" : "UNVERIFIED";
}

/** Totaux détaillés d'une campagne, comme l'API (à la clôture, une ligne jamais pointée compte comme introuvable). */
function totalsOf(items: InventoryItem[], status: "IN_PROGRESS" | "COMPLETED"): InventoryTotals {
  const count = (result: InventoryItem["result"]) => items.filter((i) => i.result === result).length;
  const found = items.filter((i) => i.found).length;
  return {
    total: items.length,
    found,
    missing: items.length - found,
    verified: count("VERIFIED"),
    otherLocation: count("OTHER_LOCATION"),
    notFound: count("NOT_FOUND"),
    unverified: status === "COMPLETED" ? 0 : count("UNVERIFIED"),
  };
}

export function buildInventoryDetails(equipments: Equipment[], users: User[]): InventoryDetail[] {
  return SEEDS.map((seed) => {
    const items = itemsFor(seed, equipments);
    const creator = users.find((u) => u.id === uid("user", seed.creatorN)) ?? null;
    return {
      id: uid("inventory", seed.n),
      title: seed.title,
      status: seed.status,
      startedAt: ago(seed.startedDaysAgo),
      endedAt: seed.endedDaysAgo === null ? null : ago(seed.endedDaysAgo),
      createdById: creator?.id ?? null,
      createdAt: ago(seed.startedDaysAgo),
      updatedAt: ago(seed.endedDaysAgo ?? 0),
      departmentId: null,
      departmentName: null,
      totals: totalsOf(items, seed.status),
      createdByName: creator ? userDisplayName(creator) : null,
      items,
    };
  });
}

/** Forme de la liste : le détail sans les lignes. */
export const toInventoryList = (details: InventoryDetail[]): Inventory[] =>
  details.map(({ items: _items, createdByName: _name, departmentName: _department, ...inventory }) => inventory);
