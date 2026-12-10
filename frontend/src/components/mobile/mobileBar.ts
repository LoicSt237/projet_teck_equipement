import type { NavItem } from "../../app/nav";

/** Disposition de la barre basse : deux entrées à gauche, le scanner au centre, une entrée à droite, puis « Plus ». */
export interface MobileBarLayout {
  left: NavItem[];
  center: NavItem | null;
  right: NavItem | null;
  /** Tout le reste, rangé dans « Plus ». */
  more: NavItem[];
}

const LEFT = ["/", "/equipements"];
const CENTER = "/scanner";
/** Quatrième destination : les inventaires, ou à défaut les affectations (un rôle sans inventaires garde ainsi cinq emplacements et un scanner centré). */
const RIGHT_CANDIDATES = ["/inventaires", "/affectations"];

/**
 * Répartit les destinations visibles pour le rôle courant. Seules les destinations réellement visibles (droits compris) sont placées ;
 * le scanner reste au centre tant qu'il y a deux entrées de chaque côté.
 */
export function layoutMobileBar(visible: readonly NavItem[]): MobileBarLayout {
  const byPath = new Map(visible.map((item) => [item.to, item]));
  const left = LEFT.map((to) => byPath.get(to)).filter((i): i is NavItem => Boolean(i));
  const center = byPath.get(CENTER) ?? null;
  const right = RIGHT_CANDIDATES.map((to) => byPath.get(to)).find(Boolean) ?? null;
  const placed = new Set([...left, center, right].filter((i): i is NavItem => Boolean(i)).map((i) => i.to));
  return { left, center, right, more: visible.filter((i) => !placed.has(i.to)) };
}

/** Une destination est active quand l'adresse est la sienne (accueil : exactement) ou l'une de ses sous-pages. */
export function isTabActive(to: string, pathname: string): boolean {
  return to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(`${to}/`);
}
