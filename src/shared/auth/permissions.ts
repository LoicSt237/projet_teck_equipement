export const ROLES = ["ADMIN", "RESPONSABLE", "AUDITEUR", "EMPLOYE"] as const;
export type Role = (typeof ROLES)[number];

const ALL: readonly Role[] = ROLES;
const ADMIN_ONLY: readonly Role[] = ["ADMIN"];
const MANAGERS: readonly Role[] = ["ADMIN", "RESPONSABLE"];
const CONTROLLERS: readonly Role[] = ["ADMIN", "RESPONSABLE", "AUDITEUR"];

/**
 * Matrice unique rôles/actions (spec access-control, hypothèses D13).
 * « ALL » = tout utilisateur connecté.
 */
export const PERMISSIONS = {
  // Utilisateurs
  "users:read": MANAGERS,
  "users:write": ADMIN_ONLY, // créer, rôle, (dés)activer, supprimer
  // Organisation
  "organization:read": ALL,
  "organization:write": ADMIN_ONLY,
  // Parc
  "equipment:read": ALL,
  "equipment:write": MANAGERS,
  "equipment:import": MANAGERS,
  "equipment:export": MANAGERS,
  "supplier:read": ALL,
  "supplier:write": MANAGERS,
  "category:read": ALL,
  "category:write": ADMIN_ONLY, // y compris l'import de catégories
  "assignment:read": ALL,
  "assignment:write": MANAGERS, // affecter, transférer, retourner
  // Inventaires
  "inventory:read": CONTROLLERS,
  "inventory:write": CONTROLLERS, // créer, ajouter, pointer
  "inventory:close": MANAGERS,
  // Transverse
  "dashboard:read": ALL,
  "audit:read": CONTROLLERS,
  "list:purge": ADMIN_ONLY, // vider une liste entière (après confirmation par mot de passe)
} as const satisfies Record<string, readonly Role[]>;

export type Action = keyof typeof PERMISSIONS;

export function isAllowed(action: Action, role: Role): boolean {
  return (PERMISSIONS[action] as readonly Role[]).includes(role);
}
