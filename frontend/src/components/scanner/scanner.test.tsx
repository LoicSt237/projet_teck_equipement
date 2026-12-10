import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CAMERA_MESSAGES, cameraAvailability, classifyCameraError } from "./cameraErrors";
import { QrScanner } from "./QrScanner";
import { createScanGate } from "./scanGate";

vi.setConfig({ testTimeout: 20_000 });

describe("anti-répétition d'une lecture", () => {
  it("un même code n'est signalé qu'une fois tant qu'il reste visible, même au-delà de la fenêtre", () => {
    const gate = createScanGate(3000);
    expect(gate.accept("A", 0)).toBe(true);
    expect(gate.accept("A", 1000)).toBe(false);
    expect(gate.accept("A", 2900)).toBe(false);
    // Toujours devant la caméra : chaque lecture prolonge la présence, jamais de répétition.
    expect(gate.accept("A", 5800)).toBe(false);
    expect(gate.accept("A", 8700)).toBe(false);
  });

  it("retiré puis représenté après la fenêtre de silence : signalé de nouveau", () => {
    const gate = createScanGate(3000);
    gate.accept("A", 0);
    expect(gate.accept("A", 3001)).toBe(true);
  });

  it("un code différent est toujours signalé, et le premier l'est de nouveau après B puis A", () => {
    const gate = createScanGate(3000);
    expect(gate.accept("A", 0)).toBe(true);
    expect(gate.accept("B", 100)).toBe(true);
    expect(gate.accept("A", 200)).toBe(true);
  });

  it("reset : le même code est signalé de nouveau", () => {
    const gate = createScanGate();
    gate.accept("A", 0);
    gate.reset();
    expect(gate.accept("A", 10)).toBe(true);
  });
});

describe("problèmes de caméra", () => {
  it.each([
    ["NotAllowedError", "denied"],
    ["SecurityError", "denied"],
    ["PermissionDeniedError", "denied"],
    ["NotFoundError", "missing"],
    ["OverconstrainedError", "missing"],
    ["NotReadableError", "busy"],
    ["AbortError", "busy"],
    ["TypeError", "unknown"],
  ])("%s → %s", (name, expected) => {
    expect(classifyCameraError({ name })).toBe(expected);
  });

  it("une valeur inattendue donne « unknown »", () => {
    expect(classifyCameraError(null)).toBe("unknown");
    expect(classifyCameraError("x")).toBe("unknown");
  });

  it("page non sécurisée ou API absente : décelé avant de demander la caméra", () => {
    expect(cameraAvailability({ isSecureContext: false, hasMediaDevices: true })).toBe("insecure");
    expect(cameraAvailability({ isSecureContext: true, hasMediaDevices: false })).toBe("unsupported");
    expect(cameraAvailability({ isSecureContext: true, hasMediaDevices: true })).toBeNull();
  });

  it("chaque problème a un titre et une marche à suivre", () => {
    for (const message of Object.values(CAMERA_MESSAGES)) {
      expect(message.title.length).toBeGreaterThan(10);
      expect(message.detail.length).toBeGreaterThan(10);
    }
  });
});

// --------------------------------------------------------------------------------------------- composant avec une fausse caméra

function fakeTrack(options: { torch?: boolean } = {}) {
  return {
    stop: vi.fn(),
    kind: "video",
    getCapabilities: () => (options.torch ? { torch: true } : {}),
    applyConstraints: vi.fn().mockResolvedValue(undefined),
  };
}
function fakeStream(track = fakeTrack()) {
  return { getTracks: () => [track], getVideoTracks: () => [track], track } as unknown as MediaStream & { track: ReturnType<typeof fakeTrack> };
}

const original = {
  media: Object.getOwnPropertyDescriptor(navigator, "mediaDevices"),
  secure: Object.getOwnPropertyDescriptor(window, "isSecureContext"),
};
function installCamera(getUserMedia: () => Promise<MediaStream>, devices: Array<Partial<MediaDeviceInfo>> = [{ kind: "videoinput", deviceId: "cam-1", label: "Webcam intégrée" }]) {
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn(getUserMedia), enumerateDevices: vi.fn().mockResolvedValue(devices) } });
  Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  return navigator.mediaDevices as unknown as { getUserMedia: ReturnType<typeof vi.fn> };
}

beforeEach(() => {
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  vi.restoreAllMocks();
  if (original.media) Object.defineProperty(navigator, "mediaDevices", original.media);
  else Reflect.deleteProperty(navigator, "mediaDevices");
  if (original.secure) Object.defineProperty(window, "isSecureContext", original.secure);
});

