import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError } from "./http";
import { useMutation } from "./useMutation";

describe("useMutation", () => {
  it("succès : pending pendant l'envoi, puis la donnée renvoyée, sans erreur", async () => {
    let release!: (value: string) => void;
    const operation = vi.fn(() => new Promise<string>((resolve) => (release = resolve)));
    const { result } = renderHook(() => useMutation(operation));
    expect(result.current.pending).toBe(false);

    let outcome!: Promise<unknown>;
    act(() => {
      outcome = result.current.run();
    });
    expect(result.current.pending).toBe(true);
    await act(async () => release("créé"));
    await expect(outcome).resolves.toEqual({ ok: true, data: "créé" });
    expect(result.current.pending).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("double appel pendant l'envoi : une seule exécution, les deux appelants reçoivent la même issue", async () => {
    let release!: () => void;
    const operation = vi.fn(() => new Promise<number>((resolve) => (release = () => resolve(42))));
    const { result } = renderHook(() => useMutation(operation));
    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    act(() => {
      first = result.current.run();
      second = result.current.run();
    });
    await act(async () => release());
    expect(operation).toHaveBeenCalledTimes(1);
    expect(await first).toEqual({ ok: true, data: 42 });
    expect(await second).toEqual({ ok: true, data: 42 });
  });

  it("après la fin d'un envoi, un nouvel appel repart", async () => {
    const operation = vi.fn(async () => "ok");
    const { result } = renderHook(() => useMutation(operation));
    await act(async () => void (await result.current.run()));
    await act(async () => void (await result.current.run()));
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it("échec de l'API : ne lève pas, renvoie l'erreur normalisée (code, statut, message)", async () => {
    const operation = vi.fn(async () => {
      throw new ApiError("EQUIPMENT_HAS_ACTIVE_ASSIGNMENT", 409, "Équipement affecté");
    });
    const { result } = renderHook(() => useMutation(operation));
    let outcome: Awaited<ReturnType<typeof result.current.run>> | undefined;
    await act(async () => {
      outcome = await result.current.run();
    });
    expect(outcome).toMatchObject({ ok: false, error: { code: "EQUIPMENT_HAS_ACTIVE_ASSIGNMENT", status: 409, message: "Équipement affecté" } });
    expect(result.current.error).toMatchObject({ code: "EQUIPMENT_HAS_ACTIVE_ASSIGNMENT" });
    expect(result.current.pending).toBe(false);
  });

  it("panne réseau : NETWORK_ERROR de statut 0 ; erreur inattendue : message général", async () => {
    const network = renderHook(() =>
      useMutation(async () => {
        throw new NetworkError();
      }),
    );
    await act(async () => void (await network.result.current.run()));
    expect(network.result.current.error).toMatchObject({ code: "NETWORK_ERROR", status: 0 });

    const odd = renderHook(() =>
      useMutation(async () => {
        throw new Error("détail technique secret");
      }),
    );
    await act(async () => void (await odd.result.current.run()));
    expect(odd.result.current.error).toMatchObject({ code: "INTERNAL_ERROR" });
    expect(odd.result.current.error?.message).not.toContain("secret");
  });

  it("l'erreur est effacée au prochain envoi et par reset", async () => {
    let fail = true;
    const operation = vi.fn(async () => {
      if (fail) throw new ApiError("X", 409, "refus");
      return "ok";
    });
    const { result } = renderHook(() => useMutation(operation));
    await act(async () => void (await result.current.run()));
    expect(result.current.error).not.toBeNull();
    act(() => result.current.reset());
    expect(result.current.error).toBeNull();
    await act(async () => void (await result.current.run()));
    fail = false;
    await act(async () => void (await result.current.run()));
    expect(result.current.error).toBeNull();
  });

  it("utilise toujours la dernière version de l'opération (valeurs à jour de l'écran)", async () => {
    const seen: string[] = [];
    const { result, rerender } = renderHook(({ label }) => useMutation(async () => void seen.push(label)), { initialProps: { label: "ancien" } });
    rerender({ label: "récent" });
    await act(async () => void (await result.current.run()));
    expect(seen).toEqual(["récent"]);
  });

  it("branché sur un bouton : désactivé pendant l'envoi, un double clic ne part qu'une fois", async () => {
    let release!: () => void;
    const operation = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));
    function Button() {
      const { run, pending } = useMutation(operation);
      return (
        <button type="button" disabled={pending} onClick={() => void run()}>
          Enregistrer
        </button>
      );
    }
    render(<Button />);
    const button = screen.getByRole("button", { name: "Enregistrer" });
    await userEvent.dblClick(button);
    expect(operation).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    await act(async () => release());
    await waitFor(() => expect(button).toBeEnabled());
  });
});
