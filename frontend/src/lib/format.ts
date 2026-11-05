/** Formatage à la française des nombres, montants et dates. Les espaces de milliers sont insécables (jamais de coupure en fin de ligne). */

const numberFormat = new Intl.NumberFormat("fr-FR");
const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const relativeFormat = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });

export const formatNumber = (value: number): string => numberFormat.format(value);

/** Espace insécable (U+00A0), construite par son code pour qu'aucun outil ne la remplace par une espace simple. */
const NBSP = String.fromCharCode(0x00a0);

/** « 850 000 FCFA » avec une espace insécable avant l'unité : le montant ne se coupe jamais en fin de ligne. */
export const formatFcfa = (value: number): string => `${numberFormat.format(value)}${NBSP}FCFA`;

export const formatDate = (iso: string): string => dateFormat.format(new Date(iso));

/**
 * « à l'instant », « il y a 3 h », « hier », « il y a 5 jours » ; au-delà d'une semaine, la date complète.
 * `now` est fourni par l'appelant (l'horloge fictive des maquettes, ou Date.now() en production).
 */
export function formatRelative(iso: string, now: number): string {
  const diffMs = new Date(iso).getTime() - now;
  const abs = Math.abs(diffMs);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (abs < minute) return "à l'instant";
  if (abs < hour) return relativeFormat.format(Math.round(diffMs / minute), "minute");
  if (abs < day) return relativeFormat.format(Math.round(diffMs / hour), "hour");
  if (abs < 7 * day) return relativeFormat.format(Math.round(diffMs / day), "day");
  return formatDate(iso);
}

/** Part d'un total en pourcentage entier, sans division par zéro. */
export const percent = (part: number, total: number): number => (total > 0 ? Math.round((part / total) * 100) : 0);
