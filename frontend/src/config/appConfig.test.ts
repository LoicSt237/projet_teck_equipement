import { describe, expect, it } from "vitest";
import { isApiMode, readConfig } from "./appConfig";

describe("configuration du mode de données", () => {
  it("sans variable : mode mock, aucune adresse, aucune erreur", () => {
    expect(readConfig({})).toEqual({ mode: "mock", apiUrl: null, error: null });
  });

  it("mode mock explicite : l'adresse de l'API est ignorée", () => {
    expect(readConfig({ VITE_API_MODE: "mock", VITE_API_URL: "http://localhost:3000" })).toEqual({ mode: "mock", apiUrl: null, error: null });
  });

  it("mode api avec adresse : lue sans barre finale ni espaces", () => {
    expect(readConfig({ VITE_API_MODE: "api", VITE_API_URL: " http://localhost:3000/ " })).toEqual({
      mode: "api",
      apiUrl: "http://localhost:3000",
      error: null,
    });
    expect(readConfig({ VITE_API_MODE: "api", VITE_API_URL: "https://api.exemple.com/v1//" }).apiUrl).toBe("https://api.exemple.com/v1");
  });

  it("la valeur du mode est insensible à la casse et aux espaces", () => {
    expect(readConfig({ VITE_API_MODE: " API ", VITE_API_URL: "http://localhost:3000" }).mode).toBe("api");
  });

  it("mode api sans adresse : erreur explicite, aucune adresse inventée", () => {
    for (const env of [{ VITE_API_MODE: "api" }, { VITE_API_MODE: "api", VITE_API_URL: "   " }]) {
      const config = readConfig(env);
      expect(config.apiUrl).toBeNull();
      expect(config.error).toMatch(/VITE_API_URL/);
      expect(isApiMode(config)).toBe(false);
    }
  });

  it("adresse invalide ou autre protocole : erreur", () => {
    expect(readConfig({ VITE_API_MODE: "api", VITE_API_URL: "pas une adresse" }).error).toMatch(/pas une adresse valide/);
    expect(readConfig({ VITE_API_MODE: "api", VITE_API_URL: "ftp://exemple.com" }).error).toMatch(/http/);
    expect(readConfig({ VITE_API_MODE: "api", VITE_API_URL: "localhost:3000" }).error).not.toBeNull();
  });

  it("mode inconnu : erreur plutôt qu'un repli silencieux sur les données fictives", () => {
    const config = readConfig({ VITE_API_MODE: "prod" });
    expect(config.error).toMatch(/« prod »/);
    expect(isApiMode(config)).toBe(false);
  });

  it("isApiMode n'est vrai que pour une configuration api valide", () => {
    expect(isApiMode(readConfig({ VITE_API_MODE: "api", VITE_API_URL: "http://localhost:3000" }))).toBe(true);
    expect(isApiMode(readConfig({}))).toBe(false);
  });

  it("valeurs non textuelles (booléens de Vite) traitées comme absentes", () => {
    expect(readConfig({ VITE_API_MODE: true as unknown as string })).toEqual({ mode: "mock", apiUrl: null, error: null });
  });
});
