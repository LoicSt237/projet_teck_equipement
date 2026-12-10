import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { NAV_ITEMS } from "../../app/nav";
import { visibleNavItems } from "../../session/access";
import { CameraProblemPanel } from "./CameraProblemPanel";
import { CampaignChecklist } from "./CampaignChecklist";
import { layoutMobileBar, isTabActive } from "./mobileBar";
import { MobileHomeSummary } from "./MobileHomeSummary";
import { MobileTabBar } from "./MobileTabBar";
import { InstallBanner, IosInstallSteps, OfflineScreen, UpdateBanner } from "./PwaNotices";
import { ScanHud } from "./ScanHud";
import { OUTCOMES, ScanResultSheet, type ScanOutcome, type ScanSummary } from "./ScanResultSheet";
import { cameraSteps, type CameraProblem } from "../scanner/cameraErrors";

const itemsFor = (role: "ADMIN" | "RESPONSABLE" | "AUDITEUR" | "EMPLOYE") => visibleNavItems(NAV_ITEMS, "api", role);
const paths = (list: Array<{ to: string } | null>) => list.map((i) => i?.to ?? null);

describe("disposition de la barre basse", () => {
  it("responsable : Accueil, Parc, Scanner au centre, Inventaires, puis le reste dans « Plus »", () => {
    const l = layoutMobileBar(itemsFor("RESPONSABLE"));
    expect(paths(l.left)).toEqual(["/", "/equipements"]);
    expect(l.center?.to).toBe("/scanner");
    expect(l.right?.to).toBe("/inventaires");
    expect(l.more.map((i) => i.to)).toContain("/affectations");
    expect(l.more.map((i) => i.to)).not.toContain("/inventaires");
  });

  it("employé (sans inventaires) : les affectations prennent la place, le scanner reste au centre de cinq emplacements", () => {
    const l = layoutMobileBar(itemsFor("EMPLOYE"));
    expect(l.left).toHaveLength(2);
    expect(l.center?.to).toBe("/scanner");
    expect(l.right?.to).toBe("/affectations");
    expect([...l.left, l.center, l.right].filter(Boolean)).toHaveLength(4);
    expect(l.more.map((i) => i.to)).not.toContain("/inventaires");
  });

  it("une destination invisible n'est jamais placée", () => {
    const l = layoutMobileBar(itemsFor("EMPLOYE").filter((i) => i.to !== "/affectations"));
    expect(l.right).toBeNull();
  });

  it("entrée active : l'accueil exactement, les autres avec leurs sous-pages", () => {
    expect(isTabActive("/", "/")).toBe(true);
    expect(isTabActive("/", "/equipements")).toBe(false);
    expect(isTabActive("/equipements", "/equipements/abc")).toBe(true);
    expect(isTabActive("/equipements", "/equipementsx")).toBe(false);
  });
});

