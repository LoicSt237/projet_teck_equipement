import type { FieldErrors } from "../../lib/useForm";

/**
 * Règles des trois formulaires d'affectation, alignées sur le backend (src/modules/assignments/assignments.schemas.ts) :
 * affectation (1 à 200 équipements, bénéficiaire, retour prévu en date ISO, état 300 max, notes 1000 max),
 * transfert (nouvel utilisateur, motif 500 max), retour (état au retour parmi bon / endommagé / perdu, notes 1000 max).
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isValidDate = (v: string) => ISO_DATE.test(v) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

export const MAX_BULK = 200;

// ------------------------------------------------------------------------------------------------ Affecter

export type AssignField = "equipmentIds" | "assigneeType" | "assigneeId" | "expectedReturnAt" | "conditionOnAssign" | "notes";
export const ASSIGN_FIELDS: readonly AssignField[] = ["equipmentIds", "assigneeType", "assigneeId", "expectedReturnAt", "conditionOnAssign", "notes"];
export type AssignValues = Record<AssignField, string>;

/** Les identifiants d'équipements voyagent dans un seul champ texte (séparés par des virgules) pour réutiliser le hook de formulaire. */
export const packIds = (ids: readonly string[]) => ids.join(",");
export const unpackIds = (value: string) => (value === "" ? [] : value.split(","));

export function validateAssign(v: AssignValues): FieldErrors<AssignField> {
  const errors: FieldErrors<AssignField> = {};
  const count = unpackIds(v.equipmentIds).length;
  if (count === 0) errors.equipmentIds = "Choisissez au moins un équipement.";
  else if (count > MAX_BULK) errors.equipmentIds = `Vous pouvez affecter ${MAX_BULK} équipements au plus à la fois.`;
  if (!["USER", "DEPARTMENT", "POSITION"].includes(v.assigneeType)) errors.assigneeType = "Choisissez un type de bénéficiaire.";
  if (v.assigneeId === "") errors.assigneeId = "Choisissez le bénéficiaire.";
  if (v.expectedReturnAt !== "" && !isValidDate(v.expectedReturnAt)) errors.expectedReturnAt = "Saisissez une date valide.";
  if (v.conditionOnAssign.trim().length > 300) errors.conditionOnAssign = "L'état à la remise ne doit pas dépasser 300 caractères.";
  if (v.notes.length > 1000) errors.notes = `Les notes ne doivent pas dépasser 1 000 caractères (${v.notes.length - 1000} en trop).`;
  return errors;
}

// ------------------------------------------------------------------------------------------------ Transférer

export type TransferField = "toUserId" | "reason";
export const TRANSFER_FIELDS: readonly TransferField[] = ["toUserId", "reason"];
export type TransferValues = Record<TransferField, string>;

/** `currentHolderId` : l'API refuse de transférer vers le détenteur actuel. */
export const validateTransfer = (currentHolderId: string | null) => (v: TransferValues): FieldErrors<TransferField> => {
  const errors: FieldErrors<TransferField> = {};
  if (v.toUserId === "") errors.toUserId = "Choisissez le nouvel utilisateur.";
  else if (v.toUserId === currentHolderId) errors.toUserId = "L'équipement est déjà affecté à cet utilisateur.";
  if (v.reason.length > 500) errors.reason = `Le motif ne doit pas dépasser 500 caractères (${v.reason.length - 500} en trop).`;
  return errors;
};

// ------------------------------------------------------------------------------------------------ Retourner

export type ReturnField = "condition" | "notes";
export const RETURN_FIELDS: readonly ReturnField[] = ["condition", "notes"];
export type ReturnValues = Record<ReturnField, string>;

export function validateReturn(v: ReturnValues): FieldErrors<ReturnField> {
  const errors: FieldErrors<ReturnField> = {};
  if (!["GOOD", "DAMAGED", "LOST"].includes(v.condition)) errors.condition = "Indiquez l'état de l'équipement au retour.";
  if (v.notes.length > 1000) errors.notes = `Les notes ne doivent pas dépasser 1 000 caractères (${v.notes.length - 1000} en trop).`;
  return errors;
}
