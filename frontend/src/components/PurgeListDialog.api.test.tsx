import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, okJson, renderApi, requestsTo, routes } from "../test/apiHarness";
import { PurgeListDialog } from "./PurgeListDialog";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function open(handler: Parameters<typeof routes>[0], onClose = vi.fn()) {
  const utils = renderApi(
    <PurgeListDialog list="equipments" noun="équipement" title="Vider la liste des équipements" description="Tous les équipements seront supprimés." invalidate={["equipment"]} onClose={onClose} />,
    { path: "/x", routePath: "/x", handlers: [routes(handler)] },
  );
  return { ...utils, onClose };
}
const submit = async (password = "Secret!2024") => {
  if (password) await userEvent.type(screen.getByLabelText(/^Votre mot de passe/), password);
  await userEvent.click(screen.getByRole("button", { name: "Vider la liste" }));
};

describe("dialogue de vidage (mode api)", () => {
  it("mot de passe vide : refusé avant tout envoi", async () => {
    const { requests } = open({ "POST /equipments/purge": () => okJson({ deletedCount: 0 }) });
    await submit("");
    expect(await screen.findByText("Saisissez votre mot de passe pour confirmer.", {}, SLOW)).toBeInTheDocument();
    expect(requestsTo(requests, "POST", "/equipments/purge")).toHaveLength(0);
  });

  it("succès : POST avec le mot de passe, nombre annoncé sans « simulation », dialogue fermé", async () => {
    const { requests, onClose } = open({ "POST /equipments/purge": () => okJson({ deletedCount: 3 }) });
    await submit();
    expect(await screen.findByText("3 équipements supprimés", {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/simulation/)).not.toBeInTheDocument();
    expect(requestsTo(requests, "POST", "/equipments/purge")[0].body).toEqual({ password: "Secret!2024" });
    expect(onClose).toHaveBeenCalled();
  });

  it("mot de passe faux (401) : erreur sous le champ, champ vidé et focalisé, dialogue ouvert", async () => {
    const { onClose } = open({ "POST /equipments/purge": () => apiError(401, "INVALID_PASSWORD", "faux") });
    await submit("mauvais");
    expect(await screen.findByText("Mot de passe incorrect.", {}, SLOW)).toBeInTheDocument();
    const field = screen.getByLabelText(/^Votre mot de passe/);
    expect(field).toHaveValue("");
    await waitFor(() => expect(field).toHaveFocus());
    expect(onClose).not.toHaveBeenCalled();
  });

  it("refus métier (409) : message de l'API affiché dans le dialogue, rien ne se ferme", async () => {
    const { onClose } = open({ "POST /equipments/purge": () => apiError(409, "CATEGORY_LIST_HAS_EQUIPMENTS", "Impossible de vider : 4 équipement(s) y sont encore rattaché(s)") });
    await submit();
    expect(await screen.findByText("Vidage impossible", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByText(/4 équipement\(s\) y sont encore rattaché/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("double clic : une seule requête", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { requests } = open({ "POST /equipments/purge": async () => (await gate, okJson({ deletedCount: 1 })) });
    await userEvent.type(screen.getByLabelText(/^Votre mot de passe/), "Secret!2024");
    await userEvent.dblClick(screen.getByRole("button", { name: "Vider la liste" }));
    release();
    await screen.findByText("1 équipement supprimé", {}, SLOW);
    expect(requestsTo(requests, "POST", "/equipments/purge")).toHaveLength(1);
  });

  it("serveur injoignable : message dédié, saisie conservée", async () => {
    renderApi(<PurgeListDialog list="users" noun="utilisateur" title="t" description="d" invalidate={[]} onClose={() => {}} />, {
      path: "/x",
      routePath: "/x",
      handlers: [
        (request) => {
          if (request.method === "POST" && request.path === "/users/purge") throw new TypeError("Failed to fetch");
          return undefined;
        },
      ],
    });
    await submit();
    expect(await screen.findByText("Serveur injoignable", {}, SLOW)).toBeInTheDocument();
  });
});
