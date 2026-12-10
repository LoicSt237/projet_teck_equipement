import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, okJson, renderApi, requestsTo, routes } from "../../test/apiHarness";
import SettingsPage from "./SettingsPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

async function openSecurity(handlers = [routes({})]) {
  const result = renderApi(<SettingsPage />, { path: "/parametres", routePath: "/parametres", handlers });
  await userEvent.click(await screen.findByRole("tab", { name: "Sécurité" }, SLOW));
  return result;
}
async function fill(current: string, next: string, confirm: string) {
  await userEvent.type(screen.getByLabelText(/^Mot de passe actuel/), current);
  await userEvent.type(screen.getByLabelText(/^Nouveau mot de passe/), next);
  await userEvent.type(screen.getByLabelText(/^Confirmer/), confirm);
  await userEvent.click(screen.getByRole("button", { name: "Changer le mot de passe" }));
}

describe("changement de mot de passe contre l'API", () => {
  it("confirmation différente : refusée avant tout envoi", async () => {
    const { requests } = await openSecurity();
    await fill("Demo!2026pass", "Nouveau!2026pass", "Autre!2026pass");
    expect(await screen.findByText("Les deux mots de passe ne correspondent pas.", {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "PATCH", "/auth/password")).toHaveLength(0);
  });

  it("succès : PATCH /auth/password, message sans « simulation », formulaire vidé", async () => {
    const { requests } = await openSecurity([routes({ "PATCH /auth/password": () => okJson({ changed: true }) })]);
    await fill("Demo!2026pass", "Nouveau!2026pass", "Nouveau!2026pass");
    expect(await screen.findByText("Mot de passe modifié", {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
    expect(requestsTo(requests, "PATCH", "/auth/password")[0].body).toMatchObject({ currentPassword: "Demo!2026pass", newPassword: "Nouveau!2026pass" });
    expect(screen.getByLabelText(/^Mot de passe actuel/)).toHaveValue("");
  });

  it("mot de passe actuel faux (401) : erreur sous le champ, champ vidé et focalisé", async () => {
    await openSecurity([routes({ "PATCH /auth/password": () => apiError(401, "INVALID_CURRENT_PASSWORD", "faux") })]);
    await fill("Mauvais!2026pass", "Nouveau!2026pass", "Nouveau!2026pass");
    expect(await screen.findByText("Le mot de passe actuel est incorrect.", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Mot de passe actuel/)).toHaveValue("");
    expect(screen.getByLabelText(/^Mot de passe actuel/)).toHaveFocus();
  });

  it("mot de passe trop faible (400) : erreur rattachée au nouveau mot de passe", async () => {
    await openSecurity([routes({ "PATCH /auth/password": () => apiError(400, "VALIDATION_ERROR", "invalide", [{ field: "body.newPassword", message: "Mot de passe trop faible" }]) })]);
    await fill("Demo!2026pass", "Nouveau!2026pass", "Nouveau!2026pass");
    expect(await screen.findByText("Mot de passe trop faible", {}, SLOW)).toBeInTheDocument();
  });
});
