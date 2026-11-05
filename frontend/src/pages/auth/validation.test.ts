import { describe, expect, it } from "vitest";
import {
  validateEmail,
  validateLogin,
  validateLoginPassword,
  validateName,
  validateNewPassword,
  validateRegister,
} from "./validation";

describe("validateEmail", () => {
  it("refuse une adresse vide ou faite d'espaces, avec un message qui dit quoi faire", () => {
    expect(validateEmail("")).toBe("Saisissez votre adresse e-mail.");
    expect(validateEmail("   ")).toBe("Saisissez votre adresse e-mail.");
  });

  it.each(["sans-arobase", "a@b", "a b@c.com", "@c.com", "a@.com", "a@b.c"])("refuse « %s » avec un exemple valide", (bad) => {
    expect(validateEmail(bad)).toMatch(/pas valide.*Exemple/);
  });

  it.each(["prenom.nom@entreprise.com", "a@b.cm", "  espaces@autour.fr  ", "x+tag@sous.domaine.example"])("accepte « %s »", (good) => {
    expect(validateEmail(good)).toBeUndefined();
  });

  it("refuse plus de 200 caractères, comme l'API", () => {
    expect(validateEmail(`${"a".repeat(195)}@b.com`)).toMatch(/200 caractères/);
  });
});

describe("mots de passe", () => {
  it("à la connexion : seul un mot de passe vide est refusé (aucune règle de longueur révélée)", () => {
    expect(validateLoginPassword("")).toBe("Saisissez votre mot de passe.");
    expect(validateLoginPassword("a")).toBeUndefined();
  });

  it("à l'inscription : 8 à 128 caractères", () => {
    expect(validateNewPassword("")).toBe("Choisissez un mot de passe.");
    expect(validateNewPassword("1234567")).toBe("Le mot de passe doit contenir au moins 8 caractères.");
    expect(validateNewPassword("12345678")).toBeUndefined();
    expect(validateNewPassword("x".repeat(128))).toBeUndefined();
    expect(validateNewPassword("x".repeat(129))).toBe("Le mot de passe ne doit pas dépasser 128 caractères.");
  });
});

describe("validateName", () => {
  it("exige un prénom et un nom, ignore les espaces de bord, limite à 100 caractères", () => {
    expect(validateName("", "prénom")).toBe("Saisissez votre prénom.");
    expect(validateName("   ", "nom")).toBe("Saisissez votre nom.");
    expect(validateName("Awa", "prénom")).toBeUndefined();
    expect(validateName("Ngo Bayiha-Ndongo épouse Atangana", "nom")).toBeUndefined();
    expect(validateName("x".repeat(101), "nom")).toBe("Le nom ne doit pas dépasser 100 caractères.");
  });
});

describe("validation d'un formulaire entier", () => {
  it("connexion : liste uniquement les champs en erreur", () => {
    expect(validateLogin({ email: "", password: "" })).toEqual({ email: "Saisissez votre adresse e-mail.", password: "Saisissez votre mot de passe." });
    expect(validateLogin({ email: "a@b.cm", password: "x" })).toEqual({});
    expect(Object.keys(validateLogin({ email: "a@b.cm", password: "" }))).toEqual(["password"]);
  });

  it("inscription : quatre champs contrôlés", () => {
    const errors = validateRegister({ firstName: "", lastName: "", email: "mauvais", password: "court" });
    expect(Object.keys(errors).sort()).toEqual(["email", "firstName", "lastName", "password"]);
    expect(validateRegister({ firstName: "Awa", lastName: "Diallo", email: "awa@equipcore.example", password: "motdepasse" })).toEqual({});
  });
});
