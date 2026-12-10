import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { mockDb } from "../../data/mock";
import { NOW } from "../../data/mock/helpers";
import { MockDataProvider } from "../../data/providers";
import { ThemeProvider } from "../../theme/ThemeProvider";
import AssignmentsPage from "./AssignmentsPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

const active = mockDb.assignments.filter((a) => a.status === "ACTIVE");
const firstUserHolder = active.find((a) => a.assigneeType === "USER")!;

function renderPage(entry: string | { pathname: string; state: unknown } = "/affectations") {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={0}>
          <MemoryRouter initialEntries={[entry]}>
            <AssignmentsPage />
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

async function ready() {
  await screen.findByRole("heading", { level: 1, name: "Affectations" }, SLOW);
  await screen.findByRole("table", {}, SLOW);
}

const openMenu = async (assignment: (typeof active)[number]) => {
  // Tableau et cartes sont tous deux dans le DOM (un seul est visible selon la largeur) : on prend le premier.
  const buttons = await screen.findAllByRole("button", { name: `Actions pour ${assignment.equipmentName}` }, SLOW);
  await userEvent.click(buttons[0]);
};

describe("liste", () => {
  it("affiche les indicateurs, la liste en cours et signale les retours en retard", async () => {
    renderPage();
    await ready();
    const overdue = active.filter((a) => a.expectedReturnAt && Date.parse(a.expectedReturnAt) < NOW).length;
    const figures = screen.getByRole("region", { name: "Indicateurs" });
    expect(within(figures).getByText("Retours en retard").nextElementSibling).toHaveTextContent(String(overdue));
    expect(within(figures).getByText("En cours").nextElementSibling).toHaveTextContent(String(active.length));
    if (overdue > 0) expect(screen.getAllByText("En retard").length).toBeGreaterThan(0);
  });

  it("change d'onglet : les affectations retournées n'ont pas d'actions", async () => {
    renderPage();
    await ready();
    await userEvent.click(screen.getByRole("tab", { name: "Retournées" }));
    await waitFor(() => expect(screen.getByRole("tab", { name: "Retournées" })).toHaveAttribute("aria-selected", "true"));
    await screen.findByRole("table", {}, SLOW);
    expect(screen.queryByRole("button", { name: /^Actions pour/ })).not.toBeInTheDocument();
  });

  it("la recherche filtre la liste et propose d'effacer quand rien ne correspond", async () => {
    renderPage();
    await ready();
    await userEvent.type(screen.getByRole("searchbox", { name: "Rechercher" }), "zzzzzz-inexistant", { delay: null });
    expect(await screen.findByText("Aucun résultat", {}, SLOW)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Effacer la recherche" }));
    await screen.findByRole("table", {}, SLOW);
  });

  it("aperçu ?etat=erreur : message d'erreur avec nouvel essai", async () => {
    renderPage("/affectations?etat=erreur");
    expect(await screen.findByText("La liste des affectations n'a pas pu être chargée", {}, SLOW)).toBeInTheDocument();
  });
});

describe("modale « Nouvelle affectation »", () => {
  it("piège le focus, se ferme à Échap et rend le focus au bouton d'ouverture", async () => {
    renderPage();
    await ready();
    const opener = screen.getByRole("button", { name: "Nouvelle affectation" });
    await userEvent.click(opener);
    const dialog = await screen.findByRole("dialog", { name: "Nouvelle affectation" });
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    // Tab répété : le focus ne sort jamais de la modale.
    for (let i = 0; i < 20; i++) {
      await userEvent.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("n'envoie rien si des champs manquent : erreurs annoncées, focus sur le premier champ invalide", async () => {
    renderPage();
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Nouvelle affectation" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Affecter" }));
    expect(await within(dialog).findByText("Choisissez au moins un équipement.")).toBeInTheDocument();
    expect(within(dialog).getByText("Choisissez le bénéficiaire.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Équipement/)).toHaveFocus();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("changer le type de bénéficiaire vide le bénéficiaire choisi, sans erreur prématurée", async () => {
    renderPage();
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Nouvelle affectation" }));
    const dialog = await screen.findByRole("dialog");
    const beneficiary = () => within(dialog).getByLabelText(/^Utilisateur|^Département|^Poste/) as HTMLSelectElement;
    await userEvent.selectOptions(beneficiary(), beneficiary().options[1].value);
    expect(beneficiary().value).not.toBe("");
    await userEvent.selectOptions(within(dialog).getByLabelText(/Type de bénéficiaire/), "DEPARTMENT");
    expect(beneficiary()).toHaveValue("");
    expect(within(dialog).queryByText("Choisissez le bénéficiaire.")).not.toBeInTheDocument();
  });

  it("enregistre une affectation valide : modale fermée et confirmation", async () => {
    renderPage();
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Nouvelle affectation" }));
    const dialog = await screen.findByRole("dialog");
    const equipment = within(dialog).getByLabelText(/^Équipement/) as HTMLSelectElement;
    await userEvent.selectOptions(equipment, equipment.options[1].value);
    const beneficiary = within(dialog).getByLabelText(/^Utilisateur/) as HTMLSelectElement;
    await userEvent.selectOptions(beneficiary, beneficiary.options[1].value);
    await userEvent.click(within(dialog).getByRole("button", { name: "Affecter" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), SLOW);
    expect(await screen.findByText("Équipement affecté (simulation)")).toBeInTheDocument();
  });

  it("aperçu ?etat=erreur : message dans la modale, saisies conservées, modale ouverte", async () => {
    renderPage("/affectations?etat=erreur");
    await screen.findByRole("heading", { level: 1, name: "Affectations" }, SLOW);
    await userEvent.click(screen.getByRole("button", { name: "Nouvelle affectation" }));
    const dialog = await screen.findByRole("dialog");
    const equipment = within(dialog).getByLabelText(/^Équipement/) as HTMLSelectElement;
    await userEvent.selectOptions(equipment, equipment.options[1].value);
    const beneficiary = within(dialog).getByLabelText(/^Utilisateur/) as HTMLSelectElement;
    await userEvent.selectOptions(beneficiary, beneficiary.options[1].value);
    await userEvent.click(within(dialog).getByRole("button", { name: "Affecter" }));
    expect(await within(dialog).findByText("Enregistrement impossible", {}, SLOW)).toBeInTheDocument();
    expect(equipment).toHaveValue(equipment.options[1].value);
  });
});

describe("arrivée depuis la liste des équipements ou la fiche", () => {
  it("la sélection ouvre l'affectation groupée avec les équipements listés", async () => {
    const [a, b] = mockDb.equipments.filter((e) => e.status === "AVAILABLE");
    renderPage({ pathname: "/affectations", state: { equipmentIds: [a.id, b.id] } });
    const dialog = await screen.findByRole("dialog", { name: "Nouvelle affectation" }, SLOW);
    expect(within(dialog).getByText(a.serialNumber)).toBeInTheDocument();
    expect(within(dialog).getByText(b.serialNumber)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Affecter 2 équipements" })).toBeInTheDocument();
  });

  it("un équipement devenu indisponible fait refuser tout le lot, sans rien modifier", async () => {
    const [a] = mockDb.equipments.filter((e) => e.status === "AVAILABLE");
    const taken = mockDb.equipments.find((e) => e.status === "ASSIGNED")!;
    renderPage({ pathname: "/affectations", state: { equipmentIds: [a.id, taken.id] } });
    const dialog = await screen.findByRole("dialog", {}, SLOW);
    const beneficiary = within(dialog).getByLabelText(/^Utilisateur/) as HTMLSelectElement;
    await userEvent.selectOptions(beneficiary, beneficiary.options[1].value);
    await userEvent.click(within(dialog).getByRole("button", { name: "Affecter 2 équipements" }));
    expect(await within(dialog).findByText("Affectation refusée : aucun équipement n'a été modifié", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("« Retourner » depuis la fiche ouvre le retour de l'affectation en cours", async () => {
    renderPage({ pathname: "/affectations", state: { equipmentId: firstUserHolder.equipmentId, action: "return" } });
    expect(await screen.findByRole("dialog", { name: "Retourner l'équipement" }, SLOW)).toBeInTheDocument();
  });
});

describe("retour et transfert", () => {
  it("le retour exige l'état au retour puis se confirme", async () => {
    renderPage();
    await ready();
    await openMenu(active[0]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Retourner" }));
    const dialog = await screen.findByRole("dialog", { name: "Retourner l'équipement" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Enregistrer le retour" }));
    expect(await within(dialog).findByText("Indiquez l'état de l'équipement au retour.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^État au retour/)).toHaveFocus();
    await userEvent.selectOptions(within(dialog).getByLabelText(/^État au retour/), "DAMAGED");
    await userEvent.click(within(dialog).getByRole("button", { name: "Enregistrer le retour" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), SLOW);
    expect(await screen.findByText("Retour enregistré (simulation)")).toBeInTheDocument();
  });

  it("le transfert refuse le détenteur actuel et accepte un autre utilisateur", async () => {
    renderPage({ pathname: "/affectations", state: { equipmentId: firstUserHolder.equipmentId, action: "transfer" } });
    const dialog = await screen.findByRole("dialog", { name: "Transférer l'équipement" }, SLOW);
    const select = within(dialog).getByLabelText(/^Nouvel utilisateur/) as HTMLSelectElement;
    await userEvent.selectOptions(select, firstUserHolder.assigneeId);
    await userEvent.click(within(dialog).getByRole("button", { name: "Transférer" }));
    expect(await within(dialog).findByText("L'équipement est déjà affecté à cet utilisateur.")).toBeInTheDocument();
    const other = Array.from(select.options).find((o) => o.value && o.value !== firstUserHolder.assigneeId)!;
    await userEvent.selectOptions(select, other.value);
    await userEvent.click(within(dialog).getByRole("button", { name: "Transférer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), SLOW);
    expect(await screen.findByText(/^Transféré à /)).toBeInTheDocument();
  });

  it("Annuler ferme la modale sans rien enregistrer", async () => {
    renderPage();
    await ready();
    await openMenu(active[0]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Transférer" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText(/simulation\)$/)).not.toBeInTheDocument();
  });
});
