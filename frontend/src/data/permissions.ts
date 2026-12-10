import type { Role } from "./types";

/**
 * Matrice rôles/actions du backend (src/shared/auth/permissions.ts), présentée par module.
 * Reprise telle quelle : toute évolution côté API doit être répercutée ici (le recodage la lira depuis l'API).
 */
const ALL: readonly Role[] = ["ADMIN", "RESPONSABLE", "AUDITEUR", "EMPLOYE"];
const ADMIN_ONLY: readonly Role[] = ["ADMIN"];
const MANAGERS: readonly Role[] = ["ADMIN", "RESPONSABLE"];
const CONTROLLERS: readonly Role[] = ["ADMIN", "RESPONSABLE", "AUDITEUR"];

export interface PermissionRow {
  module: string;
  action: string;
  roles: readonly Role[];
}

export const PERMISSION_ROWS: PermissionRow[] = [
  { module: "Utilisateurs", action: "Consulter", roles: MANAGERS },
  { module: "Utilisateurs", action: "Créer, changer le rôle, désactiver, supprimer", roles: ADMIN_ONLY },
  { module: "Organisation", action: "Consulter départements et postes", roles: ALL },
  { module: "Organisation", action: "Créer, modifier, supprimer", roles: ADMIN_ONLY },
  { module: "Équipements", action: "Consulter", roles: ALL },
  { module: "Équipements", action: "Créer, modifier, importer, exporter", roles: MANAGERS },
  { module: "Fournisseurs", action: "Consulter", roles: ALL },
  { module: "Fournisseurs", action: "Créer, modifier, supprimer", roles: MANAGERS },
  { module: "Catégories", action: "Consulter", roles: ALL },
  { module: "Catégories", action: "Créer, modifier, importer", roles: ADMIN_ONLY },
  { module: "Affectations", action: "Consulter", roles: ALL },
  { module: "Affectations", action: "Affecter, transférer, retourner", roles: MANAGERS },
  { module: "Inventaires", action: "Consulter, créer, pointer", roles: CONTROLLERS },
  { module: "Inventaires", action: "Clôturer une campagne", roles: MANAGERS },
  { module: "Tableau de bord", action: "Consulter", roles: ALL },
  { module: "Journal d'audit", action: "Consulter", roles: CONTROLLERS },
];
