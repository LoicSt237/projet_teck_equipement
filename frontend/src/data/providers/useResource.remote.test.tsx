import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { createTokenStore } from "../../api/tokens";
import { readConfig } from "../../config/appConfig";
import { SessionProvider } from "../../session/SessionProvider";
import { MockDataProvider } from "./MockDataContext";
import { invalidateResources, useResource, type RemoteLoader, type Resource } from "./useResource";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const ok = (data: unknown) => json(200, { success: true, data });
const apiConfig = readConfig({ VITE_API_MODE: "api", VITE_API_URL: "http://api.test" });

function memoryTokens() {
  const data = new Map<string, string>();
  return createTokenStore({
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, v),
  } as Storage);
}

function Wrapper({ fetchImpl, path = "/", children }: { fetchImpl?: typeof fetch; path?: string; children: ReactNode }) {
  return (
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider config={apiConfig} tokens={memoryTokens()} fetchImpl={fetchImpl}>
        <MockDataProvider delayMs={0}>{children}</MockDataProvider>
      </SessionProvider>
    </MemoryRouter>
  );
}

interface Row {
  id: string;
}

function Probe({ id = "a", remote, mock, keepPrevious, isEmpty }: { id?: string; remote?: RemoteLoader<Row[]>; mock?: () => Row[]; keepPrevious?: boolean; isEmpty?: (rows: Row[]) => boolean }) {
  const resource: Resource<Row[]> = useResource(`rows:${id}`, mock ?? (() => [{ id: "mock" }]), isEmpty ?? ((rows) => rows.length === 0), { remote, keepPrevious });
  return (
    <div>
      <p data-testid="status">{resource.status}</p>
      <p data-testid="data">{resource.data?.map((r) => r.id).join(",") ?? ""}</p>
      <p data-testid="stale">{String(resource.stale)}</p>
      <p data-testid="error">{resource.error ? `${resource.error.code}/${resource.error.status}` : ""}</p>
      <p data-testid="preview">{resource.preview ?? ""}</p>
      <button type="button" onClick={resource.reload}>
        réessayer
      </button>
    </div>
  );
}
const status = () => screen.getByTestId("status").textContent;
const data = () => screen.getByTestId("data").textContent;

