import { describe, expect, it } from "vitest";
import { EMPTY_USER, validateUser, type UserValues } from "./userValidation";

const dept = (id: string) => (id === "p1" ? "d1" : undefined);
const validate = validateUser(dept);
const valid: UserValues = { ...EMPTY_USER, firstName: "Awa", lastName: "Ndiaye", email: "awa.ndiaye@entreprise.com", password: "motdepasse1" };
const errorsOf = (patch: Partial<UserValues>) => validate({ ...valid, ...patch });

describe("validateUser", () => {
  it("un formulaire minimal valide ne produit aucune erreur (rôle Employé par défaut)", () => {
    expect(validate(valid)).toEqual({});
    expect(EMPTY_USER.role).toBe("EMPLOYE");
  });

  it("signale les champs obligatoires avec des messages qui disent quoi faire", () => {
    const e = validate(EMPTY_USER);
    expect(Object.keys(e).sort()).toEqual(["email", "firstName", "lastName", "password"]);
    expect(e.email).toBe("Saisissez votre adresse e-mail.");
  });

  it("e-mail, mot de passe (8 à 128) et noms (100 max) suivent les règles de l'API", () => {
    expect(errorsOf({ email: "pas-un-mail" }).email).toMatch(/pas valide/);
    expect(errorsOf({ password: "court" }).password).toBe("Le mot de passe doit contenir au moins 8 caractères.");
    expect(errorsOf({ password: "x".repeat(129) }).password).toMatch(/128/);
    expect(errorsOf({ firstName: "x".repeat(101) }).firstName).toMatch(/100 caractères/);
  });

  it("refuse un rôle inconnu", () => {
    expect(errorsOf({ role: "SUPERMAN" }).role).toBe("Choisissez un rôle.");
    for (const role of ["ADMIN", "RESPONSABLE", "AUDITEUR", "EMPLOYE"]) expect(errorsOf({ role }).role).toBeUndefined();
  });

  it("le poste doit appartenir au département choisi", () => {
    expect(errorsOf({ positionId: "p1" }).positionId).toBe("Choisissez d'abord le département du poste.");
    expect(errorsOf({ positionId: "p1", departmentId: "d2" }).positionId).toBe("Ce poste n'appartient pas au département choisi.");
    expect(errorsOf({ positionId: "p1", departmentId: "d1" }).positionId).toBeUndefined();
  });

  it("téléphone et pays sont limités à 100 caractères", () => {
    expect(errorsOf({ phone: "x".repeat(101) }).phone).toBeDefined();
    expect(errorsOf({ country: "x".repeat(101) }).country).toBeDefined();
  });
});
