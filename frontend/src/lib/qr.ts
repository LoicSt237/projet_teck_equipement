import { normalizeInventoryNumber } from "./inventoryNumber";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const UUID_ONLY = new RegExp(`^${UUID}$`, "i");
const FICHE_PATH = new RegExp(`^/e/(${UUID})/?$`, "i");

/** Adresse encodée dans le QR code d'un équipement : celle de sa fiche, et rien d'autre (ni donnée personnelle, ni secret). */
export const equipmentQrUrl = (origin: string, equipmentId: string): string => `${origin.replace(/\/+$/, "")}/e/${equipmentId}`;

/** Ce que contient un texte lu (QR, lecteur externe ou saisie) : l'identifiant d'un équipement ou un numéro d'inventaire. */
export type ScannedTarget = { kind: "id"; id: string } | { kind: "number"; number: string };

/**
 * Interprète un texte lu. Accepte l'adresse d'une fiche (`https://…/e/<uuid>`, quelle que soit l'origine : une étiquette imprimée
 * sur un autre domaine reste lisible), un identifiant seul, ou un numéro d'inventaire (« INV-0042 », « 42 »).
 * Tout le reste (autre QR, texte libre) donne null : l'écran dit « code non reconnu », sans rien deviner.
 */
export function parseScanned(raw: string): ScannedTarget | null {
  const text = raw.trim();
  if (!text) return null;
  if (UUID_ONLY.test(text)) return { kind: "id", id: text.toLowerCase() };
  if (/^https?:\/\//i.test(text)) {
    try {
      const match = FICHE_PATH.exec(new URL(text).pathname);
      return match ? { kind: "id", id: match[1].toLowerCase() } : null;
    } catch {
      return null;
    }
  }
  const number = normalizeInventoryNumber(text);
  return number ? { kind: "number", number } : null;
}
