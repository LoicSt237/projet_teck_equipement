/**
 * Numéro d'inventaire d'un équipement : « INV- » + au moins 4 chiffres (INV-0042). Il est stocké comme un entier (séquence
 * PostgreSQL) et ne devient texte qu'ici, pour que l'API et le frontend partagent un seul format.
 */
export const formatInventoryNumber = (seq: number): string => `INV-${String(seq).padStart(4, "0")}`;

/**
 * Lit un numéro saisi ou scanné : « INV-0042 », « inv42 », « 0042 », « 42 » (casse, espaces et zéros de tête tolérés).
 * Renvoie null pour toute autre forme (le serveur répond alors 404, sans autre détail).
 */
export function parseInventoryNumber(raw: string): number | null {
  const match = /^(?:INV[\s-]*)?(\d{1,9})$/i.exec(raw.trim());
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isSafeInteger(value) && value > 0 && value <= 2_147_483_647 ? value : null;
}
