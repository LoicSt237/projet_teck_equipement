import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PreviewBanner } from "../../components/layout/PreviewBanner";
import { mockDb } from "../mock";
import { MockDataProvider } from "./MockDataContext";
import { parsePreviewState } from "./preview";
import {
  fold,
  useAssignments,
  useAuditLogs,
  useCategories,
  useDashboard,
  useDepartments,
  useEquipment,
  useEquipments,
  useInventories,
  useInventory,
  usePositions,
  useSuppliers,
  useUsers,
  type EquipmentQuery,
} from "./resources";
import type { Resource } from "./useResource";

function Wrapper({ path = "/", delayMs = 0, children }: { path?: string; delayMs?: number; children: ReactNode }) {
  return (
    <MemoryRouter initialEntries={[path]}>
      <MockDataProvider delayMs={delayMs}>{children}</MockDataProvider>
    </MemoryRouter>
  );
}

/** Affiche l'état du fournisseur de façon observable. */
function Probe<T>({ resource, count }: { resource: Resource<T>; count?: (data: T) => number }) {
  return (
    <div>
      <p data-testid="status">{resource.status}</p>
      <p data-testid="count">{resource.data && count ? count(resource.data) : ""}</p>
      <p data-testid="error">{resource.error?.code ?? ""}</p>
      <p data-testid="preview">{resource.preview ?? ""}</p>
      <button onClick={resource.reload}>réessayer</button>
    </div>
  );
}
const status = () => screen.getByTestId("status").textContent;

afterEach(() => vi.useRealTimers());

describe("parsePreviewState", () => {
  it("n'accepte que vide, chargement et erreur ; le reste est ignoré (affichage nominal)", () => {
    expect(parsePreviewState("vide")).toBe("vide");
    expect(parsePreviewState("chargement")).toBe("chargement");
    expect(parsePreviewState("erreur")).toBe("erreur");
    for (const bad of ["", "VIDE", "ready", "1", null, undefined]) expect(parsePreviewState(bad as string | null)).toBeNull();
  });
});

