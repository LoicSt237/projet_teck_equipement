import type { FieldErrors } from "../../lib/useForm";

/** Règles alignées sur le backend (src/modules/inventories/inventories.schemas.ts) : titre de 3 à 150 caractères, note de pointage 500 max. */

export type CampaignField = "title" | "departmentId";
export const CAMPAIGN_FIELDS: readonly CampaignField[] = ["title", "departmentId"];

export function validateCampaign(v: Record<CampaignField, string>): FieldErrors<CampaignField> {
  const title = v.title.trim();
  if (title === "") return { title: "Donnez un titre à la campagne, par exemple « Inventaire annuel 2026 »." };
  if (title.length < 3) return { title: "Le titre doit contenir au moins 3 caractères." };
  if (title.length > 150) return { title: `Le titre ne doit pas dépasser 150 caractères (${title.length - 150} en trop).` };
  return {};
}

export type NoteField = "note";
export const NOTE_FIELDS: readonly NoteField[] = ["note"];

export function validateNote(v: Record<NoteField, string>): FieldErrors<NoteField> {
  return v.note.length > 500 ? { note: `La note ne doit pas dépasser 500 caractères (${v.note.length - 500} en trop).` } : {};
}
