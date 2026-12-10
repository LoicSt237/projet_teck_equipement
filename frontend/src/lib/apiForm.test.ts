import { describe, expect, it } from "vitest";
import { ApiError, NetworkError } from "../api/http";
import { apiErrorToSubmitResult } from "./apiForm";

type K = "name" | "serialNumber" | "category";
const mapping = { fields: ["name", "serialNumber", "category"] as const, fieldNames: { categoryId: "category" } as Record<string, K> };
const map = (error: unknown, extra: Partial<Parameters<typeof apiErrorToSubmitResult<K>>[1]> = {}) => apiErrorToSubmitResult<K>(error, { ...mapping, ...extra });
const validation = (details: unknown) => new ApiError("VALIDATION_ERROR", 400, "Données invalides", details);

describe("400 de validation", () => {
  it("rattache chaque message à son champ (préfixe « body. » retiré) et place le focus sur le premier champ en erreur", () => {
    const result = map(validation([{ field: "body.serialNumber", message: "Déjà utilisé" }, { field: "body.name", message: "Nom requis" }]));
    expect(result).toEqual({ ok: false, fieldErrors: { serialNumber: "Déjà utilisé", name: "Nom requis" }, focus: "name" });
  });

  it("traduit un nom de champ de l'API vers celui du formulaire", () => {
    const result = map(validation([{ field: "body.categoryId", message: "Catégorie inconnue" }]));
    expect(result).toMatchObject({ fieldErrors: { category: "Catégorie inconnue" }, focus: "category" });
  });

  it("garde le premier message quand un champ a plusieurs erreurs", () => {
    const result = map(validation([{ field: "body.name", message: "Premier" }, { field: "body.name", message: "Second" }]));
    expect(result).toMatchObject({ fieldErrors: { name: "Premier" } });
  });

  it("un champ inconnu du formulaire passe en message général, sans perdre les champs connus", () => {
    const result = map(validation([{ field: "body.name", message: "Nom requis" }, { field: "body.autre", message: "Valeur inattendue" }]));
    expect(result).toMatchObject({ fieldErrors: { name: "Nom requis" }, focus: "name", formError: { detail: "Valeur inattendue" } });
  });

  it("aucun champ reconnu : message général avec les détails", () => {
    const result = map(validation([{ field: "body.autre", message: "Valeur inattendue" }]));
    expect(result).toMatchObject({ ok: false, formError: { title: "Certaines informations sont invalides", detail: "Valeur inattendue" } });
    expect(result).not.toHaveProperty("fieldErrors");
  });

  it("sans détail exploitable : message de l'API", () => {
    expect(map(validation(undefined))).toMatchObject({ formError: { detail: "Données invalides" } });
  });
});

describe("règles métier (codes)", () => {
  it("un code rattaché à un champ affiche le message sous ce champ et le focalise", () => {
    const error = new ApiError("EQUIPMENT_SERIAL_TAKEN", 409, "Numéro de série déjà utilisé");
    const result = map(error, { codes: { EQUIPMENT_SERIAL_TAKEN: { field: "serialNumber", message: "Ce numéro de série existe déjà" } } });
    expect(result).toEqual({ ok: false, fieldErrors: { serialNumber: "Ce numéro de série existe déjà" }, focus: "serialNumber" });
  });

  it("un code général affiche son titre et son explication dans le formulaire", () => {
    const error = new ApiError("LAST_ADMIN_PROTECTED", 409, "Dernier administrateur");
    const result = map(error, { codes: { LAST_ADMIN_PROTECTED: { title: "Dernier administrateur actif", detail: "Nommez un autre administrateur d'abord." } } });
    expect(result).toEqual({ ok: false, formError: { title: "Dernier administrateur actif", detail: "Nommez un autre administrateur d'abord." } });
  });

  it("un refus métier non répertorié affiche le message de l'API, rédigé pour l'utilisateur", () => {
    expect(map(new ApiError("SOMETHING_NEW", 409, "Action impossible pour l'instant"))).toEqual({
      ok: false,
      formError: { title: "L'opération a été refusée", detail: "Action impossible pour l'instant" },
    });
  });
});

describe("autres échecs", () => {
  it("403 : message sur place, l'utilisateur garde son écran", () => {
    expect(map(new ApiError("FORBIDDEN", 403, "Accès refusé"))).toMatchObject({ formError: { title: "Action non autorisée" } });
  });

  it("429 : invite à patienter", () => {
    expect(map(new ApiError("RATE_LIMITED", 429, "Trop de requêtes"))).toMatchObject({ formError: { title: "Trop de tentatives" } });
  });

  it("panne réseau : message dédié qui rassure sur la saisie conservée", () => {
    const result = map(new NetworkError());
    expect(result).toMatchObject({ ok: false, formError: { title: "Serveur injoignable" } });
    expect(JSON.stringify(result)).toContain("conservées");
  });

  it("500 et réponse illisible : message général, jamais le détail technique", () => {
    for (const error of [new ApiError("INTERNAL_ERROR", 500, "ECONNREFUSED 127.0.0.1:5432"), new ApiError("INVALID_RESPONSE", 502, "gateway")]) {
      const result = map(error);
      expect(result).toMatchObject({ formError: { title: "Une erreur est survenue" } });
      expect(JSON.stringify(result)).not.toMatch(/ECONNREFUSED|gateway/);
    }
  });

  it("erreur inattendue (pas une ApiError) : message général", () => {
    const result = map(new Error("détail technique secret"));
    expect(result).toMatchObject({ formError: { title: "Une erreur est survenue" } });
    expect(JSON.stringify(result)).not.toContain("secret");
  });
});
