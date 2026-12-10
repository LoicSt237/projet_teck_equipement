import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBusy, useIsBusy } from "./busy";
import { INSTALL_DISMISSED_KEY, useInstallPrompt } from "./useInstallPrompt";

const DAY = 86_400_000;

const setStandalone = (standalone: boolean) => {
  window.matchMedia = ((query: string) => ({ matches: standalone && query.includes("standalone"), media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
};
const setUserAgent = (ua: string) => vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(ua);

/** Événement `beforeinstallprompt` simulé : `prompt()` et `userChoice` comme dans Chrome. */
const promptEvent = (outcome: "accepted" | "dismissed") => {
  const event = new Event("beforeinstallprompt", { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
  event.prompt = vi.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome });
  return event;
};

beforeEach(() => {
  window.localStorage.clear();
  setStandalone(false);
});
afterEach(() => vi.restoreAllMocks());

describe("useInstallPrompt", () => {
  it("Chrome / Android : propose le bouton natif quand le navigateur signale l'installation, et déclenche l'invite native", async () => {
    const { result } = renderHook(() => useInstallPrompt());
    expect(result.current.kind).toBeNull();
    const event = promptEvent("accepted");
    act(() => void window.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true); // l'invite est gardée pour notre bouton
    expect(result.current.kind).toBe("native");
    await act(() => result.current.install());
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(result.current.kind).toBeNull(); // l'événement ne sert qu'une fois
  });

  it("Safari sur iPhone : propose l'explication en deux étapes (pas d'invite native)", () => {
    setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1");
    expect(renderHook(() => useInstallPrompt()).result.current.kind).toBe("ios");
  });

  it("Chrome sur iPhone (CriOS) : pas de panneau Safari", () => {
    setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1");
    expect(renderHook(() => useInstallPrompt()).result.current.kind).toBeNull();
  });

  it("application déjà installée : aucune invitation, même si le navigateur en propose une", () => {
    setStandalone(true);
    setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1");
    const { result } = renderHook(() => useInstallPrompt());
    act(() => void window.dispatchEvent(promptEvent("accepted")));
    expect(result.current.kind).toBeNull();
  });

  it("invitation écartée : absente pendant 30 jours, de retour ensuite", () => {
    const start = Date.UTC(2026, 10, 1);
    const first = renderHook(() => useInstallPrompt(() => start));
    act(() => void window.dispatchEvent(promptEvent("accepted")));
    expect(first.result.current.kind).toBe("native");
    act(() => first.result.current.dismiss());
    expect(first.result.current.kind).toBeNull();
    expect(window.localStorage.getItem(INSTALL_DISMISSED_KEY)).toBe(String(start));
    first.unmount();

    const duringSnooze = renderHook(() => useInstallPrompt(() => start + 29 * DAY));
    act(() => void window.dispatchEvent(promptEvent("accepted")));
    expect(duringSnooze.result.current.kind).toBeNull();
    duringSnooze.unmount();

    const afterSnooze = renderHook(() => useInstallPrompt(() => start + 31 * DAY));
    act(() => void window.dispatchEvent(promptEvent("accepted")));
    expect(afterSnooze.result.current.kind).toBe("native");
  });

  it("refus dans l'invite native : l'invitation est écartée", async () => {
    const { result } = renderHook(() => useInstallPrompt());
    act(() => void window.dispatchEvent(promptEvent("dismissed")));
    await act(() => result.current.install());
    expect(result.current.kind).toBeNull();
    expect(window.localStorage.getItem(INSTALL_DISMISSED_KEY)).not.toBeNull();
  });

  it("stockage bloqué : aucune erreur, l'invitation reste proposée puis s'écarte pour la visite", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("bloqué", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("bloqué", "SecurityError");
    });
    const { result } = renderHook(() => useInstallPrompt());
    act(() => void window.dispatchEvent(promptEvent("accepted")));
    expect(result.current.kind).toBe("native");
    expect(() => act(() => result.current.dismiss())).not.toThrow();
    expect(result.current.kind).toBeNull();
  });
});

describe("registre d'occupation (mise à jour différée)", () => {
  function Probe() {
    const [editing, setEditing] = useState(false);
    useBusy(editing);
    const busy = useIsBusy();
    return (
      <>
        <button type="button" onClick={() => setEditing((e) => !e)}>
          saisie
        </button>
        <p>{busy ? "occupé" : "libre"}</p>
      </>
    );
  }

  it("occupé pendant une saisie ou un scan, libre ensuite", async () => {
    render(<Probe />);
    expect(screen.getByText("libre")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "saisie" }));
    expect(screen.getByText("occupé")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "saisie" }));
    expect(screen.getByText("libre")).toBeInTheDocument();
  });

  it("une occupation retirée au démontage libère le registre", () => {
    function Editing() {
      useBusy(true);
      return null;
    }
    const probe = renderHook(() => useIsBusy());
    const editing = render(<Editing />);
    expect(probe.result.current).toBe(true);
    editing.unmount();
    expect(probe.result.current).toBe(false);
  });
});

describe("page « connexion requise » (offline.html)", () => {
  const html = readFileSync(join(process.cwd(), "public/offline.html"), "utf-8");

  it("explique la situation et propose « Réessayer », qui recharge la page", () => {
    expect(html).toContain("<h1>Connexion requise</h1>");
    expect(html).toMatch(/<button[^>]*onclick="location\.reload\(\)"[^>]*>Réessayer<\/button>/);
  });

  it("est autonome : aucun script ni appel de données, seulement l'icône précachée", () => {
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/\/api|fetch\(/);
    expect(html).toContain('src="/icons/icon-192.png"');
  });
});
