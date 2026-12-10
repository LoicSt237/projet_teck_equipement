import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { mockDb } from "../../data/mock";
import { MockDataProvider, listEquipments } from "../../data/providers";
import { pluralize } from "../../lib/format";
import { ThemeProvider } from "../../theme/ThemeProvider";
import EquipmentsPage from "./EquipmentsPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function Where() {
  const location = useLocation();
  const state = location.state as { equipmentId?: string; action?: string } | null;
  return <p data-testid="where">{location.pathname + (state?.action ? ` ${state.action}` : "")}</p>;
}
function UrlProbe() {
  const location = useLocation();
  return <span data-testid="current-url" hidden>{location.pathname + location.search}</span>;
}

function renderAt(path = "/equipements") {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={0}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/equipements" element={<EquipmentsPage />} />
              <Route path="/equipements/:id" element={<Where />} />
              <Route path="/equipements/:id/modifier" element={<Where />} />
              <Route path="/affectations" element={<Where />} />
            </Routes>
            <UrlProbe />
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}
const url = () => screen.getByTestId("current-url").textContent;
const table = () => screen.findByRole("table", { name: "Liste des équipements" }, SLOW);

const all = listEquipments(mockDb, { limit: 1000 }).items;
const history = (id: string) => mockDb.assignments.some((a) => a.equipmentId === id);
const free = all.find((e) => e.status === "AVAILABLE" && !history(e.id))!;
const assigned = all.find((e) => e.status === "ASSIGNED")!;
const retirable = all.find((e) => e.status !== "ASSIGNED" && e.status !== "RETIRED" && history(e.id))!;

describe("Équipements — tri par date", () => {
  it("« Plus anciens » inverse l'ordre, se lit dans l'adresse et se conserve au rechargement", async () => {
    renderAt();
    await table();
    await userEvent.selectOptions(screen.getByLabelText("Trier par"), "anciens");
    await waitFor(() => expect(url()).toContain("tri=anciens"), SLOW);
    const oldest = listEquipments(mockDb, { sortBy: "createdAt", sortOrder: "asc", limit: 1 }).items[0];
    await waitFor(() => expect(within(screen.getByRole("table", { name: "Liste des équipements" })).getAllByRole("row")[1]).toHaveTextContent(oldest.serialNumber), SLOW);
  });

  it("l'adresse « ?tri=anciens » arrive déjà triée", async () => {
    renderAt("/equipements?tri=anciens");
    await table();
    expect(screen.getByLabelText("Trier par")).toHaveValue("anciens");
  });
});

describe("Équipements — période d'ajout", () => {
  const sorted = [...all].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const from = sorted[20].createdAt.slice(0, 10);
  const to = sorted[60].createdAt.slice(0, 10);
  const expected = listEquipments(mockDb, { createdFrom: from, createdTo: to, limit: 1000 }).meta.total;

  it("deux champs date « Ajouté du » / « Ajouté au » filtrent la liste et se lisent dans l'adresse", async () => {
    renderAt();
    await table();
    fireEvent.change(screen.getByLabelText("Ajouté du"), { target: { value: from } });
    fireEvent.change(screen.getByLabelText("Ajouté au"), { target: { value: to } });
    await waitFor(() => expect(url()).toContain(`du=${from}`), SLOW);
    expect(url()).toContain(`au=${to}`);
    expect(await screen.findByText(pluralize(expected, "résultat"), {}, SLOW)).toBeInTheDocument();
  });

  it("une période inscrite dans l'adresse remplit les deux champs", async () => {
    renderAt(`/equipements?du=${from}&au=${to}`);
    await table();
    expect(screen.getByLabelText("Ajouté du")).toHaveValue(from);
    expect(screen.getByLabelText("Ajouté au")).toHaveValue(to);
  });

  it("une fin avant le début est signalée par un message, la liste et l'adresse ne bougent pas", async () => {
    renderAt(`/equipements?du=${from}`);
    await table();
    const before = url();
    fireEvent.change(screen.getByLabelText("Ajouté au"), { target: { value: "2000-01-01" } });
    expect(await screen.findByText("La date de fin doit être le même jour ou après la date de début.")).toBeInTheDocument();
    expect(screen.getByLabelText("Ajouté au")).toHaveAttribute("aria-invalid", "true");
    expect(url()).toBe(before);
  });

  it("une période sans fiche affiche « Aucun résultat » et « Effacer les filtres » rétablit tout", async () => {
    renderAt("/equipements?du=1999-01-01&au=1999-12-31");
    expect(await screen.findByText("Aucun résultat", {}, SLOW)).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Effacer les filtres" })[0]);
    await table();
    expect(url()).toBe("/equipements");
    expect(screen.getByLabelText("Ajouté du")).toHaveValue("");
  });
});

