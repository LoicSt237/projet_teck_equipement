import { describe, expect, it } from "vitest";
import { validatePasswordChange } from "./securityValidation";

describe("validatePasswordChange", () => {
  const ok = { current: "ancienmotdepasse", next: "nouveaumotdepasse", confirm: "nouveaumotdepasse" };

  it("accepte un changement cohérent", () => {
    expect(validatePasswordChange(ok)).toEqual({});
  });

  it("exige les trois champs", () => {
    const e = validatePasswordChange({ current: "", next: "", confirm: "" });
    expect(e.current).toBe("Saisissez votre mot de passe actuel.");
    expect(e.next).toBe("Choisissez un mot de passe.");
    expect(e.confirm).toBe("Confirmez le nouveau mot de passe.");
  });

  it("le nouveau mot de passe fait 8 à 128 caractères et diffère de l'actuel", () => {
    expect(validatePasswordChange({ ...ok, next: "court", confirm: "court" }).next).toBe("Le mot de passe doit contenir au moins 8 caractères.");
    expect(validatePasswordChange({ ...ok, next: "x".repeat(129), confirm: "x".repeat(129) }).next).toMatch(/128/);
    expect(validatePasswordChange({ ...ok, next: ok.current, confirm: ok.current }).next).toBe("Le nouveau mot de passe doit être différent de l'actuel.");
  });

  it("la confirmation doit être identique, sans doubler le message quand le nouveau est déjà invalide", () => {
    expect(validatePasswordChange({ ...ok, confirm: "autrechose123" }).confirm).toBe("Les deux mots de passe ne correspondent pas.");
    expect(validatePasswordChange({ ...ok, next: "court", confirm: "autre" }).confirm).toBeUndefined();
  });
});
