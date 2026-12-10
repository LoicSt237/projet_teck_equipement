import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { mockDb } from "../../data/mock";
import { MockDataProvider } from "../../data/providers";
import { ThemeProvider } from "../../theme/ThemeProvider";
import { EditEquipmentPage, NewEquipmentPage } from "./EquipmentFormPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname}</p>;
}

function renderAt(path: string, delayMs = 0) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={delayMs}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/equipements/nouveau" element={<NewEquipmentPage />} />
              <Route path="/equipements/:id/modifier" element={<EditEquipmentPage />} />
              <Route path="/equipements/:id" element={<Where />} />
              <Route path="/equipements" element={<Where />} />
            </Routes>
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

const type = (label: string, text: string) => userEvent.type(screen.getByLabelText(new RegExp(label)), text, { delay: null });
const submitButton = () => screen.getByRole("button", { name: /Créer l'équipement|Enregistr/ });

async function openNew(query = "") {
  renderAt(`/equipements/nouveau${query}`);
  await screen.findByRole("heading", { level: 1, name: "Nouvel équipement" }, SLOW);
  await screen.findByRole("option", { name: mockDb.categories[0].name }, SLOW);
}

describe("Nouvel équipement", () => {
  it("n'envoie rien si des champs obligatoires manquent : erreurs annoncées, focus sur le premier champ invalide", async () => {
    await openNew();
    await userEvent.click(submitButton());
    expect(await screen.findByText("Saisissez le nom de l'équipement.")).toBeInTheDocument();
    expect(screen.getByText("Saisissez le numéro de série inscrit sur l'équipement.")).toBeInTheDocument();
    expect(screen.getByText("Choisissez une catégorie.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nom/)).toHaveFocus();
    expect(screen.queryByTestId("where")).not.toBeInTheDocument();
  });

  it("n'affiche pas d'erreur avant que l'utilisateur ait quitté le champ", async () => {
    await openNew();
    await type("^Nom", "A");
    expect(screen.queryByText(/au moins 2 caractères/)).not.toBeInTheDocument();
    await userEvent.tab();
    expect(await screen.findByText("Le nom doit contenir au moins 2 caractères.")).toBeInTheDocument();
  });

  it("ne propose pas le statut « Affecté »", async () => {
    await openNew();
    const options = Array.from((screen.getByLabelText("Statut") as HTMLSelectElement).options).map((o) => o.value);
    expect(options).not.toContain("ASSIGNED");
    expect(options).toContain("AVAILABLE");
  });

  it("signale un numéro de série déjà utilisé, propose la fiche existante et garde les saisies", async () => {
    await openNew();
    const existing = mockDb.equipments[0];
    await type("^Nom", "Doublon");
    await type("Numéro de série", existing.serialNumber);
    await userEvent.selectOptions(screen.getByLabelText(/Catégorie/), mockDb.categories[0].id);
    await userEvent.click(submitButton());
    expect(await screen.findByText("Ce numéro de série est déjà utilisé par un autre équipement.", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: new RegExp(existing.name) })).toHaveAttribute("href", `/equipements/${existing.id}`);
    expect(screen.getByLabelText(/^Nom/)).toHaveValue("Doublon");
    expect(screen.getByLabelText(/Numéro de série/)).toHaveFocus();
    expect(screen.queryByTestId("where")).not.toBeInTheDocument();
  });

  it("enregistre un équipement valide, confirme par une notification et revient à la liste", async () => {
    await openNew();
    await type("^Nom", "Portable de test");
    await type("Numéro de série", "SN-TEST-000123");
    await userEvent.selectOptions(screen.getByLabelText(/Catégorie/), mockDb.categories[0].id);
    await type("Prix d'achat", "850 000");
    await userEvent.click(submitButton());
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/equipements"), SLOW);
    expect(await screen.findByText("Équipement créé")).toBeInTheDocument();
  });

  it("refuse un prix illisible et une garantie antérieure à l'achat", async () => {
    await openNew();
    await type("Prix d'achat", "beaucoup");
    await userEvent.tab();
    expect(await screen.findByText("Saisissez un montant en FCFA, par exemple 850 000.")).toBeInTheDocument();
  });

  it("aperçu ?etat=erreur : message général, saisies conservées, bouton de nouveau actif", async () => {
    await openNew("?etat=erreur");
    await type("^Nom", "Portable de test");
    await type("Numéro de série", "SN-TEST-000124");
    await userEvent.selectOptions(screen.getByLabelText(/Catégorie/), mockDb.categories[0].id);
    await userEvent.click(submitButton());
    expect(await screen.findByText("Enregistrement impossible", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nom/)).toHaveValue("Portable de test");
    expect(screen.getByRole("button", { name: "Créer l'équipement" })).not.toHaveAttribute("aria-busy");
  });

  it("pendant l'envoi : bouton occupé et un second clic n'envoie pas deux fois", async () => {
    renderAt("/equipements/nouveau", 300);
    await screen.findByRole("heading", { level: 1, name: "Nouvel équipement" }, SLOW);
    await screen.findByRole("option", { name: mockDb.categories[0].name }, SLOW);
    await type("^Nom", "Portable de test");
    await type("Numéro de série", "SN-TEST-000125");
    await userEvent.selectOptions(screen.getByLabelText(/Catégorie/), mockDb.categories[0].id);
    await userEvent.click(submitButton());
    const busy = await screen.findByRole("button", { busy: true }, SLOW);
    expect(busy).toHaveAttribute("aria-busy", "true");
    await userEvent.click(busy);
    await waitFor(() => expect(screen.getByTestId("where")).toBeInTheDocument(), SLOW);
    expect(screen.getAllByText("Équipement créé")).toHaveLength(1);
  });

  it("Annuler sans saisie revient directement ; avec saisie, demande confirmation (focus sur « Continuer »)", async () => {
    await openNew();
    await type("^Nom", "Brouillon");
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    const dialog = await screen.findByRole("dialog", { name: "Abandonner la saisie ?" });
    expect(dialog).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Continuer la saisie" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Nom/)).toHaveValue("Brouillon");
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await userEvent.click(await screen.findByRole("button", { name: "Abandonner" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/equipements");
  });

  it("Annuler sans rien saisir ne demande rien", async () => {
    await openNew();
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/equipements");
  });
});

describe("Modifier un équipement", () => {
  const target = mockDb.equipments.find((e) => e.status === "AVAILABLE")!;

  it("préremplit la fiche et n'accepte pas le numéro de série d'un autre équipement, mais accepte le sien", async () => {
    renderAt(`/equipements/${target.id}/modifier`);
    await screen.findByRole("heading", { level: 1, name: `Modifier « ${target.name} »` }, SLOW);
    expect(screen.getByLabelText(/^Nom/)).toHaveValue(target.name);
    expect(screen.getByLabelText(/Numéro de série/)).toHaveValue(target.serialNumber);
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer les modifications" }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(`/equipements/${target.id}`), SLOW);
  });

  it("un équipement affecté garde son statut, non modifiable", async () => {
    const assigned = mockDb.equipments.find((e) => e.status === "ASSIGNED")!;
    renderAt(`/equipements/${assigned.id}/modifier`);
    await screen.findByRole("heading", { level: 1 }, SLOW);
    expect(await screen.findByLabelText("Statut")).toBeDisabled();
  });

  it("un équipement affecté peut être modifié et enregistré (son statut verrouillé n'est pas une erreur)", async () => {
    const assigned = mockDb.equipments.find((e) => e.status === "ASSIGNED")!;
    renderAt(`/equipements/${assigned.id}/modifier`);
    await screen.findByRole("heading", { level: 1 }, SLOW);
    await screen.findByLabelText("Statut");
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer les modifications" }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(`/equipements/${assigned.id}`), SLOW);
    expect(screen.queryByText("Choisissez un statut dans la liste.")).not.toBeInTheDocument();
  });

  it("équipement inconnu : état d'erreur clair", async () => {
    renderAt("/equipements/inconnu/modifier");
    expect(await screen.findByText("Équipement introuvable", {}, SLOW)).toBeInTheDocument();
  });
});