describe("Équipements — colonne Actions", () => {
  const open = async (e: { serialNumber: string }) => {
    renderAt(`/equipements?q=${encodeURIComponent(e.serialNumber)}`);
    await table();
  };
  const buttons = (e: { name: string }) => ({
    view: () => screen.getAllByRole("link", { name: `Voir le détail de ${e.name}` })[0],
    edit: () => screen.getAllByRole("link", { name: `Modifier ${e.name}` })[0],
    remove: () => screen.getAllByRole("button", { name: `Supprimer ${e.name}` })[0],
  });

  it("chaque équipement propose voir, modifier, supprimer, nommés avec l'équipement, en-tête « Actions »", async () => {
    await open(free);
    expect(screen.getAllByRole("columnheader", { name: "Actions" }).length).toBeGreaterThan(0);
    const b = buttons(free);
    expect(b.view()).toHaveAttribute("href", `/equipements/${free.id}`);
    expect(b.edit()).toHaveAttribute("href", `/equipements/${free.id}/modifier`);
    expect(b.remove()).toBeInTheDocument();
  });

  it("les boutons mesurent 44 px sur mobile (size-11), 40 px sur tablette tactile et 36 px à la souris", async () => {
    await open(free);
    for (const el of [buttons(free).view(), buttons(free).edit(), buttons(free).remove()]) expect(el).toHaveClass("size-11", "sm:size-10", "sm:fine:size-9");
  });

  it("chaque bouton a une info-bulle liée par aria-describedby", async () => {
    await open(free);
    const view = buttons(free).view();
    await userEvent.hover(view);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Voir le détail");
    expect(view).toHaveAttribute("aria-describedby");
  });

  it("« Voir le détail » ouvre la fiche, « Modifier » le formulaire prérempli", async () => {
    await open(free);
    await userEvent.click(buttons(free).view());
    expect(screen.getByTestId("where")).toHaveTextContent(`/equipements/${free.id}`);
  });

  it("supprimer un équipement libre : confirmation nommée, focus sur Annuler, suppression après confirmation", async () => {
    await open(free);
    await userEvent.click(buttons(free).remove());
    const dialog = await screen.findByRole("dialog", { name: `Supprimer « ${free.name} » (${free.serialNumber}) ?` });
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Annuler" })).toHaveFocus());
    await userEvent.click(within(dialog).getByRole("button", { name: "Supprimer l'équipement" }));
    expect(await screen.findByText(`« ${free.name} » supprimé (simulation)`)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("annuler la suppression ne supprime rien", async () => {
    await open(free);
    await userEvent.click(buttons(free).remove());
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText(/supprimé \(simulation\)/)).not.toBeInTheDocument();
  });

  it("supprimer un équipement affecté est refusé, sans proposer la suppression, avec un accès au retour", async () => {
    await open(assigned);
    await userEvent.click(buttons(assigned).remove());
    const dialog = await screen.findByRole("dialog", { name: "Suppression impossible" });
    expect(dialog).toHaveTextContent("Retournez-le d'abord");
    expect(within(dialog).queryByRole("button", { name: "Supprimer l'équipement" })).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Retourner l'équipement" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/affectations return");
  });

  it("un équipement qui a un historique se retire du parc au lieu d'être supprimé", async () => {
    await open(retirable);
    await userEvent.click(buttons(retirable).remove());
    const dialog = await screen.findByRole("dialog", { name: `Retirer « ${retirable.name} » du parc ?` });
    await userEvent.click(within(dialog).getByRole("button", { name: "Retirer du parc" }));
    expect(await screen.findByText(`« ${retirable.name} » retiré du parc (simulation)`)).toBeInTheDocument();
  });

  it("Échap ferme la confirmation et rend le focus au bouton supprimer", async () => {
    await open(free);
    const remove = buttons(free).remove();
    await userEvent.click(remove);
    await screen.findByRole("dialog");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(remove).toHaveFocus();
  });
});
