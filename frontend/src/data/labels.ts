import type { EquipmentStatus } from "../components/ui/Badge";
import type { ApiEquipmentStatus, AssigneeType, AssignmentStatus, EquipmentCondition, InventoryStatus, ReturnCondition, Role } from "./types";

/** Libellés renvoyés par l'API dans `labels` du tableau de bord (src/modules/dashboard). */
export const STATUS_LABELS: Record<ApiEquipmentStatus, string> = {
  AVAILABLE: "Disponible",
  ASSIGNED: "Affecté",
  IN_MAINTENANCE: "En maintenance",
  RETIRED: "Retiré",
  A_COMPLETER: "À compléter",
};

export const ASSIGNEE_TYPE_LABELS: Record<AssigneeType, string> = {
  USER: "Utilisateurs",
  DEPARTMENT: "Départements",
  POSITION: "Postes",
};

export const ASSIGNEE_TYPE_SINGULAR: Record<AssigneeType, string> = {
  USER: "Utilisateur",
  DEPARTMENT: "Département",
  POSITION: "Poste",
};

export const EQUIPMENT_CONDITION_LABELS: Record<EquipmentCondition, string> = {
  FONCTIONNEL: "Fonctionnel",
  NON_FONCTIONNEL: "Non fonctionnel",
};

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Administrateur",
  RESPONSABLE: "Responsable",
  AUDITEUR: "Auditeur",
  EMPLOYE: "Employé",
};

export const ASSIGNMENT_STATUS_LABELS: Record<AssignmentStatus, string> = {
  ACTIVE: "En cours",
  RETURNED: "Retourné",
  TRANSFERRED: "Transféré",
};

export const RETURN_CONDITION_LABELS: Record<ReturnCondition, string> = {
  GOOD: "Bon état",
  DAMAGED: "Endommagé",
  LOST: "Perdu",
};

export const INVENTORY_STATUS_LABELS: Record<InventoryStatus, string> = {
  IN_PROGRESS: "En cours",
  COMPLETED: "Clôturé",
};

/** Actions du journal d'audit, telles que le backend les enregistre (src/modules/*), en français. */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  LOGIN_SUCCEEDED: "Connexion réussie",
  LOGIN_FAILED: "Tentative de connexion échouée",
  USER_REGISTERED: "Compte créé par inscription",
  USER_CREATED: "Utilisateur créé",
  USER_UPDATED: "Utilisateur modifié",
  USER_DELETED: "Utilisateur supprimé",
  USER_DEACTIVATED: "Compte désactivé",
  USER_REACTIVATED: "Compte réactivé",
  USER_ROLE_CHANGED: "Rôle modifié",
  USER_AVATAR_UPDATED: "Photo de profil modifiée",
  EQUIPMENT_CREATED: "Équipement créé",
  EQUIPMENT_UPDATED: "Équipement modifié",
  EQUIPMENT_DELETED: "Équipement supprimé",
  EQUIPMENT_IMAGE_UPDATED: "Photo d'équipement modifiée",
  EQUIPMENT_IMPORTED: "Équipements importés",
  EQUIPMENT_STATUS_BULK_UPDATED: "Statut modifié sur plusieurs équipements",
  CATEGORY_CREATED: "Catégorie créée",
  CATEGORY_UPDATED: "Catégorie modifiée",
  CATEGORY_DELETED: "Catégorie supprimée",
  CATEGORIES_IMPORTED: "Catégories importées",
  SUPPLIER_CREATED: "Fournisseur créé",
  SUPPLIER_UPDATED: "Fournisseur modifié",
  SUPPLIER_DELETED: "Fournisseur supprimé",
  ASSIGNMENTS_CREATED: "Équipements affectés",
  ASSIGNMENT_RETURNED: "Équipement retourné",
  ASSIGNMENT_TRANSFERRED: "Équipement transféré",
  DEPARTMENT_CREATED: "Département créé",
  DEPARTMENT_UPDATED: "Département modifié",
  DEPARTMENT_DELETED: "Département supprimé",
  POSITION_CREATED: "Poste créé",
  POSITION_UPDATED: "Poste modifié",
  POSITION_DELETED: "Poste supprimé",
  INVENTORY_CREATED: "Inventaire créé",
  INVENTORY_ITEMS_ADDED: "Équipements ajoutés à l'inventaire",
  INVENTORY_CLOSED: "Inventaire clôturé",
};

/** Libellé français d'une action ; une action inconnue reste lisible (« Equipment frobnicated » plutôt que le code brut). */
export function auditActionLabel(action: string): string {
  const known = AUDIT_ACTION_LABELS[action];
  if (known) return known;
  const words = action.toLowerCase().split("_").join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Statut de l'API → statut du badge de l'interface (le badge « perdu » n'a pas d'équivalent côté API). */
export const toBadgeStatus = (status: ApiEquipmentStatus): EquipmentStatus =>
  ({
    AVAILABLE: "available",
    ASSIGNED: "assigned",
    IN_MAINTENANCE: "maintenance",
    RETIRED: "retired",
    A_COMPLETER: "incomplete",
  })[status] as EquipmentStatus;

/** Modules d'origine des entrées du journal (catégories de `GET /audit-logs`). */
export const MODULE_LABELS: Record<string, string> = {
  auth: "Authentification",
  users: "Utilisateurs",
  organization: "Organisation",
  equipment: "Équipements",
  assignments: "Affectations",
  inventories: "Inventaires",
  "import-export": "Import / export",
};