describe("barre basse mobile", () => {
  const renderBar = (role: "RESPONSABLE" | "EMPLOYE" = "RESPONSABLE", pathname = "/") => {
    const onSelect = vi.fn();
    const onMore = vi.fn();
    render(<MobileTabBar items={itemsFor(role)} pathname={pathname} onSelect={onSelect} onMore={onMore} />);
    return { onSelect, onMore };
  };

  it("chaque destination a une icône ET un libellé en texte ; le scanner est le deuxième élément du milieu", () => {
    renderBar();
    const nav = screen.getByRole("navigation", { name: "Navigation principale" });
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(["Accueil", "Parc", "Scanner", "Inventaires"]);
    expect(within(nav).getByRole("button", { name: "Plus" })).toBeInTheDocument();
  });

  it("l'entrée courante est signalée (aria-current)", () => {
    renderBar("RESPONSABLE", "/equipements/abc");
    expect(screen.getByRole("link", { name: "Parc" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Accueil" })).not.toHaveAttribute("aria-current");
  });

  it("un geste suffit : toucher « Scanner » navigue vers /scanner ; « Plus » ouvre le tiroir", async () => {
    const { onSelect, onMore } = renderBar();
    await userEvent.click(screen.getByRole("link", { name: "Scanner" }));
    expect(onSelect).toHaveBeenCalledWith("/scanner");
    await userEvent.click(screen.getByRole("button", { name: "Plus" }));
    expect(onMore).toHaveBeenCalledTimes(1);
  });

  it("un clic modifié (nouvel onglet) garde le comportement natif du lien", () => {
    const { onSelect } = renderBar();
    fireEvent.click(screen.getByRole("link", { name: "Parc" }), { ctrlKey: true });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("employé : pas d'inventaires, mais cinq emplacements avec le scanner au centre", () => {
    renderBar("EMPLOYE");
    expect(screen.getAllByRole("link").map((a) => a.textContent)).toEqual(["Accueil", "Parc", "Scanner", "Affectations"]);
  });

  it("réserve les zones sûres (indicateur de geste, encoche en paysage)", () => {
    renderBar();
    const className = screen.getByRole("navigation").className;
    expect(className).toContain("pb-[env(safe-area-inset-bottom)]");
    expect(className).toContain("pl-[env(safe-area-inset-left)]");
    expect(className).toContain("pr-[env(safe-area-inset-right)]");
  });

  it("cibles tactiles : chaque entrée est haute d'au moins 4 rem (64 px), le scanner plus encore", () => {
    renderBar();
    for (const a of screen.getAllByRole("link")) expect(a.className).toContain("min-h-16");
    expect(screen.getByRole("button", { name: "Plus" }).className).toContain("min-h-16");
  });
});

const summary: ScanSummary = { name: "Portable Dell", inventoryNumber: "INV-0042", status: "ASSIGNED", condition: "FONCTIONNEL", holder: "Marie Ngo", location: "Yaoundé" };

describe("feuille de résultat de scan", () => {
  it.each(Object.keys(OUTCOMES) as ScanOutcome[])("%s : titre explicite ET icône ; annoncé comme alerte pour les échecs, comme statut sinon", (outcome) => {
    render(<ScanResultSheet outcome={outcome} onDismiss={() => undefined} />);
    const sheet = screen.getByRole(OUTCOMES[outcome].urgent ? "alert" : "status");
    expect(sheet).toHaveTextContent(OUTCOMES[outcome].title);
    expect(sheet.querySelector("svg")).not.toBeNull();
  });

  it("montre le résumé (numéro, nom, état, détenteur, lieu) et ouvre la fiche", async () => {
    const onOpen = vi.fn();
    render(<ScanResultSheet outcome="found" equipment={summary} openHref="/equipements/e1" onOpen={onOpen} onDismiss={() => undefined} />);
    expect(screen.getByText("INV-0042")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Portable Dell" })).toBeInTheDocument();
    expect(screen.getByText("Marie Ngo")).toBeInTheDocument();
    expect(screen.getByText("Yaoundé")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Ouvrir la fiche complète" });
    expect(link).toHaveAttribute("href", "/equipements/e1");
    await userEvent.click(link);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("équipement non affecté et sans lieu : texte explicite, jamais de champ vide", () => {
    render(<ScanResultSheet outcome="found" equipment={{ ...summary, holder: null, location: null }} onDismiss={() => undefined} />);
    expect(screen.getByText("Personne (non affecté)")).toBeInTheDocument();
    expect(screen.getByText("Non renseigné")).toBeInTheDocument();
  });

  it("se ferme par la croix", async () => {
    const onDismiss = vi.fn();
    render(<ScanResultSheet outcome="verified" equipment={summary} onDismiss={onDismiss} />);
    await userEvent.click(screen.getByRole("button", { name: "Fermer le résultat" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("se ferme en glissant la poignée vers le bas, pas pour un petit mouvement ni vers le haut", () => {
    const onDismiss = vi.fn();
    render(<ScanResultSheet outcome="found" equipment={summary} onDismiss={onDismiss} />);
    const handle = screen.getByRole("status").querySelector(".touch-none") as HTMLElement;
    fireEvent.pointerDown(handle, { clientY: 300, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientY: 320, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientY: 200, pointerId: 1 });
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.pointerMove(handle, { clientY: 370, pointerId: 1 });
    expect(onDismiss).toHaveBeenCalledTimes(1);
    // Déjà fermée par ce geste : aucun second appel.
    fireEvent.pointerMove(handle, { clientY: 400, pointerId: 1 });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("une issue sans équipement (hors campagne) ne propose pas la fiche", () => {
    render(<ScanResultSheet outcome="outside" message="Hors campagne." openHref="/equipements/e1" onDismiss={() => undefined} />);
    expect(screen.queryByRole("link", { name: "Ouvrir la fiche complète" })).not.toBeInTheDocument();
    expect(screen.getByText("Hors campagne.")).toBeInTheDocument();
  });
});

describe("avancement et pointage", () => {
  it("compteur « vérifiés / attendus », reste à faire et équipements trouvés ailleurs", () => {
    render(<ScanHud title="Inventaire Finance" verified={41} total={45} moved={2} />);
    const hud = screen.getByRole("status");
    expect(hud).toHaveTextContent("41 / 45");
    expect(hud).toHaveTextContent("4 restants à vérifier · 2 trouvés ailleurs");
    expect(screen.getByRole("progressbar", { name: "Avancement de « Inventaire Finance »" })).toHaveAttribute("aria-valuenow", "41");
  });

  it("tout vérifié : message de réussite, singulier accordé", () => {
    const { rerender } = render(<ScanHud title="C" verified={5} total={5} />);
    expect(screen.getByText("Tous les équipements sont vérifiés.")).toBeInTheDocument();
    rerender(<ScanHud title="C" verified={4} total={5} moved={1} />);
    expect(screen.getByText("1 restant à vérifier · 1 trouvé ailleurs")).toBeInTheDocument();
  });

  it("liste : ce qui reste à faire d'abord, chaque état en texte (jamais la couleur seule)", () => {
    render(
      <CampaignChecklist
        lines={[
          { id: "1", inventoryNumber: "INV-0001", name: "A", result: "VERIFIED" },
          { id: "2", inventoryNumber: "INV-0002", name: "B", result: "OTHER_LOCATION", foundLocation: "Salle B" },
          { id: "3", inventoryNumber: "INV-0003", name: "C", result: "UNVERIFIED" },
          { id: "4", inventoryNumber: "INV-0004", name: "D", result: "NOT_FOUND" },
        ]}
      />,
    );
    const rows = within(screen.getByRole("list", { name: "Équipements de la campagne" })).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("À contrôler"),
      expect.stringContaining("Introuvable"),
      expect.stringContaining("Autre localisation"),
      expect.stringContaining("Vérifié"),
    ]);
    expect(rows[2]).toHaveTextContent("Trouvé : Salle B");
  });
});

describe("états de la caméra", () => {
  it.each<[CameraProblem, boolean]>([
    ["denied", true],
    ["denied", false],
    ["missing", false],
    ["busy", false],
    ["insecure", false],
    ["unsupported", false],
    ["unknown", false],
  ])("%s (installée : %s) : titre, marche à suivre numérotée et saisie manuelle", (problem, installed) => {
    render(
      <CameraProblemPanel problem={problem} installed={installed} onRetry={() => undefined}>
        <p>Saisie manuelle</p>
      </CameraProblemPanel>,
    );
    expect(screen.getByRole("heading", { level: 2 })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Caméra indisponible" })).getAllByRole("listitem")).toHaveLength(cameraSteps(problem, installed).length);
    expect(screen.getByText("Saisie manuelle")).toBeInTheDocument();
  });

  it("permission refusée dans l'application installée : renvoie aux réglages du téléphone, pas au navigateur", () => {
    render(<CameraProblemPanel problem="denied" installed onRetry={() => undefined} />);
    expect(screen.getByText(/réglages du téléphone/)).toBeInTheDocument();
    expect(screen.queryByText(/icône à gauche de l'adresse/)).not.toBeInTheDocument();
  });

  it("dans le navigateur : renvoie à l'icône de l'adresse", () => {
    render(<CameraProblemPanel problem="denied" onRetry={() => undefined} />);
    expect(screen.getAllByText(/à gauche de l'adresse/).length).toBeGreaterThan(0);
  });

  it("« Réessayer » seulement quand un nouvel essai peut aider (pas pour HTTP ni navigateur ancien)", async () => {
    const onRetry = vi.fn();
    const { rerender } = render(<CameraProblemPanel problem="busy" onRetry={onRetry} />);
    await userEvent.click(screen.getByRole("button", { name: "Réessayer la caméra" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    rerender(<CameraProblemPanel problem="insecure" onRetry={onRetry} />);
    expect(screen.queryByRole("button", { name: "Réessayer la caméra" })).not.toBeInTheDocument();
  });
});

describe("accueil mobile réduit", () => {
  it("l'action de scan d'abord, puis les chiffres ; « À surveiller » seulement si l'API l'a fourni", async () => {
    const onScan = vi.fn();
    const data = { firstName: "Awa", equipments: 684, activeAssignments: 17, campaignsInProgress: 2 };
    const { rerender } = render(<MobileHomeSummary data={{ ...data, ghostEquipments: 10 }} scanHref="/scanner" onScan={onScan} />);
    expect(screen.getByRole("heading", { level: 1, name: "Bonjour Awa" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "Scanner un équipement" }));
    expect(onScan).toHaveBeenCalledTimes(1);
    expect(screen.getByText("À surveiller")).toBeInTheDocument();
    expect(screen.getByText("À vérifier")).toBeInTheDocument();
    rerender(<MobileHomeSummary data={data} scanHref="/scanner" onScan={onScan} />);
    expect(screen.queryByText("À surveiller")).not.toBeInTheDocument();
  });
});

describe("états de la PWA", () => {
  it("invitation Chrome : installer ou reporter", async () => {
    const onInstall = vi.fn();
    const onDismiss = vi.fn();
    render(<InstallBanner onInstall={onInstall} onDismiss={onDismiss} />);
    await userEvent.click(screen.getByRole("button", { name: "Installer l'application" }));
    await userEvent.click(screen.getByRole("button", { name: "Plus tard" }));
    expect(onInstall).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("invitation Safari : les deux gestes, sans bouton d'installation (Safari n'en a pas)", () => {
    render(<IosInstallSteps onDismiss={() => undefined} />);
    expect(screen.getByText(/Partager/)).toBeInTheDocument();
    expect(screen.getByText(/Sur l'écran d'accueil/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Installer l'application" })).not.toBeInTheDocument();
  });

  it("connexion requise : titre de niveau 1, explication et « Réessayer »", async () => {
    const onRetry = vi.fn();
    render(<OfflineScreen onRetry={onRetry} />);
    expect(screen.getByRole("heading", { level: 1, name: "Connexion requise" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("mise à jour : proposée (recharger) et reportable, jamais imposée", async () => {
    const onReload = vi.fn();
    const onDismiss = vi.fn();
    render(<UpdateBanner onReload={onReload} onDismiss={onDismiss} />);
    expect(screen.getByRole("status")).toHaveTextContent("Nouvelle version disponible.");
    expect(onReload).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Recharger" }));
    await userEvent.click(screen.getByRole("button", { name: "Plus tard" }));
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
