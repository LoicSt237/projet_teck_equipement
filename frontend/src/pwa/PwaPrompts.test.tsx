import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useBusy } from "./busy";
import { PwaPrompts } from "./PwaPrompts";

const reload = vi.fn();
vi.mock("./useUpdateAvailable", () => ({ useUpdateAvailable: () => ({ available: true, reload, dismiss: vi.fn() }) }));

beforeEach(() => {
  reload.mockClear();
  window.localStorage.clear();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});

function Page() {
  const [editing, setEditing] = useState(false);
  useBusy(editing);
  return (
    <>
      <button type="button" onClick={() => setEditing((e) => !e)}>
        modifier le formulaire
      </button>
      <PwaPrompts />
    </>
  );
}

describe("bandeau de mise à jour", () => {
  it("version disponible : le bandeau s'affiche et « Recharger » active la nouvelle version à la demande", async () => {
    render(<PwaPrompts />);
    expect(screen.getByText("Nouvelle version disponible.")).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled(); // jamais de rechargement spontané
    await userEvent.click(screen.getByRole("button", { name: "Recharger" }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("saisie en cours : seul l'affichage est différé, rien n'est rechargé ; le bandeau apparaît à la fin de la saisie", async () => {
    render(<Page />);
    expect(screen.getByRole("button", { name: "Recharger" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "modifier le formulaire" }));
    expect(screen.queryByRole("button", { name: "Recharger" })).not.toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "modifier le formulaire" }));
    expect(screen.getByRole("button", { name: "Recharger" })).toBeInTheDocument();
  });
});