describe("lecture réelle (mode api)", () => {
  it("lit l'API sans passer par les données fictives ni attendre un délai simulé", async () => {
    const mock = vi.fn(() => [{ id: "mock" }]);
    const fetchImpl = vi.fn(async () => ok([{ id: "api-1" }, { id: "api-2" }]));
    const remote: RemoteLoader<Row[]> = async (api, signal) => (await api.get<Row[]>("/rows", { signal })).data;
    render(
      <Wrapper fetchImpl={fetchImpl as unknown as typeof fetch}>
        <Probe remote={remote} mock={mock} />
      </Wrapper>,
    );
    expect(status()).toBe("loading");
    await waitFor(() => expect(status()).toBe("ready"));
    expect(data()).toBe("api-1,api-2");
    expect(mock).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("résultat vide selon isEmpty : état « empty »", async () => {
    const remote: RemoteLoader<Row[]> = async () => [];
    render(
      <Wrapper fetchImpl={vi.fn() as unknown as typeof fetch}>
        <Probe remote={remote} />
      </Wrapper>,
    );
    await waitFor(() => expect(status()).toBe("empty"));
  });

  it("erreur de l'API : état « error » avec code et statut, « Réessayer » relance et réussit", async () => {
    let attempt = 0;
    const fetchImpl = vi.fn(async () => (attempt++ === 0 ? json(404, { success: false, error: { code: "EQUIPMENT_NOT_FOUND", message: "Équipement introuvable" } }) : ok([{ id: "ok" }])));
    const remote: RemoteLoader<Row[]> = async (api) => (await api.get<Row[]>("/rows")).data;
    render(
      <Wrapper fetchImpl={fetchImpl as unknown as typeof fetch}>
        <Probe remote={remote} />
      </Wrapper>,
    );
    await waitFor(() => expect(status()).toBe("error"));
    expect(screen.getByTestId("error")).toHaveTextContent("EQUIPMENT_NOT_FOUND/404");
    await userEvent.click(screen.getByRole("button", { name: "réessayer" }));
    await waitFor(() => expect(status()).toBe("ready"));
    expect(data()).toBe("ok");
  });

  it("serveur injoignable : erreur NETWORK_ERROR de statut 0", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const remote: RemoteLoader<Row[]> = async (api) => (await api.get<Row[]>("/rows")).data;
    render(
      <Wrapper fetchImpl={fetchImpl as unknown as typeof fetch}>
        <Probe remote={remote} />
      </Wrapper>,
    );
    await waitFor(() => expect(status()).toBe("error"));
    expect(screen.getByTestId("error")).toHaveTextContent("NETWORK_ERROR/0");
  });

  it("erreur inattendue du chargeur : INTERNAL_ERROR sans fuite de détail technique", async () => {
    const remote: RemoteLoader<Row[]> = async () => {
      throw new Error("détail technique secret");
    };
    render(
      <Wrapper fetchImpl={vi.fn() as unknown as typeof fetch}>
        <Probe remote={remote} />
      </Wrapper>,
    );
    await waitFor(() => expect(status()).toBe("error"));
    expect(screen.getByTestId("error")).toHaveTextContent("INTERNAL_ERROR/500");
    expect(document.body).not.toHaveTextContent("détail technique secret");
  });

  it("changement de clé : la requête précédente est annulée et sa réponse tardive est ignorée", async () => {
    const signals: Record<string, AbortSignal> = {};
    const releases: Record<string, () => void> = {};
    const remote: RemoteLoader<Row[]> = (_api, signal) => {
      // Le chargeur reçoit la clé via une fermeture sur l'identifiant courant du rendu (voir `remoteFor`).
      return new Promise((resolve) => {
        const id = currentId;
        signals[id] = signal;
        releases[id] = () => resolve([{ id: `donnees-${id}` }]);
      });
    };
    let currentId = "a";
    const remoteFor = (id: string): RemoteLoader<Row[]> => {
      currentId = id;
      return remote;
    };
    const { rerender } = render(
      <Wrapper fetchImpl={vi.fn() as unknown as typeof fetch}>
        <Probe id="a" remote={remoteFor("a")} />
      </Wrapper>,
    );
    await waitFor(() => expect(signals.a).toBeDefined());
    rerender(
      <Wrapper fetchImpl={vi.fn() as unknown as typeof fetch}>
        <Probe id="b" remote={remoteFor("b")} />
      </Wrapper>,
    );
    await waitFor(() => expect(signals.b).toBeDefined());
    expect(signals.a.aborted).toBe(true);
    expect(signals.b.aborted).toBe(false);
    await act(async () => releases.b());
    await waitFor(() => expect(data()).toBe("donnees-b"));
    // La réponse de « a » arrive après : elle ne remplace jamais le résultat récent.
    await act(async () => releases.a());
    expect(data()).toBe("donnees-b");
  });

  it("démontage : le signal est annulé et rien n'est écrit après coup", async () => {
    let captured!: AbortSignal;
    let release!: () => void;
    const remote: RemoteLoader<Row[]> = (_api, signal) => {
      captured = signal;
      return new Promise((resolve) => (release = () => resolve([{ id: "tard" }])));
    };
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { unmount } = render(
      <Wrapper fetchImpl={vi.fn() as unknown as typeof fetch}>
        <Probe remote={remote} />
      </Wrapper>,
    );
    await waitFor(() => expect(captured).toBeDefined());
    unmount();
    expect(captured.aborted).toBe(true);
    await act(async () => release());
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("une requête annulée (AbortError) ne devient jamais une erreur d'écran", async () => {
    let call = 0;
    const remote: RemoteLoader<Row[]> = async () => {
      if (call++ === 0) throw new DOMException("annulée", "AbortError");
      return [{ id: "apres" }];
    };
    render(
      <Wrapper fetchImpl={vi.fn() as unknown as typeof fetch}>
        <Probe remote={remote} />
      </Wrapper>,
    );
    await act(async () => undefined);
    expect(status()).toBe("loading");
    await userEvent.click(screen.getByRole("button", { name: "réessayer" }));
    await waitFor(() => expect(data()).toBe("apres"));
  });

  it("keepPrevious : pendant un rechargement, les anciennes données restent visibles et marquées périmées", async () => {
    const releases: Array<() => void> = [];
    const remote: RemoteLoader<Row[]> = (_api, _signal) =>
      new Promise((resolve) => {
        const n = releases.length;
        releases.push(() => resolve([{ id: `v${n}` }]));
      });
    render(
      <Wrapper fetchImpl={vi.fn() as unknown as typeof fetch}>
        <Probe remote={remote} keepPrevious />
      </Wrapper>,
    );
    await waitFor(() => expect(releases).toHaveLength(1));
    await act(async () => releases[0]());
    await waitFor(() => expect(data()).toBe("v0"));
    await userEvent.click(screen.getByRole("button", { name: "réessayer" }));
    await waitFor(() => expect(releases).toHaveLength(2));
    expect(status()).toBe("loading");
    expect(data()).toBe("v0");
    expect(screen.getByTestId("stale")).toHaveTextContent("true");
    await act(async () => releases[1]());
    await waitFor(() => expect(data()).toBe("v1"));
    expect(screen.getByTestId("stale")).toHaveTextContent("false");
  });

  it("les aperçus « ?etat=… » sont ignorés en lecture réelle (on montre ce que renvoie l'API)", async () => {
    const remote: RemoteLoader<Row[]> = async () => [{ id: "reel" }];
    render(
      <Wrapper path="/?etat=erreur" fetchImpl={vi.fn() as unknown as typeof fetch}>
        <Probe remote={remote} />
      </Wrapper>,
    );
    await waitFor(() => expect(status()).toBe("ready"));
    expect(data()).toBe("reel");
    expect(screen.getByTestId("preview")).toHaveTextContent("");
  });

  it("sans chargeur distant (écran pas encore branché), la ressource reste sur les données fictives", async () => {
    render(
      <Wrapper fetchImpl={vi.fn() as unknown as typeof fetch}>
        <Probe />
      </Wrapper>,
    );
    await waitFor(() => expect(status()).toBe("ready"));
    expect(data()).toBe("mock");
  });
});

describe("invalidation par clé", () => {
  it("relance les ressources dont la clé commence par le préfixe, pas les autres", async () => {
    let a = 0;
    let b = 0;
    const remoteA: RemoteLoader<Row[]> = async () => [{ id: `a${++a}` }];
    const remoteB: RemoteLoader<Row[]> = async () => [{ id: `b${++b}` }];
    function Two() {
      const first = useResource<Row[]>("equipments:{}", () => [], () => false, { remote: remoteA });
      const second = useResource<Row[]>("users:{}", () => [], () => false, { remote: remoteB });
      return (
        <div>
          <p data-testid="first">{first.data?.[0]?.id ?? ""}</p>
          <p data-testid="second">{second.data?.[0]?.id ?? ""}</p>
        </div>
      );
    }
    render(
      <Wrapper fetchImpl={vi.fn() as unknown as typeof fetch}>
        <Two />
      </Wrapper>,
    );
    await waitFor(() => expect(screen.getByTestId("first")).toHaveTextContent("a1"));
    await waitFor(() => expect(screen.getByTestId("second")).toHaveTextContent("b1"));
    act(() => invalidateResources("equipments"));
    await waitFor(() => expect(screen.getByTestId("first")).toHaveTextContent("a2"));
    expect(screen.getByTestId("second")).toHaveTextContent("b1");
    expect(b).toBe(1);
  });

  it("une ressource démontée n'est plus relancée", async () => {
    let calls = 0;
    const remote: RemoteLoader<Row[]> = async () => [{ id: `n${++calls}` }];
    const { unmount } = render(
      <Wrapper fetchImpl={vi.fn() as unknown as typeof fetch}>
        <Probe id="equipments:x" remote={remote} />
      </Wrapper>,
    );
    await waitFor(() => expect(calls).toBe(1));
    unmount();
    act(() => invalidateResources("equipments"));
    expect(calls).toBe(1);
  });
});
