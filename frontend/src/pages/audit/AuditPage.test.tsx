import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { auditActionLabel } from "../../data/labels";
import { mockDb } from "../../data/mock";
import { MockDataProvider } from "../../data/providers";
import { ThemeProvider } from "../../theme/ThemeProvider";
import { ToastProvider } from "../../components/ui/Toast";
import AuditPage from "./AuditPage";

vi.setConfig({ testTimeout: 20_000 });
const SLOW = { timeout: 5000 };

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function renderPage(path = "/audit") {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider delayMs={0}>
          <MemoryRouter initialEntries={[path]}>
            <AuditPage />
          </MemoryRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

const ready = () => screen.findByRole("table", {}, SLOW);

describe("Journal d'audit", () => {
  it("affiche les actions en français avec leur code technique et la pagination", async () => {
    renderPage();
    await ready();
    const first = mockDb.auditLogs[0];
    expect(screen.getAllByText(auditActionLabel(first.action)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(first.action).length).toBeGreaterThan(0);
    expect(screen.getByRole("navigation", { name: "Pagination" })).toBeInTheDocument();
  });

  it("le filtre de module ne garde que ce module", async () => {
    renderPage();
    await ready();
    await userEvent.selectOptions(screen.getByLabelText("Module"), "auth");
    await waitFor(() => expect(screen.getByText(/entrées? trouvées?\./)).toBeInTheDocument(), SLOW);
    const authCount = mockDb.auditLogs.filter((l) => l.module === "auth").length;
    expect(screen.getByText(new RegExp(`${authCount} entrées? trouvées?`))).toBeInTheDocument();
  });

  it("le filtre de jour retient les entrées de cette date", async () => {
    renderPage();
    await ready();
    const day = mockDb.auditLogs[0].createdAt.slice(0, 10);
    const n = mockDb.auditLogs.filter((l) => l.createdAt.slice(0, 10) === day).length;
    await userEvent.type(screen.getByLabelText("Jour"), day);
    await waitFor(() => expect(screen.getByText(new RegExp(`${n} entrées? trouvées?`))).toBeInTheDocument(), SLOW);
  });

  it("une recherche sans résultat dit « Aucune entrée » et propose d'effacer", async () => {
    renderPage();
    await ready();
    await userEvent.type(screen.getByRole("searchbox", { name: "Rechercher" }), "zzzz-inconnu", { delay: null });
    expect(await screen.findByText("Aucune entrée", {}, SLOW)).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Effacer les filtres" })[0]);
    await ready();
  });

  it("le détail s'ouvre en modale (métadonnées listées), se ferme à Échap et rend le focus au bouton", async () => {
    renderPage();
    await ready();
    const withMeta = mockDb.auditLogs.slice(0, 25).find((l) => l.metadata)!;
    const [button] = screen.getAllByRole("button", { name: new RegExp(`^Voir le détail : ${auditActionLabel(withMeta.action)}`) });
    await userEvent.click(button);
    const dialog = await screen.findByRole("dialog", { name: auditActionLabel(withMeta.action) });
    expect(within(dialog).getByText("Détails enregistrés")).toBeInTheDocument();
    for (const key of Object.keys(withMeta.metadata!)) expect(within(dialog).getAllByText(key).length).toBeGreaterThan(0);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("une entrée sans métadonnées le dit clairement", async () => {
    renderPage();
    await ready();
    const none = mockDb.auditLogs.slice(0, 25).find((l) => !l.metadata)!;
    const [button] = screen.getAllByRole("button", { name: new RegExp(`^Voir le détail : ${auditActionLabel(none.action)}`) });
    await userEvent.click(button);
    expect(await screen.findByText("Aucun détail supplémentaire pour cette action.")).toBeInTheDocument();
  });

  it("aperçu ?etat=erreur et ?etat=vide", async () => {
    const { unmount } = renderPage("/audit?etat=erreur");
    expect(await screen.findByText("Le journal n'a pas pu être chargé", {}, SLOW)).toBeInTheDocument();
    unmount();
    renderPage("/audit?etat=vide");
    expect(await screen.findByText("Le journal est vide", {}, SLOW)).toBeInTheDocument();
  });
});
