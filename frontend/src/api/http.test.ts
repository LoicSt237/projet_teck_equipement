import { describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError, buildQueryString, createHttpClient } from "./http";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function client(fetchImpl: typeof fetch, token: string | null = "jeton-acces") {
  return createHttpClient({ baseUrl: "http://api.test", getAccessToken: () => token, fetchImpl });
}
const calls = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls as Array<[string, RequestInit]>;

describe("construction de la requête", () => {
  it("ajoute le jeton d'accès et l'adresse de base", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { success: true, data: [] }));
    await client(fetchImpl as unknown as typeof fetch).get("/equipments");
    const [url, init] = calls(fetchImpl)[0];
    expect(url).toBe("http://api.test/equipments");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer jeton-acces");
    expect(init.method).toBe("GET");
  });

  it("n'envoie aucun jeton quand personne n'est connecté ou pour une route publique", async () => {
    const fetchImpl = vi.fn().mockImplementation(async () => json(200, { success: true, data: {} }));
    await client(fetchImpl as unknown as typeof fetch, null).get("/equipments");
    await client(fetchImpl as unknown as typeof fetch).post("/auth/login", { email: "a@b.c" }, { auth: false });
    for (const [, init] of calls(fetchImpl)) expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("sérialise le corps en JSON avec l'en-tête adapté", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(201, { success: true, data: { id: "1" } }));
    await client(fetchImpl as unknown as typeof fetch).post("/equipments", { name: "Portable" });
    const [, init] = calls(fetchImpl)[0];
    expect(init.body).toBe('{"name":"Portable"}');
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
  });

  it("envoie un formulaire multipart tel quel, sans forcer l'en-tête de contenu", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(201, { success: true, data: { created: 1 } }));
    const form = new FormData();
    form.append("file", new File(["a,b"], "parc.csv", { type: "text/csv" }));
    form.append("mapping", "{}");
    await client(fetchImpl as unknown as typeof fetch).post("/equipments/import", form);
    const [, init] = calls(fetchImpl)[0];
    expect(init.body).toBe(form);
    expect((init.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
  });

  it("n'ajoute pas d'en-tête de contenu sans corps", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { success: true, data: {} }));
    await client(fetchImpl as unknown as typeof fetch).get("/users/me");
    expect((calls(fetchImpl)[0][1].headers as Record<string, string>)["Content-Type"]).toBeUndefined();
  });

  it("transmet le signal d'annulation", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { success: true, data: {} }));
    const controller = new AbortController();
    await client(fetchImpl as unknown as typeof fetch).get("/equipments", { signal: controller.signal });
    expect(calls(fetchImpl)[0][1].signal).toBe(controller.signal);
  });

  it("les méthodes patch, put et delete emploient le bon verbe", async () => {
    const fetchImpl = vi.fn().mockImplementation(async () => json(200, { success: true, data: {} }));
    const http = client(fetchImpl as unknown as typeof fetch);
    await http.patch("/a", {});
    await http.put("/b", {});
    await http.delete("/c");
    expect(calls(fetchImpl).map(([, init]) => init.method)).toEqual(["PATCH", "PUT", "DELETE"]);
  });
});

describe("paramètres de requête", () => {
  it("ignore les valeurs vides, nulles et indéfinies", () => {
    expect(buildQueryString({ search: "", status: undefined, categoryId: null, page: 2, limit: 20 })).toBe("?page=2&limit=20");
  });
  it("garde les zéros et les booléens faux", () => {
    expect(buildQueryString({ page: 0, isActive: false })).toBe("?page=0&isActive=false");
  });
  it("encode les caractères spéciaux", () => {
    expect(buildQueryString({ search: "écran & câble" })).toBe("?search=%C3%A9cran+%26+c%C3%A2ble");
  });
  it("renvoie une chaîne vide sans paramètre", () => {
    expect(buildQueryString(undefined)).toBe("");
    expect(buildQueryString({ a: undefined })).toBe("");
  });
  it("les paramètres sont ajoutés à l'adresse", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { success: true, data: [] }));
    await client(fetchImpl as unknown as typeof fetch).get("/equipments", { query: { search: "dell", page: 3, status: "" } });
    expect(calls(fetchImpl)[0][0]).toBe("http://api.test/equipments?search=dell&page=3");
  });
});

describe("lecture de l'enveloppe", () => {
  it("renvoie data et meta d'une liste paginée", async () => {
    const meta = { page: 1, limit: 20, total: 41, totalPages: 3 };
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { success: true, data: [{ id: "1" }], meta }));
    const result = await client(fetchImpl as unknown as typeof fetch).get<Array<{ id: string }>>("/equipments");
    expect(result.data).toEqual([{ id: "1" }]);
    expect(result.meta).toEqual(meta);
  });

  it("une ressource unique n'a pas de meta", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { success: true, data: { id: "1" } }));
    expect((await client(fetchImpl as unknown as typeof fetch).get("/equipments/1")).meta).toBeUndefined();
  });
});

