/**
 * Numéro d'inventaire : « INV- » + au moins 4 chiffres (INV-0042). Même format que l'API (`src/shared/inventory-number.ts`) ;
 * un test compare les deux fichiers. Le serveur attribue le numéro : le frontend ne fait que le lire, le saisir ou le scanner.
 */
export const formatInventoryNumber = (seq: number): string => `INV-${String(seq).padStart(4, "0")}`;

/** Lit un numéro saisi ou scanné (« INV-0042 », « inv42 », « 42 »…). Renvoie null pour toute autre forme. */
export function parseInventoryNumber(raw: string): number | null {
  const match = /^(?:INV[\s-]*)?(\d{1,9})$/i.exec(raw.trim());
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isSafeInteger(value) && value > 0 && value <= 2_147_483_647 ? value : null;
}

/** Forme canonique d'un numéro saisi (« 42 » → « INV-0042 »), ou null s'il n'en a pas la forme. */
export function normalizeInventoryNumber(raw: string): string | null {
  const seq = parseInventoryNumber(raw);
  return seq === null ? null : formatInventoryNumber(seq);
}
