import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider, useTheme } from "./ThemeProvider";
import { THEME_STORAGE_KEY } from "./theme";

type Listener = (event: MediaQueryListEvent) => void;

/** Simule matchMedia avec une préférence système modifiable en direct. */
function mockSystem(prefersDark: boolean) {
  const listeners = new Set<Listener>();
  let dark = prefersDark;
  window.matchMedia = vi.fn().mockImplementation(() => ({
    get matches() {
      return dark;
    },
    addEventListener: (_: string, l: Listener) => listeners.add(l),
    removeEventListener: (_: string, l: Listener) => listeners.delete(l),
  })) as unknown as typeof window.matchMedia;
  return {
    change(next: boolean) {
      dark = next;
      listeners.forEach((l) => l({ matches: next } as MediaQueryListEvent));
    },
  };
}

function Probe() {
  const { mode, resolved, setMode } = useTheme();
  return (
    <div>
      <p data-testid="state">{`${mode}/${resolved}`}</p>
      <button onClick={() => setMode("light")}>clair</button>
      <button onClick={() => setMode("dark")}>sombre</button>
      <button onClick={() => setMode("system")}>système</button>
    </div>
  );
}

const renderProbe = () =>
  render(
    <ThemeProvider>
      <Probe />
    </ThemeProvider>,
  );

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
});
afterEach(() => vi.restoreAllMocks());

describe("ThemeProvider", () => {
  it("sans préférence enregistrée, suit le système sombre", () => {
    mockSystem(true);
    renderProbe();
    expect(screen.getByTestId("state")).toHaveTextContent("system/dark");
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
  });

  it("un choix explicite est appliqué, mémorisé et prioritaire sur le système", async () => {
    mockSystem(true);
    renderProbe();
    await userEvent.click(screen.getByText("clair"));
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });

  it("relit le choix mémorisé au rechargement", () => {
    mockSystem(true);
    window.localStorage.setItem(THEME_STORAGE_KEY, "light");
    renderProbe();
    expect(screen.getByTestId("state")).toHaveTextContent("light/light");
  });

  it("ignore une valeur mémorisée inconnue", () => {
    mockSystem(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, "violet");
    renderProbe();
    expect(screen.getByTestId("state")).toHaveTextContent("system/light");
  });

  it("suit en direct le changement du système en mode système", () => {
    const system = mockSystem(false);
    renderProbe();
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    act(() => system.change(true));
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
  });

  it("fonctionne quand le stockage du navigateur est bloqué", async () => {
    mockSystem(true);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    renderProbe();
    expect(screen.getByTestId("state")).toHaveTextContent("system/dark");
    await userEvent.click(screen.getByText("clair"));
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
  });
});