describe("QrScanner avec une fausse caméra", () => {
  it("lit un code, ne le répète pas tant qu'il est visible, et signale un autre code", async () => {
    installCamera(async () => fakeStream());
    const onScan = vi.fn();
    const reads = ["A", "A", "A", "B", "B"];
    const decoder = vi.fn(async () => reads.shift() ?? null);
    render(<QrScanner onScan={onScan} decoder={decoder} intervalMs={10} />);
    await waitFor(() => expect(onScan).toHaveBeenCalledTimes(2), { timeout: 4000 });
    expect(onScan.mock.calls.map((c) => c[0])).toEqual(["A", "B"]);
  });

  it("n'analyse rien quand la lecture est suspendue", async () => {
    installCamera(async () => fakeStream());
    const decoder = vi.fn(async () => "A");
    render(<QrScanner onScan={vi.fn()} decoder={decoder} intervalMs={10} paused />);
    await screen.findByLabelText("Flux de la caméra");
    await act(() => new Promise((r) => setTimeout(r, 120)));
    expect(decoder).not.toHaveBeenCalled();
  });

  it("arrête la caméra en quittant l'écran", async () => {
    const stream = fakeStream();
    installCamera(async () => stream);
    const { unmount } = render(<QrScanner onScan={vi.fn()} decoder={async () => null} intervalMs={10} />);
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalled());
    await act(() => new Promise((r) => setTimeout(r, 30)));
    unmount();
    expect(stream.track.stop).toHaveBeenCalled();
  });

  it.each([
    ["NotAllowedError", "L'accès à la caméra est refusé"],
    ["NotFoundError", "Aucune caméra n'a été trouvée"],
    ["NotReadableError", "La caméra est déjà utilisée"],
    ["Autre", "La caméra n'a pas pu démarrer"],
  ])("%s : message dédié, marche à suivre, et l'écran est prévenu", async (name, title) => {
    installCamera(async () => Promise.reject(Object.assign(new Error("x"), { name })));
    const onUnavailable = vi.fn();
    render(<QrScanner onScan={vi.fn()} onUnavailable={onUnavailable} decoder={async () => null} />);
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Réessayer la caméra" })).toBeInTheDocument();
    expect(onUnavailable).toHaveBeenCalled();
  });

  it("page non sécurisée : message HTTPS, aucune demande de caméra, pas de bouton de nouvel essai", async () => {
    const media = installCamera(async () => fakeStream());
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: false });
    const onUnavailable = vi.fn();
    render(<QrScanner onScan={vi.fn()} onUnavailable={onUnavailable} />);
    expect(await screen.findByText("La caméra exige une connexion sécurisée (HTTPS)")).toBeInTheDocument();
    expect(media.getUserMedia).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Réessayer la caméra" })).not.toBeInTheDocument();
    expect(onUnavailable).toHaveBeenCalledWith("insecure");
  });

  it("lampe torche : proposée seulement si la caméra la permet, et activée par contrainte", async () => {
    const track = fakeTrack({ torch: true });
    installCamera(async () => fakeStream(track));
    render(<QrScanner onScan={vi.fn()} decoder={async () => null} intervalMs={10} />);
    await userEvent.click(await screen.findByRole("button", { name: "Allumer la lampe" }));
    expect(track.applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] });
    expect(await screen.findByRole("button", { name: "Éteindre la lampe" })).toHaveAttribute("aria-pressed", "true");
  });

  it("pas de lampe quand la caméra ne l'offre pas", async () => {
    installCamera(async () => fakeStream(fakeTrack()));
    render(<QrScanner onScan={vi.fn()} decoder={async () => null} intervalMs={10} />);
    await screen.findByLabelText("Flux de la caméra");
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(screen.queryByRole("button", { name: /lampe/ })).not.toBeInTheDocument();
  });

  it("plusieurs caméras : choix proposé, et changer de caméra relance le flux sur celle choisie", async () => {
    const media = installCamera(async () => fakeStream(), [
      { kind: "videoinput", deviceId: "front", label: "Caméra avant" },
      { kind: "videoinput", deviceId: "back", label: "Caméra arrière" },
      { kind: "audioinput", deviceId: "mic", label: "Micro" },
    ]);
    render(<QrScanner onScan={vi.fn()} decoder={async () => null} intervalMs={10} />);
    const select = await screen.findByLabelText("Caméra");
    expect(select.querySelectorAll("option")).toHaveLength(2);
    await userEvent.selectOptions(select, "back");
    await waitFor(() => expect(media.getUserMedia).toHaveBeenCalledTimes(2));
    expect(media.getUserMedia.mock.calls[1]![0]).toMatchObject({ video: { deviceId: { exact: "back" } } });
    // Premier appel : caméra arrière demandée par défaut sur téléphone.
    expect(media.getUserMedia.mock.calls[0]![0]).toMatchObject({ video: { facingMode: { ideal: "environment" } } });
  });
});
