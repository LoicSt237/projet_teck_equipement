import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { mockDb } from "../../data/mock";
import { MockDataProvider } from "../../data/providers";
import { ThemeProvider } from "../../theme/ThemeProvider";
import UsersPage from "./UsersPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function renderPage(path = "/utilisateurs", db = mockDb) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={0} db={db}>
          <MemoryRouter initialEntries={[path]}>
            <UsersPage />
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

const ready = () => screen.findByRole("table", {}, SLOW);
const name = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`;
const holds = (id: string) => mockDb.assignments.some((a) => a.status === "ACTIVE" && a.assigneeType === "USER" && a.assigneeId === id);
const activeAdmins = mockDb.users.filter((u) => u.role === "ADMIN" && u.isActive);

const openMenu = async (u: { firstName: string; lastName: string }, item: string) => {
  const [button] = await screen.findAllByRole("button", { name: `Actions pour ${name(u)}` }, SLOW);
  await userEvent.click(button);
  await userEvent.click(screen.getByRole("menuitem", { name: item }));
};

describe("Utilisateurs — liste", () => {
  it("affiche le rôle en toutes lettres et le statut, jamais la couleur seule", async () => {
    renderPage();
    await ready();
    expect(screen.getAllByText("Administrateur").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Actif").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Inactif").length).toBeGreaterThan(0);
  });

  it("le filtre de rôle ne garde que ce rôle", async () => {
    renderPage();
    await ready();
    await userEvent.selectOptions(screen.getByLabelText("Rôle"), "AUDITEUR");
    const auditors = mockDb.users.filter((u) => u.role === "AUDITEUR");
    await waitFor(() => expect(screen.getAllByText(name(auditors[0])).length).toBeGreaterThan(0), SLOW);
    expect(screen.queryByText(name(activeAdmins[0]))).not.toBeInTheDocument();
  });

  it("une recherche sans résultat propose d'effacer les filtres", async () => {
    renderPage();
    await ready();
    await userEvent.type(screen.getByRole("searchbox", { name: "Rechercher" }), "zzzz-inconnu", { delay: null });
    expect(await screen.findByText("Aucun résultat", {}, SLOW)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Effacer les filtres" }));
    await ready();
  });

  it("aperçu ?etat=erreur : message d'erreur", async () => {
    renderPage("/utilisateurs?etat=erreur");
    expect(await screen.findByText("Les utilisateurs n'ont pas pu être chargés", {}, SLOW)).toBeInTheDocument();
  });
});

describe("Nouvel utilisateur", () => {
  const open = async () => {
    renderPage();
    await ready();
    await userEvent.click(screen.getByRole("button", { name: "Nouvel utilisateur" }));
    return screen.findByRole("dialog", { name: "Nouvel utilisateur" });
  };
  const fill = async (dialog: HTMLElement, email: string) => {
    await userEvent.type(within(dialog).getByLabelText(/^Prénom/), "Awa", { delay: null });
    await userEvent.type(within(dialog).getByLabelText(/^Nom/), "Ndiaye", { delay: null });
    await userEvent.type(within(dialog).getByLabelText(/^Adresse e-mail/), email, { delay: null });
    await userEvent.type(within(dialog).getByLabelText(/^Mot de passe/), "motdepasse1", { delay: null });
  };

  it("exige les champs obligatoires, focus sur le premier", async () => {
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer l'utilisateur" }));
    expect(await within(dialog).findByText("Saisissez votre prénom.")).toBeInTheDocument();
    expect(within(dialog).getByText("Saisissez votre adresse e-mail.")).toBeInTheDocument();
    expect(within(dialog).getByText("Choisissez un mot de passe.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Prénom/)).toHaveFocus();
  });

  it("le rôle par défaut est Employé", async () => {
    const dialog = await open();
    expect(within(dialog).getByLabelText(/^Rôle/)).toHaveValue("EMPLOYE");
  });

  it("le poste est inactif sans département, puis limité aux postes de ce département ; changer de département le vide", async () => {
    const dialog = await open();
    expect(within(dialog).getByLabelText("Poste")).toBeDisabled();
    const dept = mockDb.departments.find((d) => mockDb.positions.some((p) => p.departmentId === d.id) && d.isActive)!;
    const other = mockDb.departments.find((d) => d.id !== dept.id && d.isActive && mockDb.positions.some((p) => p.departmentId === d.id))!;
    await userEvent.selectOptions(within(dialog).getByLabelText("Département"), dept.id);
    const position = within(dialog).getByLabelText("Poste") as HTMLSelectElement;
    expect(position).toBeEnabled();
    const own = mockDb.positions.filter((p) => p.departmentId === dept.id);
    expect(position.options).toHaveLength(own.length + 1);
    await userEvent.selectOptions(position, own[0].id);
    await userEvent.selectOptions(within(dialog).getByLabelText("Département"), other.id);
    expect(within(dialog).getByLabelText("Poste")).toHaveValue("");
  });

  it("refuse un e-mail déjà utilisé", async () => {
    const dialog = await open();
    await fill(dialog, mockDb.users[0].email.toUpperCase());
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer l'utilisateur" }));
    expect(await within(dialog).findByText("Cet e-mail est déjà utilisé.", {}, SLOW)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Adresse e-mail/)).toHaveFocus();
  });

  it("enregistre un utilisateur valide : modale fermée et confirmation", async () => {
    const dialog = await open();
    await fill(dialog, "awa.ndiaye@exemple.com");
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer l'utilisateur" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), SLOW);
    expect(await screen.findByText("Utilisateur créé (simulation)")).toBeInTheDocument();
  });

  it("aperçu ?etat=erreur : message dans la modale, saisies conservées", async () => {
    renderPage("/utilisateurs?etat=erreur");
    await screen.findByRole("heading", { level: 1, name: "Utilisateurs" });
    await userEvent.click(screen.getByRole("button", { name: "Nouvel utilisateur" }));
    const dialog = await screen.findByRole("dialog");
    await fill(dialog, "awa.ndiaye@exemple.com");
    await userEvent.click(within(dialog).getByRole("button", { name: "Créer l'utilisateur" }));
    expect(await within(dialog).findByText("Création impossible", {}, SLOW)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Prénom/)).toHaveValue("Awa");
  });
});

describe("Rôle et activation", () => {
  it("le changement de rôle se confirme", async () => {
    renderPage();
    await ready();
    const target = mockDb.users.find((u) => u.role === "EMPLOYE" && u.isActive)!;
    await openMenu(target, "Modifier le rôle");
    const dialog = await screen.findByRole("dialog", { name: "Modifier le rôle" });
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Rôle/), "RESPONSABLE");
    await userEvent.click(within(dialog).getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), SLOW);
    expect(await screen.findByText(/Responsable \(simulation\)/)).toBeInTheDocument();
  });

  it("le dernier administrateur actif ne peut pas être rétrogradé", async () => {
    renderPage();
    await ready();
    expect(activeAdmins).toHaveLength(1);
    await openMenu(activeAdmins[0], "Modifier le rôle");
    const dialog = await screen.findByRole("dialog", { name: "Modifier le rôle" });
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Rôle/), "EMPLOYE");
    await userEvent.click(within(dialog).getByRole("button", { name: "Enregistrer" }));
    expect(await within(dialog).findByText("Modification refusée", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("la désactivation est refusée si l'utilisateur détient des équipements", async () => {
    renderPage();
    await ready();
    const holder = mockDb.users.find((u) => u.isActive && u.role !== "ADMIN" && holds(u.id))!;
    await openMenu(holder, "Désactiver…");
    const dialog = await screen.findByRole("dialog", { name: "Désactivation impossible" });
    expect(dialog).toHaveTextContent("actuellement affecté");
    await userEvent.click(within(dialog).getByRole("button", { name: "Compris" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("désactiver un utilisateur libre demande confirmation (focus sur Annuler)", async () => {
    // Dans les données fictives, tout utilisateur actif détient du matériel : on en libère un pour ce cas.
    const target = mockDb.users.find((u) => u.isActive && u.role !== "ADMIN")!;
    renderPage("/utilisateurs", { ...mockDb, assignments: mockDb.assignments.filter((a) => a.assigneeId !== target.id) });
    await ready();
    const free = target;
    await openMenu(free, "Désactiver…");
    const dialog = await screen.findByRole("dialog", { name: `Désactiver ${name(free)} ?` });
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Annuler" })).toHaveFocus());
    await userEvent.click(within(dialog).getByRole("button", { name: "Désactiver" }));
    expect(await screen.findByText(`${name(free)} désactivé (simulation)`)).toBeInTheDocument();
  });

  it("un compte inactif se réactive", async () => {
    renderPage();
    await ready();
    const inactive = mockDb.users.find((u) => !u.isActive)!;
    await openMenu(inactive, "Réactiver…");
    const dialog = await screen.findByRole("dialog", { name: `Réactiver ${name(inactive)} ?` });
    await userEvent.click(within(dialog).getByRole("button", { name: "Réactiver" }));
    expect(await screen.findByText(`${name(inactive)} réactivé (simulation)`)).toBeInTheDocument();
  });
});
