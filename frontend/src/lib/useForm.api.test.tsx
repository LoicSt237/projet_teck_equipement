import { render, screen, waitFor } from "@testing-library/react";
import type { InputHTMLAttributes, Ref } from "react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/http";
import { createTokenStore } from "../api/tokens";
import { readConfig } from "../config/appConfig";
import { MockDataProvider } from "../data/providers";
import { SessionProvider, useApi } from "../session/SessionProvider";
import { apiErrorToSubmitResult } from "./apiForm";
import { useForm, type SubmitResult } from "./useForm";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const apiConfig = readConfig({ VITE_API_MODE: "api", VITE_API_URL: "http://api.test" });
const FIELDS = ["name", "serialNumber"] as const;
type K = (typeof FIELDS)[number];

/** Champ minimal : reçoit tout ce que renvoie `form.field()` par étalement (comme le composant Input des écrans). */
function TextField({ label, error, ...input }: { label: string; error?: string } & Omit<InputHTMLAttributes<HTMLInputElement>, "ref"> & { ref?: Ref<HTMLInputElement> }) {
  return (
    <>
      <label>
        {label}
        <input {...input} aria-invalid={Boolean(error)} />
      </label>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

function CreateForm({ onDone, path = "/" }: { onDone: (values: Record<K, string>) => void; path?: string }) {
  const api = useApi();
  const form = useForm<K>({
    fields: FIELDS,
    initial: { name: "", serialNumber: "" },
    validate: (v) => ({ ...(v.name.trim() ? {} : { name: "Nom requis" }), ...(v.serialNumber.trim() ? {} : { serialNumber: "Numéro de série requis" }) }),
    submit: async (values): Promise<SubmitResult<K>> => {
      try {
        await api!.post("/equipments", values);
        return { ok: true };
      } catch (error) {
        return apiErrorToSubmitResult<K>(error, {
          fields: FIELDS,
          codes: { EQUIPMENT_SERIAL_TAKEN: { field: "serialNumber", message: "Ce numéro de série existe déjà" }, LAST_ADMIN_PROTECTED: { title: "Dernier administrateur", detail: "Nommez-en un autre d'abord." } },
        });
      }
    },
    onSuccess: onDone,
  });
  void path;
  return (
    <form onSubmit={form.handleSubmit} noValidate>
      <TextField label="Nom" {...form.field("name")} />
      <TextField label="Numéro de série" {...form.field("serialNumber")} />
      {form.formError && <p role="alert">{`${form.formError.title} — ${form.formError.detail ?? ""}`}</p>}
      <button type="submit" disabled={form.submitting}>
        Enregistrer
      </button>
    </form>
  );
}

function renderForm(fetchImpl: typeof fetch, onDone = vi.fn(), delayMs = 5000) {
  render(
    <MemoryRouter>
      <SessionProvider config={apiConfig} tokens={createTokenStore(null)} fetchImpl={fetchImpl}>
        <MockDataProvider delayMs={delayMs}>
          <CreateForm onDone={onDone} />
        </MockDataProvider>
      </SessionProvider>
    </MemoryRouter>,
  );
  return onDone;
}
async function fill(name = "Portable", serial = "SN-1") {
  await userEvent.type(screen.getByLabelText("Nom"), name);
  await userEvent.type(screen.getByLabelText("Numéro de série"), serial);
}

describe("useForm en mode api", () => {
  it("envoie la requête réelle sans attendre le délai simulé des maquettes, puis appelle onSuccess", async () => {
    const fetchImpl = vi.fn(async () => json(201, { success: true, data: { id: "1" } }));
    const onDone = renderForm(fetchImpl as unknown as typeof fetch, vi.fn(), 60_000);
    await fill();
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ name: "Portable", serialNumber: "SN-1" }));
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("double clic sur Enregistrer : une seule requête, bouton inactif pendant l'envoi", async () => {
    let release!: () => void;
    const fetchImpl = vi.fn(() => new Promise<Response>((resolve) => (release = () => resolve(json(201, { success: true, data: {} })))));
    const onDone = renderForm(fetchImpl as unknown as typeof fetch);
    await fill();
    const button = screen.getByRole("button", { name: "Enregistrer" });
    await userEvent.dblClick(button);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    release();
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it("validation locale d'abord : aucun envoi tant qu'un champ est invalide, focus sur le premier", async () => {
    const fetchImpl = vi.fn();
    renderForm(fetchImpl as unknown as typeof fetch);
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Nom")).toHaveFocus();
  });

  it("400 de l'API : le message apparaît sous le bon champ et ce champ reçoit le focus", async () => {
    const fetchImpl = vi.fn(async () =>
      json(400, { success: false, error: { code: "VALIDATION_ERROR", message: "Données invalides", details: [{ field: "body.serialNumber", message: "Numéro de série trop long" }] } }),
    );
    renderForm(fetchImpl as unknown as typeof fetch);
    await fill();
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Numéro de série trop long")).toBeInTheDocument();
    expect(screen.getByLabelText("Numéro de série")).toHaveFocus();
    expect(screen.getByLabelText("Numéro de série")).toHaveAttribute("aria-invalid", "true");
  });

  it("corriger le champ efface l'erreur du serveur qui le concernait", async () => {
    const fetchImpl = vi.fn(async () => json(409, { success: false, error: { code: "EQUIPMENT_SERIAL_TAKEN", message: "pris" } }));
    renderForm(fetchImpl as unknown as typeof fetch);
    await fill();
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("Ce numéro de série existe déjà")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Numéro de série"), "2");
    expect(screen.queryByText("Ce numéro de série existe déjà")).not.toBeInTheDocument();
  });

  it("règle métier générale (409) : message dans le formulaire, saisie conservée", async () => {
    const fetchImpl = vi.fn(async () => json(409, { success: false, error: { code: "LAST_ADMIN_PROTECTED", message: "x" } }));
    renderForm(fetchImpl as unknown as typeof fetch);
    await fill("Portable Dell", "SN-9");
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText(/Dernier administrateur — Nommez-en un autre/)).toBeInTheDocument();
    expect(screen.getByLabelText("Nom")).toHaveValue("Portable Dell");
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeEnabled();
  });

  it("panne réseau : message dédié, formulaire de nouveau utilisable, réessai possible", async () => {
    let attempt = 0;
    const fetchImpl = vi.fn(async () => {
      if (attempt++ === 0) throw new TypeError("Failed to fetch");
      return json(201, { success: true, data: {} });
    });
    const onDone = renderForm(fetchImpl as unknown as typeof fetch);
    await fill();
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText(/Serveur injoignable/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Serveur injoignable/)).not.toBeInTheDocument();
  });

  it("un envoi qui lève au lieu de renvoyer un résultat ne bloque pas le formulaire", async () => {
    function Throwing() {
      const form = useForm<"a">({
        fields: ["a"],
        initial: { a: "x" },
        validate: () => ({}),
        submit: async () => {
          throw new ApiError("BOOM", 500, "boom");
        },
        onSuccess: () => undefined,
      });
      return (
        <form onSubmit={form.handleSubmit}>
          {form.formError && <p role="alert">{form.formError.title}</p>}
          <button type="submit" disabled={form.submitting}>
            Envoyer
          </button>
        </form>
      );
    }
    render(
      <MemoryRouter>
        <SessionProvider config={apiConfig} tokens={createTokenStore(null)}>
          <MockDataProvider delayMs={0}>
            <Throwing />
          </MockDataProvider>
        </SessionProvider>
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Une erreur est survenue");
    expect(screen.getByRole("button", { name: "Envoyer" })).toBeEnabled();
  });
});