describe("erreurs du serveur", () => {
  async function failure(response: Response): Promise<ApiError> {
    const fetchImpl = vi.fn().mockResolvedValue(response);
    try {
      await client(fetchImpl as unknown as typeof fetch).delete("/equipments/1");
    } catch (error) {
      return error as ApiError;
    }
    throw new Error("aurait dû échouer");
  }

  it("409 avec code métier : code, statut et message de l'API", async () => {
    const error = await failure(json(409, { success: false, error: { code: "EQUIPMENT_HAS_ACTIVE_ASSIGNMENT", message: "Équipement affecté" } }));
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: "EQUIPMENT_HAS_ACTIVE_ASSIGNMENT", status: 409, message: "Équipement affecté" });
  });

  it("400 de validation : détails par champ exposés", async () => {
    const details = [{ field: "body.serialNumber", message: "Déjà utilisé" }, { field: "body.name", message: "Nom requis" }];
    const error = await failure(json(400, { success: false, error: { code: "VALIDATION_ERROR", message: "Données invalides", details } }));
    expect(error.fieldIssues).toEqual(details);
  });

  it("fieldIssues est vide quand les détails n'ont pas la forme attendue", async () => {
    const error = await failure(json(409, { success: false, error: { code: "X", message: "m", details: { autre: 1 } } }));
    expect(error.fieldIssues).toEqual([]);
    const withJunk = await failure(json(400, { success: false, error: { code: "X", message: "m", details: [{ field: 1 }, null, { field: "a", message: "ok" }] } }));
    expect(withJunk.fieldIssues).toEqual([{ field: "a", message: "ok" }]);
  });

  it("401 : statut conservé pour le rafraîchissement du jeton", async () => {
    const error = await failure(json(401, { success: false, error: { code: "UNAUTHORIZED", message: "Authentification requise" } }));
    expect(error.status).toBe(401);
  });

  it("500 sans corps JSON (page d'erreur d'un proxy) : erreur générique, pas de texte brut affiché", async () => {
    const error = await failure(new Response("<html>Bad gateway</html>", { status: 502 }));
    expect(error).toMatchObject({ code: "INVALID_RESPONSE", status: 502 });
    expect(error.message).not.toContain("html");
  });

  it("200 avec un corps illisible : réponse inattendue", async () => {
    const error = await failure(new Response("pas du json", { status: 200 }));
    expect(error).toMatchObject({ code: "INVALID_RESPONSE", status: 200 });
  });

  it("erreur sans enveloppe d'erreur : code inconnu mais statut conservé", async () => {
    const error = await failure(json(500, {}));
    expect(error).toMatchObject({ code: "UNKNOWN_ERROR", status: 500 });
  });

  it("success=false avec un statut 200 est traité comme une erreur", async () => {
    const error = await failure(json(200, { success: false, error: { code: "ODD", message: "Étrange" } }));
    expect(error.code).toBe("ODD");
  });
});

describe("pannes réseau et annulation", () => {
  it("serveur injoignable : NetworkError, distincte d'une réponse du serveur", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const error = await client(fetchImpl as unknown as typeof fetch).get("/equipments").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NetworkError);
    expect(error).not.toBeInstanceOf(ApiError);
    expect((error as Error).message).toMatch(/injoignable/);
  });

  it("requête annulée : l'AbortError remonte telle quelle, jamais déguisée en panne réseau", async () => {
    const abort = new DOMException("annulée", "AbortError");
    const fetchImpl = vi.fn().mockRejectedValue(abort);
    const error = await client(fetchImpl as unknown as typeof fetch).get("/equipments").catch((e: unknown) => e);
    expect(error).toBe(abort);
  });

  it("annulation pendant la lecture du corps : AbortError aussi", async () => {
    const abort = new DOMException("annulée", "AbortError");
    const response = { ok: true, status: 200, json: () => Promise.reject(abort) } as unknown as Response;
    const fetchImpl = vi.fn().mockResolvedValue(response);
    const error = await client(fetchImpl as unknown as typeof fetch).get("/equipments").catch((e: unknown) => e);
    expect(error).toBe(abort);
  });
});

describe("téléchargement de fichier", () => {
  const file = (headers: Record<string, string> = {}) => new Response("Nom;Numéro\nPortable;SN-1\n", { status: 200, headers: { "Content-Type": "text/csv", ...headers } });

  it("renvoie le contenu, le nom proposé par le serveur et le nombre de lignes", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(file({ "Content-Disposition": 'attachment; filename="equipements-2026-11-09.csv"', "X-Total-Count": "41" }));
    const result = await client(fetchImpl as unknown as typeof fetch).download("/equipments/export", { query: { format: "csv", search: "" } });
    expect(await result.blob.text()).toContain("SN-1");
    expect(result.filename).toBe("equipements-2026-11-09.csv");
    expect(result.count).toBe(41);
    const [url, init] = calls(fetchImpl)[0];
    expect(url).toBe("http://api.test/equipments/export?format=csv");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer jeton-acces");
  });

  it("en-têtes absents (non exposés par CORS) : nom et total inconnus, le contenu est quand même reçu", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(file());
    const result = await client(fetchImpl as unknown as typeof fetch).download("/equipments/export");
    expect(result.filename).toBeNull();
    expect(result.count).toBeNull();
    expect(await result.blob.text()).toContain("Portable");
  });

  it("erreur de l'API : ApiError avec son code, pas un fichier", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(403, { success: false, error: { code: "FORBIDDEN", message: "Accès refusé" } }));
    await expect(client(fetchImpl as unknown as typeof fetch).download("/equipments/export")).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
  });

  it("serveur injoignable : NetworkError", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(client(fetchImpl as unknown as typeof fetch).download("/equipments/export")).rejects.toBeInstanceOf(NetworkError);
  });
});
