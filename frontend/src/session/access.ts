import type { NavItem } from "../app/nav";
import type { Role } from "../data/types";
import { isAllowed, type Action } from "./permissions";

/**
 * Registre des écrans : ce que l'API fournit (`api`) et le droit qu'exige son ouverture (`action`).
 * - `api: false` : aucun module backend ne correspond ; l'écran n'existe qu'en mode `mock` (masqué en mode `api`).
 * - `action` : droit de lecture de l'API pour cet écran ; sans lui, tout utilisateur connecté peut l'ouvrir.
 * Source de la navigation ET des gardes de routes : on ne peut pas oublier l'un en corrigeant l'autre.
 */
export interface ScreenAccess {
  path: string;
  api: boolean;
  action?: Action;
}

export const SCREEN_ACCESS: readonly ScreenAccess[] = [
  { path: "/", api: true, action: "dashboard:read" },
  { path: "/equipements", api: true, action: "equipment:read" },
  { path: "/equipements/nouveau", api: true, action: "equipment:write" },
  { path: "/equipements/:id", api: true, action: "equipment:read" },
  { path: "/equipements/:id/modifier", api: true, action: "equipment:write" },
  { path: "/affectations", api: true, action: "assignment:read" },
  { path: "/inventaires", api: true, action: "inventory:read" },
  { path: "/inventaires/fantomes", api: true, action: "inventory:read" },
  { path: "/inventaires/:id", api: true, action: "inventory:read" },
  // Planche d'étiquettes : réservée aux rôles qui modifient les équipements (hors navigation : on y arrive depuis la liste ou la fiche).
  // Scan simple ouvert à tout utilisateur connecté ; le mode inventaire exige inventory:write (vérifié dans l'écran).
  { path: "/scanner", api: true },
  { path: "/etiquettes", api: true, action: "equipment:write" },
  { path: "/maintenance", api: false },
  { path: "/rapports", api: false },
  { path: "/departements", api: true, action: "organization:read" },
  // La gestion des catégories (création, import, vidage) est réservée à l'administrateur ; les autres rôles les choisissent dans les formulaires.
  { path: "/categories", api: true, action: "category:write" },
  { path: "/utilisateurs", api: true, action: "users:read" },
  { path: "/audit", api: true, action: "audit:read" },
  { path: "/parametres", api: true },
  { path: "/design", api: true },
  { path: "/design/mobile", api: true },
  // Ancienne page « accès refusé » : remplacée par la page 404 commune en mode api (voir design D5).
  { path: "/acces-refuse", api: false },
];

export function accessFor(path: string): ScreenAccess | undefined {
  return SCREEN_ACCESS.find((s) => s.path === path);
}

/** Vrai quand l'écran doit être proposé : disponible dans le mode courant et autorisé pour le rôle. */
export function isScreenAvailable(screen: ScreenAccess | undefined, mode: "mock" | "api", role: Role | null): boolean {
  if (mode === "mock") return true;
  if (!screen) return true;
  if (!screen.api) return false;
  return screen.action === undefined || isAllowed(screen.action, role);
}

export function visibleNavItems(items: readonly NavItem[], mode: "mock" | "api", role: Role | null): NavItem[] {
  return items.filter((item) => isScreenAvailable(accessFor(item.to), mode, role));
}

/** Adresse de retour après connexion : uniquement un chemin interne (jamais une adresse externe ni « // »). */
export function safeReturnPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\") || raw.startsWith("/connexion") || raw.startsWith("/inscription")) return "/";
  return raw;
}

export function loginPathFor(location: { pathname: string; search: string }): string {
  const target = `${location.pathname}${location.search}`;
  return target === "/" ? "/connexion" : `/connexion?retour=${encodeURIComponent(target)}`;
}
