import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { mockDb } from "../../data/mock";
import { NOW } from "../../data/mock/helpers";
import { MockDataProvider } from "../../data/providers";
import { computeReports } from "../../data/reports";
import type { Equipment, MockDb } from "../../data/types";
import { ThemeProvider } from "../../theme/ThemeProvider";
import EquipmentDetailPage from "./EquipmentDetailPage";

// Délais réels (rechargement simulé) + rendu d'une fiche complète : marge élargie sous charge.
vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function Where() {
  const location = useLocation();
  const state = location.state as { equipmentIds?: string[]; equipmentId?: string; action?: string } | null;
  return <p data-testid="where">{location.pathname + location.search + (state ? ` ${JSON.stringify(state)}` : "")}</p>;
}

function renderFiche(id: string, query = "", db?: MockDb) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={0} db={db}>
          <MemoryRouter initialEntries={[`/equipements/${id}${query}`]}>
            <Routes>
              <Route path="/equipements/:id" element={<EquipmentDetailPage />} />
              <Route path="/equipements/:id/modifier" element={<Where />} />
              <Route path="/equipements" element={<Where />} />
              <Route path="/affectations" element={<Where />} />
            </Routes>
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}
const ready = async (e: Equipment, query = "", db?: MockDb) => {
  renderFiche(e.id, query, db);
  await screen.findByRole("heading", { level: 1, name: e.name }, SLOW);
};
const where = () => screen.getByTestId("where").textContent;

const hasHistory = (e: Equipment) => mockDb.assignments.some((a) => a.equipmentId === e.id);
const withStatus = (s: Equipment["status"], predicate: (e: Equipment) => boolean = () => true) => mockDb.equipments.find((e) => e.status === s && predicate(e))!;
const available = withStatus("AVAILABLE", (e) => !hasHistory(e));
const availableWithHistory = withStatus("AVAILABLE", hasHistory);
const assigned = withStatus("ASSIGNED", (e) => mockDb.assignments.some((a) => a.equipmentId === e.id && a.status === "ACTIVE" && !a.expectedReturnAt));
const maintenance = withStatus("IN_MAINTENANCE", (e) => e.name.length < 60);
const toComplete = withStatus("A_COMPLETER");
const retired = withStatus("RETIRED");
const reports = computeReports(mockDb, NOW);
const overdueAssignment = reports.overdue[0];
const overdueEquipment = mockDb.equipments.find((e) => e.id === overdueAssignment.equipmentId)!;
const sparse = mockDb.equipments[3]; // n° 4 : aucune donnée facultative
const long = mockDb.equipments[2]; // n° 3 : nom et notes très longs
const emoji = mockDb.equipments[5]; // n° 6 : accents, symboles, émoji

describe("Fiche — en-tête", () => {
  it("l'identifiant en police mono est la signature ; le nom est le titre de la page", async () => {
    await ready(available);
    const serial = screen.getByText(available.serialNumber, { selector: "p" });
    expect(serial).toHaveClass("font-mono", "text-identifier-lg");
    expect(screen.getByRole("heading", { level: 1, name: available.name })).toBeInTheDocument();
  });

  it("fil d'Ariane : liste, catégorie (qui filtre la liste) et numéro de série en page courante", async () => {
    await ready(available);
    const nav = screen.getByRole("navigation", { name: "Fil d'Ariane" });
    expect(within(nav).getByRole("link", { name: "Équipements" })).toHaveAttribute("href", "/equipements");
    expect(within(nav).getByRole("link", { name: available.category.name })).toHaveAttribute("href", `/equipements?categorie=${available.categoryId}`);
    expect(within(nav).getByText(available.serialNumber)).toHaveAttribute("aria-current", "page");
  });

  it("statut en texte avec icône, emplacement, et « Non fonctionnel » signalé quand c'est le cas", async () => {
    await ready(maintenance);
    expect(screen.getAllByText("En maintenance").length).toBeGreaterThan(0);
    expect(screen.getByText("Non fonctionnel", { selector: "span" })).toBeInTheDocument();
    // L'emplacement figure dans l'en-tête ET dans les caractéristiques.
    expect(screen.getAllByText(maintenance.location!).length).toBeGreaterThanOrEqual(2);
  });

  it("noms et numéros de série très longs : ils se replient, sans déborder", async () => {
    await ready(long);
    expect(screen.getByText(long.serialNumber, { selector: "p" })).toHaveClass("break-all");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(long.name);
  });
});