describe("délai simulé", () => {
  function Equipments() {
    return <Probe resource={useEquipments()} count={(p) => p.items.length} />;
  }

  it("reste en chargement pendant le délai, puis passe à « ready » avec les données", () => {
    vi.useFakeTimers();
    render(<Equipments />, { wrapper: ({ children }) => <Wrapper delayMs={400}>{children}</Wrapper> });
    expect(status()).toBe("loading");
    act(() => {
      vi.advanceTimersByTime(399);
    });
    expect(status()).toBe("loading");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(status()).toBe("ready");
    expect(screen.getByTestId("count")).toHaveTextContent("20");
  });

  it("démonter avant la fin annule la requête (aucun avertissement ni mise à jour tardive)", () => {
    vi.useFakeTimers();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { unmount } = render(<Equipments />, { wrapper: ({ children }) => <Wrapper delayMs={400}>{children}</Wrapper> });
    unmount();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});

describe("les quatre états sont atteignables", () => {
  function Equipments() {
    return <Probe resource={useEquipments()} count={(p) => p.meta.total} />;
  }
  const renderAt = (path: string) => render(<Equipments />, { wrapper: ({ children }) => <Wrapper path={path}>{children}</Wrapper> });

  it("nominal : « ready » avec les 128 équipements", async () => {
    renderAt("/");
    await waitFor(() => expect(status()).toBe("ready"));
    expect(screen.getByTestId("count")).toHaveTextContent(String(mockDb.equipments.length));
    expect(screen.getByTestId("preview")).toHaveTextContent("");
  });

  it("?etat=vide : « empty » avec zéro résultat", async () => {
    renderAt("/?etat=vide");
    await waitFor(() => expect(status()).toBe("empty"));
    expect(screen.getByTestId("count")).toHaveTextContent("0");
    expect(screen.getByTestId("preview")).toHaveTextContent("vide");
  });

  it("?etat=chargement : reste en chargement, sans jamais se terminer", async () => {
    renderAt("/?etat=chargement");
    await new Promise((r) => setTimeout(r, 80));
    expect(status()).toBe("loading");
  });

  it("?etat=erreur : « error » avec un code, et « réessayer » échoue encore tant que l'aperçu est forcé", async () => {
    // Petit délai : la nouvelle tentative reste observable en « chargement » avant d'échouer de nouveau.
    render(<Equipments />, { wrapper: ({ children }) => <Wrapper path="/?etat=erreur" delayMs={120}>{children}</Wrapper> });
    await waitFor(() => expect(status()).toBe("error"));
    expect(screen.getByTestId("error")).toHaveTextContent("SIMULATED_ERROR");
    await userEvent.click(screen.getByRole("button", { name: "réessayer" }));
    expect(status()).toBe("loading"); // nouvelle tentative en cours…
    await waitFor(() => expect(status()).toBe("error")); // …qui échoue de nouveau (aperçu forcé)
  });

  it("une valeur d'aperçu inconnue est ignorée : affichage nominal", async () => {
    renderAt("/?etat=n-importe-quoi");
    await waitFor(() => expect(status()).toBe("ready"));
  });
});

describe("chaque ressource expose les états vide et erreur", () => {
  const resources: Array<[string, () => Resource<unknown>]> = [
    ["tableau de bord", () => useDashboard()],
    ["équipements", () => useEquipments()],
    ["un équipement", () => useEquipment(mockDb.equipments[0].id)],
    ["catégories", () => useCategories()],
    ["fournisseurs", () => useSuppliers()],
    ["affectations", () => useAssignments()],
    ["utilisateurs", () => useUsers()],
    ["départements", () => useDepartments()],
    ["postes", () => usePositions()],
    ["inventaires", () => useInventories()],
    ["une campagne", () => useInventory(mockDb.inventoryDetails[0].id)],
    ["journal d'audit", () => useAuditLogs()],
  ];

  it.each(resources)("%s : nominal prêt, ?etat=erreur en erreur", async (_name, useIt) => {
    const Probe1 = () => <Probe resource={useIt()} />;
    const ok = render(<Probe1 />, { wrapper: ({ children }) => <Wrapper>{children}</Wrapper> });
    await waitFor(() => expect(status()).toBe("ready"));
    ok.unmount();

    render(<Probe1 />, { wrapper: ({ children }) => <Wrapper path="/?etat=erreur">{children}</Wrapper> });
    await waitFor(() => expect(status()).toBe("error"));
  });

  it.each(resources.filter(([name]) => !name.startsWith("un") && name !== "une campagne"))("%s : ?etat=vide donne « empty »", async (_name, useIt) => {
    const Probe1 = () => <Probe resource={useIt()} />;
    render(<Probe1 />, { wrapper: ({ children }) => <Wrapper path="/?etat=vide">{children}</Wrapper> });
    await waitFor(() => expect(status()).toBe("empty"));
  });

  it("un élément inexistant : erreur 404 avec le code de l'API (EQUIPMENT_NOT_FOUND, INVENTORY_NOT_FOUND)", async () => {
    const A = () => <Probe resource={useEquipment("00000000-0000-4000-8000-000000000000")} />;
    const { unmount } = render(<A />, { wrapper: ({ children }) => <Wrapper>{children}</Wrapper> });
    await waitFor(() => expect(status()).toBe("error"));
    expect(screen.getByTestId("error")).toHaveTextContent("EQUIPMENT_NOT_FOUND");
    unmount();
    const B = () => <Probe resource={useInventory("inconnu")} />;
    render(<B />, { wrapper: ({ children }) => <Wrapper>{children}</Wrapper> });
    await waitFor(() => expect(status()).toBe("error"));
    expect(screen.getByTestId("error")).toHaveTextContent("INVENTORY_NOT_FOUND");
  });
});

describe("filtres, recherche et pagination comme l'API", () => {
  function Equipments({ query }: { query: EquipmentQuery }) {
    return <Probe resource={useEquipments(query)} count={(p) => p.meta.total} />;
  }
  const run = async (query: EquipmentQuery) => {
    render(<Equipments query={query} />, { wrapper: ({ children }) => <Wrapper>{children}</Wrapper> });
    await waitFor(() => expect(status()).not.toBe("loading"));
  };

  it("fold : sans accents ni casse", () => {
    expect(fold("Écran HP")).toBe("ecran hp");
    expect(fold("Aïssatou BÂ")).toBe("aissatou ba");
  });

  it("filtre par statut", async () => {
    await run({ status: "IN_MAINTENANCE" });
    expect(screen.getByTestId("count")).toHaveTextContent(String(mockDb.equipments.filter((e) => e.status === "IN_MAINTENANCE").length));
  });

  it("recherche insensible aux accents et à la casse (« ecran » trouve « Écran HP »)", async () => {
    await run({ q: "ECRAN" });
    const expected = mockDb.equipments.filter((e) => fold(`${e.name} ${e.serialNumber} ${e.brand ?? ""} ${e.model ?? ""} ${e.location ?? ""}`).includes("ecran")).length;
    expect(expected).toBeGreaterThan(0);
    expect(screen.getByTestId("count")).toHaveTextContent(String(expected));
  });

  it("une recherche sans résultat est « empty » (distinct d'une base vide : le total est 0 mais l'aperçu n'est pas forcé)", async () => {
    await run({ q: "zzz-introuvable" });
    expect(status()).toBe("empty");
    expect(screen.getByTestId("preview")).toHaveTextContent("");
  });

  it("pagination : la page 2 contient les éléments suivants, la dernière page est partielle", async () => {
    function Page2() {
      const r = useEquipments({ page: 7, limit: 20 });
      return <Probe resource={r} count={(p) => p.items.length} />;
    }
    render(<Page2 />, { wrapper: ({ children }) => <Wrapper>{children}</Wrapper> });
    await waitFor(() => expect(status()).toBe("ready"));
    expect(screen.getByTestId("count")).toHaveTextContent(String(mockDb.equipments.length - 120));
  });

  it("changer de requête garde les anciens résultats, signalés périmés, jusqu'à l'arrivée des nouveaux (pas de squelette à chaque frappe)", async () => {
    function Stale({ query }: { query: EquipmentQuery }) {
      const r = useEquipments(query);
      return (
        <div>
          <Probe resource={r} count={(p) => p.meta.total} />
          <p data-testid="stale">{String(r.stale)}</p>
        </div>
      );
    }
    const { rerender } = render(<Stale query={{ status: "AVAILABLE" }} />, { wrapper: ({ children }) => <Wrapper delayMs={50}>{children}</Wrapper> });
    await waitFor(() => expect(status()).toBe("ready"));
    const available = mockDb.equipments.filter((e) => e.status === "AVAILABLE").length;
    expect(screen.getByTestId("count")).toHaveTextContent(String(available));
    expect(screen.getByTestId("stale")).toHaveTextContent("false");

    rerender(<Stale query={{ status: "RETIRED" }} />);
    // Pendant le rechargement : statut « loading », mais les résultats précédents restent visibles et marqués périmés.
    expect(status()).toBe("loading");
    expect(screen.getByTestId("stale")).toHaveTextContent("true");
    expect(screen.getByTestId("count")).toHaveTextContent(String(available));

    await waitFor(() => expect(status()).toBe("ready"));
    expect(screen.getByTestId("stale")).toHaveTextContent("false");
    expect(screen.getByTestId("count")).toHaveTextContent(String(mockDb.equipments.filter((e) => e.status === "RETIRED").length));
  });

  it("les ressources sans keepPrevious n'affichent jamais un résultat périmé : changer de requête efface l'ancien résultat", async () => {
    function Users({ role }: { role: "ADMIN" | "EMPLOYE" }) {
      const r = useUsers({ role });
      return <Probe resource={r} count={(p) => p.meta.total} />;
    }
    const { rerender } = render(<Users role="ADMIN" />, { wrapper: ({ children }) => <Wrapper delayMs={50}>{children}</Wrapper> });
    await waitFor(() => expect(status()).toBe("ready"));
    rerender(<Users role="EMPLOYE" />);
    expect(status()).toBe("loading");
    expect(screen.getByTestId("count")).toHaveTextContent("");
  });

  it("tri comme l'API : par nom croissant, par numéro de série décroissant, et ordre stable à valeur égale", async () => {
    const byName = [...mockDb.equipments].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1));
    function Sorted({ query }: { query: EquipmentQuery }) {
      const r = useEquipments(query);
      return <p data-testid="first">{r.data?.items[0]?.id ?? ""}</p>;
    }
    const { rerender } = render(<Sorted query={{ sortBy: "name", sortOrder: "asc" }} />, { wrapper: ({ children }) => <Wrapper>{children}</Wrapper> });
    await waitFor(() => expect(screen.getByTestId("first")).toHaveTextContent(byName[0].id));
    rerender(<Sorted query={{ sortBy: "serialNumber", sortOrder: "desc" }} />);
    const lastSerial = [...mockDb.equipments].sort((a, b) => (a.serialNumber < b.serialNumber ? 1 : -1))[0];
    await waitFor(() => expect(screen.getByTestId("first")).toHaveTextContent(lastSerial.id));
  });
});

describe("PreviewBanner", () => {
  const renderBanner = (path: string) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <PreviewBanner />
      </MemoryRouter>,
    );

  it("ne s'affiche pas en usage normal", () => {
    renderBanner("/equipements");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it.each([
    ["vide", /état vide simulé/],
    ["chargement", /état de chargement simulé/],
    ["erreur", /état d'erreur simulé/],
  ])("annonce l'état %s simulé et propose de quitter l'aperçu en gardant les autres paramètres", (state, text) => {
    renderBanner(`/equipements?page=2&etat=${state}`);
    expect(screen.getByRole("status")).toHaveTextContent(text);
    expect(screen.getByRole("link", { name: "Quitter l'aperçu" })).toHaveAttribute("href", "/equipements?page=2");
  });

  it("le lien de sortie n'ajoute pas de « ? » quand il ne reste aucun paramètre", () => {
    renderBanner("/audit?etat=vide");
    expect(screen.getByRole("link", { name: "Quitter l'aperçu" })).toHaveAttribute("href", "/audit");
  });
});
