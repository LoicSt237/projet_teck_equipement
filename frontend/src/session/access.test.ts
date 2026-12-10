import { describe, expect, it } from "vitest";
import { NAV_ITEMS } from "../app/nav";
import { SCREEN_ACCESS, accessFor, isScreenAvailable, loginPathFor, safeReturnPath, visibleNavItems } from "./access";

const labels = (items: ReturnType<typeof visibleNavItems>) => items.map((i) => i.label);

describe("navigation selon le mode et le rôle", () => {
  it("mode mock : tous les écrans, quel que soit le rôle", () => {
    expect(visibleNavItems(NAV_ITEMS, "mock", null)).toHaveLength(NAV_ITEMS.length);
    expect(visibleNavItems(NAV_ITEMS, "mock", "EMPLOYE")).toHaveLength(NAV_ITEMS.length);
  });

  it("mode api : Maintenance et Rapports disparaissent pour tous les rôles", () => {
    for (const role of ["ADMIN", "RESPONSABLE", "AUDITEUR", "EMPLOYE"] as const) {
      const shown = labels(visibleNavItems(NAV_ITEMS, "api", role));
      expect(shown, role).not.toContain("Maintenance");
      expect(shown, role).not.toContain("Rapports");
    }
  });

  it("mode api, administrateur : tous les écrans que l'API fournit", () => {
    expect(labels(visibleNavItems(NAV_ITEMS, "api", "ADMIN"))).toEqual(["Tableau de bord", "Équipements", "Affectations", "Inventaires", "Scanner", "Départements", "Catégories", "Utilisateurs", "Audit", "Paramètres"]);
  });

  it("mode api, employé : ni utilisateurs, ni audit, ni inventaires", () => {
    expect(labels(visibleNavItems(NAV_ITEMS, "api", "EMPLOYE"))).toEqual(["Tableau de bord", "Équipements", "Affectations", "Scanner", "Départements", "Paramètres"]);
  });

  it("le scanner est ouvert à tous les rôles (scan simple) ; les étiquettes sont réservées à ceux qui modifient les équipements", () => {
    for (const role of ["ADMIN", "RESPONSABLE", "AUDITEUR", "EMPLOYE"] as const) {
      expect(labels(visibleNavItems(NAV_ITEMS, "api", role))).toContain("Scanner");
      expect(isScreenAvailable(accessFor("/scanner"), "api", role)).toBe(true);
    }
    expect(isScreenAvailable(accessFor("/etiquettes"), "api", "RESPONSABLE")).toBe(true);
    expect(isScreenAvailable(accessFor("/etiquettes"), "api", "AUDITEUR")).toBe(false);
    expect(isScreenAvailable(accessFor("/etiquettes"), "api", "EMPLOYE")).toBe(false);
    // Les étiquettes ne figurent pas dans la navigation : on y arrive depuis la liste ou la fiche.
    expect(NAV_ITEMS.some((i) => i.to === "/etiquettes")).toBe(false);
  });

  it("mode api, responsable : pas de catégories (gestion réservée à l'administrateur)", () => {
    expect(labels(visibleNavItems(NAV_ITEMS, "api", "RESPONSABLE"))).not.toContain("Catégories");
  });

  it("mode api, auditeur : lecture seule des inventaires et de l'audit, pas des utilisateurs", () => {
    const shown = labels(visibleNavItems(NAV_ITEMS, "api", "AUDITEUR"));
    expect(shown).toContain("Audit");
    expect(shown).toContain("Inventaires");
    expect(shown).not.toContain("Utilisateurs");
  });

  it("chaque entrée de navigation a une ligne dans le registre des écrans (aucun oubli)", () => {
    for (const item of NAV_ITEMS) expect(accessFor(item.to), item.to).toBeDefined();
  });
});

describe("accès à un écran", () => {
  const equipmentNew = accessFor("/equipements/nouveau");
  it("l'écran de création exige le droit d'écriture sur les équipements", () => {
    expect(isScreenAvailable(equipmentNew, "api", "RESPONSABLE")).toBe(true);
    expect(isScreenAvailable(equipmentNew, "api", "AUDITEUR")).toBe(false);
    expect(isScreenAvailable(equipmentNew, "api", "EMPLOYE")).toBe(false);
    expect(isScreenAvailable(equipmentNew, "api", null)).toBe(false);
  });

  it("un écran sans droit requis (paramètres) est ouvert à tout utilisateur connecté", () => {
    expect(isScreenAvailable(accessFor("/parametres"), "api", "EMPLOYE")).toBe(true);
  });

  it("une adresse absente du registre n'est pas bloquée ici (c'est la route inconnue qui la traite)", () => {
    expect(isScreenAvailable(accessFor("/inconnue"), "api", "EMPLOYE")).toBe(true);
  });

  it("l'ancienne page « accès refusé » n'existe plus en mode api", () => {
    expect(isScreenAvailable(accessFor("/acces-refuse"), "api", "ADMIN")).toBe(false);
    expect(isScreenAvailable(accessFor("/acces-refuse"), "mock", "ADMIN")).toBe(true);
  });

  it("les écrans sans équivalent backend sont ceux déclarés dans ECRANS.md", () => {
    expect(SCREEN_ACCESS.filter((s) => !s.api && s.path !== "/acces-refuse").map((s) => s.path)).toEqual(["/maintenance", "/rapports"]);
  });
});

describe("adresse de retour après connexion", () => {
  it("conserve un chemin interne avec ses paramètres", () => {
    expect(safeReturnPath("/equipements?q=dell&page=2")).toBe("/equipements?q=dell&page=2");
  });
  it.each([null, undefined, "", "equipements", "https://pirate.example", "//pirate.example", "/\\pirate.example", "javascript:alert(1)", "/connexion", "/inscription"])(
    "« %s » retombe sur le tableau de bord",
    (raw) => {
      expect(safeReturnPath(raw as string | null | undefined)).toBe("/");
    },
  );
  it("la redirection vers la connexion mémorise l'adresse demandée, encodée", () => {
    expect(loginPathFor({ pathname: "/equipements", search: "?q=écran&page=2" })).toBe(`/connexion?retour=${encodeURIComponent("/equipements?q=écran&page=2")}`);
  });
  it("depuis la racine, pas de paramètre inutile", () => {
    expect(loginPathFor({ pathname: "/", search: "" })).toBe("/connexion");
  });
  it("aller-retour : l'adresse mémorisée est retrouvée telle quelle", () => {
    const login = loginPathFor({ pathname: "/audit", search: "?module=auth" });
    const back = new URL(login, "http://x").searchParams.get("retour");
    expect(safeReturnPath(back)).toBe("/audit?module=auth");
  });
});