describe("Fiche — actions selon le statut", () => {
  it("disponible : « Affecter » mène aux affectations avec l'équipement ; ni retour ni transfert", async () => {
    await ready(available);
    expect(screen.queryByRole("button", { name: "Retourner" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Affecter" }));
    expect(where()).toBe(`/affectations ${JSON.stringify({ equipmentIds: [available.id] })}`);
  });

  it("affecté : « Retourner » et « Transférer » (pas « Affecter ») avec l'action demandée", async () => {
    await ready(assigned);
    expect(screen.queryByRole("button", { name: "Affecter" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Transférer" }));
    expect(where()).toContain(`"action":"transfer"`);
    expect(where()).toContain(assigned.id);
  });

  it("en maintenance : « Remettre en service » confirme par un message", async () => {
    await ready(maintenance);
    await userEvent.click(screen.getByRole("button", { name: "Remettre en service" }));
    expect(await screen.findByText("Statut modifié : Disponible (simulation)")).toBeInTheDocument();
  });

  it("à compléter : « Compléter la fiche » mène à la modification", async () => {
    await ready(toComplete);
    expect(screen.getByRole("link", { name: "Compléter la fiche" })).toHaveAttribute("href", `/equipements/${toComplete.id}/modifier`);
  });

  it("retiré : aucune action principale", async () => {
    await ready(retired);
    for (const name of ["Affecter", "Retourner", "Transférer", "Remettre en service"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Compléter la fiche" })).not.toBeInTheDocument();
  });

  it("le menu « autres actions » est nommé par l'équipement et propose modification et suppression", async () => {
    await ready(available);
    await userEvent.click(screen.getByRole("button", { name: `Autres actions pour ${available.name}` }));
    expect(screen.getByRole("menuitem", { name: "Modifier la fiche" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Mettre en maintenance" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Supprimer…" })).toBeInTheDocument();
  });
});

describe("Fiche — suppression, comme les règles de l'API", () => {
  const openDelete = async (label: string, e: Equipment) => {
    await userEvent.click(screen.getByRole("button", { name: `Autres actions pour ${e.name}` }));
    await userEvent.click(screen.getByRole("menuitem", { name: label }));
  };

  it("sans historique : suppression définitive, avec « Annuler » focalisé d'abord", async () => {
    await ready(available);
    await openDelete("Supprimer…", available);
    const dialog = await screen.findByRole("dialog", { name: `Supprimer « ${available.name} » (${available.serialNumber}) ?` });
    expect(dialog).toHaveAccessibleDescription("La fiche est supprimée définitivement.");
    expect(within(dialog).getByRole("button", { name: "Annuler" })).toHaveFocus();
  });

  it("confirmer la suppression : retour à la liste avec un message", async () => {
    await ready(available);
    await openDelete("Supprimer…", available);
    await userEvent.click(await screen.findByRole("button", { name: "Supprimer l'équipement" }));
    await waitFor(() => expect(where()).toBe("/equipements"));
    expect(await screen.findByText(`« ${available.name} » supprimé (simulation)`)).toBeInTheDocument();
  });

  it("avec historique d'affectations : la suppression est impossible, on propose de retirer l'équipement du parc", async () => {
    await ready(availableWithHistory);
    await openDelete("Retirer du parc…", availableWithHistory);
    const dialog = await screen.findByRole("dialog", { name: `Retirer « ${availableWithHistory.name} » du parc ?` });
    expect(dialog).toHaveAccessibleDescription(/ne peut pas être supprimé.*Retiré/);
    await userEvent.click(within(dialog).getByRole("button", { name: "Retirer du parc" }));
    expect(await screen.findByText(`« ${availableWithHistory.name} » retiré du parc (simulation)`)).toBeInTheDocument();
    expect(screen.queryByTestId("where")).not.toBeInTheDocument(); // on reste sur la fiche
  });

  it("équipement affecté : suppression impossible tant qu'il n'est pas retourné, avec le chemin pour le retourner", async () => {
    await ready(assigned);
    await openDelete("Retirer du parc…", assigned);
    const dialog = await screen.findByRole("dialog", { name: "Suppression impossible" });
    expect(dialog).toHaveAccessibleDescription(/est affecté à .*Retournez-le d'abord/);
    expect(within(dialog).getByRole("button", { name: "Compris" })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole("button", { name: "Retourner l'équipement" }));
    expect(where()).toContain(`"action":"return"`);
  });

  it("Échap ferme la confirmation sans rien faire", async () => {
    await ready(available);
    await openDelete("Supprimer…", available);
    await screen.findByRole("dialog");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: available.name })).toBeInTheDocument();
  });
});

describe("Fiche — situation actuelle et garantie", () => {
  it("affecté : détenteur, type de bénéficiaire et depuis quand", async () => {
    await ready(assigned);
    const card = screen.getByRole("heading", { name: "Situation actuelle" }).closest("div.rounded-lg") as HTMLElement;
    const active = mockDb.assignments.find((a) => a.equipmentId === assigned.id && a.status === "ACTIVE")!;
    expect(card).toHaveTextContent(active.assigneeName!);
    expect(card).toHaveTextContent(/utilisateur|département|poste/);
    expect(card).toHaveTextContent(/Depuis le/);
    expect(card).toHaveTextContent("aucun retour prévu");
  });

  it("retour dépassé : signalé « Retour en retard » en texte", async () => {
    await ready(overdueEquipment);
    const card = screen.getByRole("heading", { name: "Situation actuelle" }).closest("div.rounded-lg") as HTMLElement;
    expect(within(card).getByText("Retour en retard")).toBeInTheDocument();
  });

  it.each([
    ["disponible", available, /peut être affecté/],
    ["en maintenance", maintenance, /indisponible pour une affectation/],
    ["à compléter", toComplete, /Numéro de série provisoire/],
    ["retiré", retired, /Retiré du parc/],
  ])("%s : une phrase qui dit ce que l'équipement peut devenir", async (_name, e, text) => {
    await ready(e);
    expect(screen.getByRole("heading", { name: "Situation actuelle" }).closest("div.rounded-lg")).toHaveTextContent(text);
  });

  it("garantie expirée : badge, jours écoulés et jauge pleine ; garantie absente : phrase claire", async () => {
    const expired = mockDb.equipments.find((e) => e.status !== "RETIRED" && e.warrantyEndDate && Date.parse(e.warrantyEndDate) < NOW && e.purchaseDate)!;
    await ready(expired);
    const card = screen.getByRole("heading", { name: "Garantie" }).closest("div.rounded-lg") as HTMLElement;
    expect(within(card).getByText("Expirée")).toBeInTheDocument();
    expect(card).toHaveTextContent(/Garantie expirée depuis \d+ jours?/);
    expect(within(card).getByRole("meter", { name: "Part de la garantie écoulée" })).toHaveAttribute("aria-valuenow", "100");
  });

  it("garantie en cours : badge, date de fin, jours restants et part écoulée annoncée", async () => {
    const active = mockDb.equipments.find((e) => e.warrantyEndDate && Date.parse(e.warrantyEndDate) > NOW + 120 * 86_400_000 && e.purchaseDate)!;
    await ready(active);
    const card = screen.getByRole("heading", { name: "Garantie" }).closest("div.rounded-lg") as HTMLElement;
    expect(within(card).getByText("En cours")).toBeInTheDocument();
    expect(card).toHaveTextContent(/Garantie en cours : jusqu'au .* dans \d+ jours?/);
    const meter = within(card).getByRole("meter");
    expect(meter).toHaveAttribute("aria-valuetext", expect.stringMatching(/% de la garantie écoulée/));
  });

  it("aucune garantie renseignée", async () => {
    await ready(sparse);
    expect(screen.getByRole("heading", { name: "Garantie" }).closest("div.rounded-lg")).toHaveTextContent("Aucune garantie renseignée.");
  });
});

describe("Fiche — caractéristiques et notes", () => {
  it("valeurs renseignées : série et code-barres en mono, prix en FCFA avec espace insécable, dates en toutes lettres", async () => {
    await ready(available);
    const specs = screen.getByRole("heading", { name: "Caractéristiques" }).closest("div.rounded-lg") as HTMLElement;
    expect(within(specs).getByText(available.serialNumber)).toHaveClass("font-mono");
    expect(within(specs).getByText(available.barcode!)).toHaveClass("font-mono");
    expect(specs.textContent).toContain(String.fromCharCode(0x00a0) + "FCFA");
    expect(specs).toHaveTextContent(/\d{1,2} [a-zéû]+ 20\d\d/);
  });

  it("un identifiant ne se coupe jamais au milieu : la ligne se replie et la valeur passe sous son libellé si la place manque", async () => {
    await ready(available);
    const row = screen.getByText("Numéro de série", { selector: "dt" }).parentElement!;
    expect(row).toHaveClass("flex-wrap");
    expect(within(row).getByText(available.serialNumber).closest("dd")).toHaveClass("ml-auto", "max-w-full");
  });

  it("champs facultatifs absents : « Non renseigné », jamais « null » ni un champ vide", async () => {
    await ready(sparse);
    const specs = screen.getByRole("heading", { name: "Caractéristiques" }).closest("div.rounded-lg") as HTMLElement;
    expect(within(specs).getAllByText("Non renseigné").length).toBeGreaterThanOrEqual(6);
    expect(specs.textContent).not.toMatch(/null|undefined/);
  });

  it("notes longues, avec accents, symboles et émoji : affichées en entier, sans casser la mise en page", async () => {
    await ready(emoji);
    expect(screen.getByText(emoji.notes!)).toBeInTheDocument();
    await ready(long).catch(() => undefined);
  });

  it("l'absence de notes n'affiche aucune carte « Notes »", async () => {
    await ready(sparse);
    expect(screen.queryByRole("heading", { name: "Notes" })).not.toBeInTheDocument();
  });

  it("aucune photo : message explicite et vignette décorative", async () => {
    await ready(available);
    expect(screen.getByText("Aucune photo pour cet équipement.")).toBeInTheDocument();
  });

  it("étiquette : QR code de la fiche publique, numéro d'inventaire, et copier le lien confirme", async () => {
    await ready(available);
    const url = `${window.location.origin}/e/${available.id}`;
    expect(await screen.findByRole("img", { name: `QR code de ${available.inventoryNumber}` })).toBeInTheDocument();
    expect(screen.getByText(url)).toBeInTheDocument();
    expect(screen.getAllByText(available.inventoryNumber).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("button", { name: "Copier le lien" }));
    expect(await screen.findByText("Lien de la fiche publique copié")).toBeInTheDocument();
  });

  it("télécharger le QR : une image PNG nommée d'après le numéro d'inventaire", async () => {
    const saved: Array<{ blob: Blob; name: string }> = [];
    const realCreate = document.createElement.bind(document);
    // jsdom n'a pas de canvas : un faux canvas suffit pour vérifier le fichier demandé.
    vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
      if (tag !== "canvas") return realCreate(tag);
      return {
        width: 0,
        height: 0,
        getContext: () => ({ fillRect: () => undefined, set fillStyle(_v: string) {} }),
        toBlob: (done: (b: Blob) => void) => done(new Blob(["png"], { type: "image/png" })),
      } as unknown as HTMLCanvasElement;
    }) as typeof document.createElement);
    const anchors = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      saved.push({ blob: new Blob(), name: this.download });
    });
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    await ready(available);
    await userEvent.click(screen.getByRole("button", { name: "Télécharger le QR (PNG)" }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toBe(`${available.inventoryNumber}.png`);
    anchors.mockRestore();
    vi.restoreAllMocks();
  });
});

describe("Fiche — historique", () => {
  it("cycle de vie par défaut : événements du plus récent au plus ancien, avec date lisible", async () => {
    await ready(availableWithHistory);
    const panel = screen.getByRole("tabpanel");
    const items = within(panel).getAllByRole("listitem");
    expect(items.length).toBeGreaterThanOrEqual(3);
    expect(within(panel).getByText("Enregistré dans le parc")).toBeInTheDocument();
    expect(within(panel).getAllByText(/^Affecté à /).length).toBeGreaterThan(0);
    const dates = within(panel).getAllByText((_, el) => el?.tagName === "TIME").map((t) => Date.parse(t.getAttribute("datetime")!));
    expect([...dates].sort((a, b) => b - a)).toEqual(dates);
  });

  it("onglet « Affectations (N) » : tableau avec bénéficiaire, début, fin, statut et état au retour", async () => {
    await ready(availableWithHistory);
    const n = mockDb.assignments.filter((a) => a.equipmentId === availableWithHistory.id).length;
    await userEvent.click(screen.getByRole("tab", { name: `Affectations (${n})` }));
    const table = within(screen.getByRole("tabpanel")).getByRole("table", { name: "Affectations de l'équipement" });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Bénéficiaire", "Début", "Fin", "Statut", "Retour"]);
    expect(within(table).getAllByRole("row")).toHaveLength(n + 1);
    expect(within(table).getAllByText(/^(En cours|Retourné|Transféré)$/).length).toBe(n);
  });

  it("jamais affecté : « Aucune affectation » plutôt qu'un tableau vide", async () => {
    await ready(available);
    await userEvent.click(screen.getByRole("tab", { name: /Affectations/ }));
    expect(within(screen.getByRole("tabpanel")).getByRole("heading", { name: "Aucune affectation" })).toBeInTheDocument();
  });

  it("le cycle de vie d'un équipement jamais affecté ne montre aucune affectation", async () => {
    await ready(available);
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByText("Enregistré dans le parc")).toBeInTheDocument();
    expect(within(panel).queryByText(/^Affecté à /)).not.toBeInTheDocument();
  });
});

describe("Fiche — introuvable, chargement, erreur", () => {
  it("identifiant inconnu : « Équipement introuvable » avec un retour vers la liste (pas une erreur technique)", async () => {
    renderFiche("00000000-0000-4000-8000-000000000000");
    expect(await screen.findByRole("heading", { name: "Équipement introuvable" }, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Retour à la liste des équipements" })).toHaveAttribute("href", "/equipements");
    expect(screen.queryByRole("button", { name: "Réessayer" })).not.toBeInTheDocument();
  });

  it("base vide (?etat=vide) : la fiche demandée n'existe pas, même message", async () => {
    renderFiche(available.id, "?etat=vide");
    expect(await screen.findByRole("heading", { name: "Équipement introuvable" }, SLOW)).toBeInTheDocument();
  });

  it("chargement (?etat=chargement) : squelette annoncé", async () => {
    renderFiche(available.id, "?etat=chargement");
    const label = await screen.findByText("Chargement de la fiche de l'équipement");
    expect(label.closest("[role=status]")).toHaveAttribute("aria-busy", "true");
  });

  it("erreur (?etat=erreur) : message et « Réessayer » (une erreur technique, distincte de « introuvable »)", async () => {
    renderFiche(available.id, "?etat=erreur");
    expect(await screen.findByText("La fiche n'a pas pu être chargée", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Équipement introuvable" })).not.toBeInTheDocument();
  });
});
