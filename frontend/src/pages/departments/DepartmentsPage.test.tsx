import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { mockDb } from "../../data/mock";
import { MockDataProvider } from "../../data/providers";
import { ThemeProvider } from "../../theme/ThemeProvider";
import DepartmentsPage from "./DepartmentsPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function renderPage(path = "/departements") {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={0}>
          <MemoryRouter initialEntries={[path]}>
            <DepartmentsPage />
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

const ready = () => screen.findByRole("list", { name: "Départements" }, SLOW);
const existing = mockDb.departments[0];

describe("Départements", () => {
  it("affiche chaque département avec ses utilisateurs et ses postes", async () => {
    renderPage();
    const list = await ready();
    expect(within(list).getAllByRole("heading", { level: 2 })).toHaveLength(mockDb.departments.length);
    const card = within(list).getByRole("heading", { name: existing.name }).closest("div.rounded-lg") as HTMLElement;
    expect(within(card).getByText("Utilisateurs").nextElementSibling).toHaveTextContent(String(existing._count.users));
  });

  it("la recherche réduit la liste et propose d'effacer quand rien ne correspond", async () => {
    renderPage();
    await ready();
    await userEvent.type(screen.getByRole("searchbox", { name: "Rechercher" }), "zzzz-inconnu", { delay: null });
    expect(await screen.findByText("Aucun résultat", {}, SLOW)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Effacer les filtres" }));
    await ready();
  });

  it("aperçu ?etat=erreur : message d'erreur avec nouvel essai", async () => {
    renderPage("/departements?etat=erreur");
    expect(await screen.findByText("Les départements n'ont pas pu être chargés", {}, SLOW)).toBeInTheDocument();
  });

  it("aperçu ?etat=vide : invitation à créer le premier département", async () => {
    renderPage("/departements?etat=vide");
    expect(await screen.findByText("Aucun département", {}, SLOW)).toBeInTheDocument();
  });
});

describe("Nouveau département", () => {
  const open = async () => {
    renderPage();
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Nouveau département" }));
    return screen.findByRole("dialog", { name: "Nouveau département" });
  };

  it("exige un nom, avec le focus sur le champ", async () => {
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer le département" }));
    expect(await within(dialog).findByText("Saisissez le nom du département.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Nom/)).toHaveFocus();
  });

  it("refuse un nom déjà pris, sans tenir compte de la casse", async () => {
    const dialog = await open();
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), ` ${existing.name.toUpperCase()} `, { delay: null });
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer le département" }));
    expect(await within(dialog).findByText("Un département porte déjà ce nom.", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("limite la description à 500 caractères avec le nombre en trop", async () => {
    const dialog = await open();
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), "Nouveau service", { delay: null });
    await userEvent.type(within(dialog).getByLabelText("Description"), "x".repeat(505), { delay: null });
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer le département" }));
    expect(await within(dialog).findByText(/5 en trop/)).toBeInTheDocument();
  });

  it("enregistre un département valide : modale fermée et confirmation", async () => {
    const dialog = await open();
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), "Maintenance générale", { delay: null });
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer le département" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), SLOW);
    expect(await screen.findByText("Département créé (simulation)")).toBeInTheDocument();
  });

  it("Échap ferme la modale et rend le focus au bouton d'ouverture", async () => {
    await open();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nouveau département" })).toHaveFocus();
  });

  it("aperçu ?etat=erreur : message dans la modale, saisie conservée", async () => {
    renderPage("/departements?etat=erreur");
    await screen.findByRole("heading", { level: 1, name: "Départements" });
    await userEvent.click(screen.getByRole("button", { name: "Nouveau département" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), "Nouveau service", { delay: null });
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer le département" }));
    expect(await within(dialog).findByText("Enregistrement impossible", {}, SLOW)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Nom/)).toHaveValue("Nouveau service");
  });
});

describe("Modifier et supprimer", () => {
  const actions = async (name: string) => {
    renderPage();
    const list = await ready();
    await userEvent.click(within(list).getByRole("button", { name: `Actions pour ${name}` }));
  };

  it("la modification préremplit le formulaire et accepte le nom actuel", async () => {
    await actions(existing.name);
    await userEvent.click(screen.getByRole("menuitem", { name: "Modifier" }));
    const dialog = await screen.findByRole("dialog", { name: "Modifier le département" });
    expect(within(dialog).getByLabelText(/^Nom/)).toHaveValue(existing.name);
    await userEvent.click(within(dialog).getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), SLOW);
    expect(await screen.findByText("Département modifié (simulation)")).toBeInTheDocument();
  });

  it("la suppression est refusée tant que des équipements sont affectés au département ou à ses postes", async () => {
    const positions = new Set(mockDb.positions.map((p) => [p.id, p.departmentId] as const).map(([id]) => id));
    const blocked = mockDb.departments.find((d) => {
      const own = new Set(mockDb.positions.filter((p) => p.departmentId === d.id).map((p) => p.id));
      return mockDb.assignments.some((a) => a.status === "ACTIVE" && ((a.assigneeType === "DEPARTMENT" && a.assigneeId === d.id) || (a.assigneeType === "POSITION" && own.has(a.assigneeId) && positions.has(a.assigneeId))));
    })!;
    await actions(blocked.name);
    await userEvent.click(screen.getByRole("menuitem", { name: "Supprimer…" }));
    const dialog = await screen.findByRole("dialog", { name: "Suppression impossible" });
    expect(dialog).toHaveTextContent("actuellement affecté");
    await userEvent.click(within(dialog).getByRole("button", { name: "Compris" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("la suppression d'un département libre demande confirmation et prévient des conséquences", async () => {
    const free = mockDb.departments.find((d) => {
      const own = new Set(mockDb.positions.filter((p) => p.departmentId === d.id).map((p) => p.id));
      return !mockDb.assignments.some((a) => a.status === "ACTIVE" && ((a.assigneeType === "DEPARTMENT" && a.assigneeId === d.id) || (a.assigneeType === "POSITION" && own.has(a.assigneeId))));
    })!;
    await actions(free.name);
    await userEvent.click(screen.getByRole("menuitem", { name: "Supprimer…" }));
    const dialog = await screen.findByRole("dialog", { name: `Supprimer « ${free.name} » ?` });
    expect(dialog).toHaveTextContent("Cette action est définitive.");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Annuler" })).toHaveFocus());
    await userEvent.click(within(dialog).getByRole("button", { name: "Supprimer" }));
    expect(await screen.findByText(`« ${free.name} » supprimé (simulation)`)).toBeInTheDocument();
  });
});
