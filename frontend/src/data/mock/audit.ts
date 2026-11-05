import type { AuditEntry, User } from "../types";
import { ago, uid } from "./helpers";
import { userDisplayName } from "./users";

interface ActionDef {
  action: string;
  module: string;
  entity: string | null;
  /** Métadonnées plausibles, jamais de mot de passe ni de jeton (le backend les retire de toute façon). */
  metadata: (i: number) => Record<string, unknown> | null;
}

const ACTIONS: ActionDef[] = [
  { action: "LOGIN_SUCCEEDED", module: "auth", entity: "User", metadata: () => null },
  { action: "EQUIPMENT_CREATED", module: "equipment", entity: "Equipment", metadata: (i) => ({ name: "Portable Dell Latitude 5440", serialNumber: `SN-2026-${String(i).padStart(5, "0")}` }) },
  { action: "ASSIGNMENTS_CREATED", module: "assignments", entity: "Assignment", metadata: (i) => ({ count: 1 + (i % 4), assigneeType: "USER" }) },
  { action: "EQUIPMENT_UPDATED", module: "equipment", entity: "Equipment", metadata: () => ({ changed: ["location", "notes"] }) },
  { action: "ASSIGNMENT_RETURNED", module: "assignments", entity: "Assignment", metadata: (i) => ({ condition: i % 6 === 0 ? "DAMAGED" : "GOOD" }) },
  { action: "INVENTORY_ITEMS_ADDED", module: "inventories", entity: "Inventory", metadata: (i) => ({ added: 5 + (i % 15) }) },
  { action: "LOGIN_FAILED", module: "auth", entity: null, metadata: (i) => ({ email: `inconnu${i}@exemple.test`, reason: "INVALID_CREDENTIALS" }) },
  { action: "ASSIGNMENT_TRANSFERRED", module: "assignments", entity: "Assignment", metadata: () => ({ reason: "Changement de service" }) },
  { action: "USER_ROLE_CHANGED", module: "users", entity: "User", metadata: () => ({ from: "EMPLOYE", to: "RESPONSABLE" }) },
  { action: "EQUIPMENT_IMPORTED", module: "import-export", entity: "Equipment", metadata: (i) => ({ created: 20 + (i % 30), toComplete: i % 5, fileName: "parc-informatique-2026.xlsx" }) },
  { action: "DEPARTMENT_UPDATED", module: "organization", entity: "Department", metadata: () => ({ changed: ["description"] }) },
  { action: "INVENTORY_CLOSED", module: "inventories", entity: "Inventory", metadata: (i) => ({ found: 40 + i, missing: i % 4 }) },
];

export const AUDIT_COUNT = 60;

export function buildAuditLogs(users: User[]): AuditEntry[] {
  const staff = users.filter((u) => u.isActive && u.role !== "EMPLOYE");
  const entries: AuditEntry[] = Array.from({ length: AUDIT_COUNT }, (_, i) => {
    const def = ACTIONS[(i * 5) % ACTIONS.length];
    const failedLogin = def.action === "LOGIN_FAILED";
    const actor = failedLogin ? null : staff[i % staff.length];
    return {
      id: uid("audit", i + 1),
      action: def.action,
      entity: def.entity,
      entityId: def.entity && !failedLogin ? uid("equipment", (i % 100) + 1) : null,
      actorId: actor?.id ?? null,
      // Nom enregistré à l'écriture ; une entrée sur dix l'a perdu (résolu à la lecture par l'API) → null ici.
      actorName: actor && i % 10 !== 7 ? userDisplayName(actor) : null,
      module: def.module,
      metadata: def.metadata(i),
      createdAt: ago(Math.floor(i / 3), (i * 7) % 24),
    };
  });
  // Cas limite : métadonnées volumineuses et imbriquées.
  entries[2] = {
    ...entries[2],
    metadata: {
      summary: "Import du parc des agences : plusieurs lignes ont été converties automatiquement (quantité N, montants en FCFA).",
      details: { rows: 120, created: 112, toComplete: 6, skipped: 2, warnings: ["Ligne 14 : numéro de série manquant", "Ligne 87 : montant lu en FCFA"] },
    },
  };
  // Plus récentes d'abord, comme la liste de l'API (tri par défaut desc).
  return entries.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
