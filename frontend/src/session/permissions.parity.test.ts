import { describe, expect, it } from "vitest";
// Fichier du backend (même dépôt) : la matrice du frontend doit en être le reflet exact.
import { PERMISSIONS as BACKEND, ROLES } from "../../../src/shared/auth/permissions";
import { PERMISSIONS, isAllowed } from "./permissions";

describe("matrice de droits du frontend = matrice du backend", () => {
  it("mêmes actions, ni plus ni moins", () => {
    expect(Object.keys(PERMISSIONS).sort()).toEqual(Object.keys(BACKEND).sort());
  });

  it.each(Object.keys(BACKEND))("« %s » : mêmes rôles autorisés", (action) => {
    const expected = [...(BACKEND as Record<string, readonly string[]>)[action]].sort();
    const actual = [...(PERMISSIONS as Record<string, readonly string[]>)[action]].sort();
    expect(actual).toEqual(expected);
  });

  it("isAllowed donne le même verdict que le backend pour chaque couple rôle × action", () => {
    for (const action of Object.keys(BACKEND)) {
      for (const role of ROLES) {
        const backendAllows = (BACKEND as Record<string, readonly string[]>)[action].includes(role);
        expect(isAllowed(action as keyof typeof PERMISSIONS, role), `${role} × ${action}`).toBe(backendAllows);
      }
    }
  });

  it("sans rôle (personne de connecté), rien n'est autorisé", () => {
    for (const action of Object.keys(PERMISSIONS)) expect(isAllowed(action as keyof typeof PERMISSIONS, null)).toBe(false);
  });
});
