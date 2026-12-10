import type { Role } from "../data/types";

/**
 * Miroir de la matrice de droits du backend (`src/shared/auth/permissions.ts`), pour masquer dans l'interface ce que
 * l'API refusera de toute façon. L'API reste l'autorité : le masquage est une aide, jamais une sécurité.
 * Un test (`permissions.parity.test.ts`) compare ce fichier à celui du backend et échoue à la moindre divergence.
 */
const ALL: readonly Role[] = ["ADMIN", "RESPONSABLE", "AUDITEUR", "EMPLOYE"];
const ADMIN_ONLY: readonly Role[] = ["ADMIN"];
const MANAGERS: readonly Role[] = ["ADMIN", "RESPONSABLE"];
const CONTROLLERS: readonly Role[] = ["ADMIN", "RESPONSABLE", "AUDITEUR"];

export const PERMISSIONS = {
  "users:read": MANAGERS,
  "users:write": ADMIN_ONLY,
  "organization:read": ALL,
  "organization:write": ADMIN_ONLY,
  "equipment:read": ALL,
  "equipment:write": MANAGERS,
  "equipment:import": MANAGERS,
  "equipment:export": MANAGERS,
  "supplier:read": ALL,
  "supplier:write": MANAGERS,
  "category:read": ALL,
  "category:write": ADMIN_ONLY,
  "assignment:read": ALL,
  "assignment:write": MANAGERS,
  "inventory:read": CONTROLLERS,
  "inventory:write": CONTROLLERS,
  "inventory:close": MANAGERS,
  "dashboard:read": ALL,
  "audit:read": CONTROLLERS,
  "list:purge": ADMIN_ONLY,
} as const satisfies Record<string, readonly Role[]>;

export type Action = keyof typeof PERMISSIONS;

export function isAllowed(action: Action, role: Role | null): boolean {
  return role !== null && (PERMISSIONS[action] as readonly Role[]).includes(role);
}
