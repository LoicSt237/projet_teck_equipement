import type { Page } from "@playwright/test";

/** Identifiants des données fictives (src/data/mock/helpers.ts : préfixe + 12 chiffres). */
const EQUIPMENT = "b1000000-0000-4000-8000-000000000001";
const INVENTORY = "1a000000-0000-4000-8000-000000000001";

export interface Screen {
  name: string;
  path: string;
}

/** Les 20 écrans (ou états d'écran) à contrôler. */
export const SCREENS: Screen[] = [
  { name: "connexion", path: "/connexion" },
  { name: "inscription", path: "/inscription" },
  { name: "tableau de bord", path: "/" },
  { name: "équipements", path: "/equipements" },
  { name: "équipements (vide)", path: "/equipements?etat=vide" },
  { name: "détail d'un équipement", path: `/equipements/${EQUIPMENT}` },
  { name: "nouvel équipement", path: "/equipements/nouveau" },
  { name: "modifier un équipement", path: `/equipements/${EQUIPMENT}/modifier` },
  { name: "affectations", path: "/affectations" },
  { name: "inventaires", path: "/inventaires" },
  { name: "détail d'un inventaire", path: `/inventaires/${INVENTORY}` },
  { name: "équipements à surveiller", path: "/inventaires/fantomes" },
  { name: "scanner", path: "/scanner" },
  { name: "étiquettes", path: "/etiquettes" },
  { name: "étiquettes (sélection)", path: `/etiquettes?ids=${EQUIPMENT}` },
  { name: "fiche publique d'un équipement", path: `/e/${EQUIPMENT}` },
  { name: "maintenance", path: "/maintenance" },
  { name: "rapports", path: "/rapports" },
  { name: "départements", path: "/departements" },
  { name: "catégories", path: "/categories" },
  { name: "utilisateurs", path: "/utilisateurs" },
  { name: "audit", path: "/audit" },
  { name: "paramètres", path: "/parametres" },
  { name: "accès refusé", path: "/acces-refuse" },
  { name: "page introuvable", path: "/une-page-qui-n-existe-pas" },
  { name: "catalogue du design system", path: "/design" },
  { name: "maquettes mobiles", path: "/design/mobile" },
];

export type Theme = "light" | "dark";
export const THEMES: Theme[] = ["light", "dark"];

/** Ouvre l'écran dans le thème demandé et attend la fin des chargements simulés (squelettes). */
export async function openScreen(page: Page, path: string, theme: Theme): Promise<void> {
  await page.addInitScript((t) => window.localStorage.setItem("equipcore-theme", t), theme);
  await page.goto(path);
  await page.locator("h1").first().waitFor();
  await page.locator('[aria-busy="true"]').first().waitFor({ state: "detached", timeout: 10_000 }).catch(() => {});
}
