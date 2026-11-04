/**
 * Interfaces inversées entre modules (D3). Les modules « bas » (users, organization, equipment) les déclarent comme
 * dépendances ; `assignments` les implémente et `app.ts` les branche, ce qui évite tout cycle d'import.
 */
export type AssigneeKind = "USER" | "DEPARTMENT" | "POSITION";

export interface ActiveAssignmentChecker {
  /** Nombre d'affectations ACTIVE visant l'un des bénéficiaires donnés. */
  countActiveForAssignees(kind: AssigneeKind, ids: string[]): Promise<number>;
  /** Nombre d'affectations ACTIVE (0 ou 1) pour un équipement. */
  countActiveForEquipment(equipmentId: string): Promise<number>;
}

/** Révocation des sessions d'un utilisateur, implémentée par `auth` (la table RefreshToken lui appartient). */
export interface SessionRevoker {
  revokeAllForUser(userId: string): Promise<void>;
}
