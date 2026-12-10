import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Textarea } from "./Textarea";

function Controlled({ max = 20, error }: { max?: number; error?: string }) {
  const [value, setValue] = useState("");
  return <Textarea label="Notes" value={value} onChange={(e) => setValue(e.target.value)} maxLength={max} error={error} hint="Facultatif." />;
}

describe("Textarea", () => {
  it("associe l'étiquette, l'aide et le compteur au champ", () => {
    render(<Controlled />);
    const field = screen.getByLabelText("Notes");
    const described = (field.getAttribute("aria-describedby") ?? "").split(" ");
    expect(described).toHaveLength(2);
    expect(screen.getByText("Facultatif.").id).toBe(described[0]);
    expect(screen.getByText("0 / 20").id).toBe(described[1]);
  });

  it("le compteur suit la saisie et reste discret loin de la limite (non annoncé)", async () => {
    render(<Controlled />);
    await userEvent.type(screen.getByLabelText("Notes"), "Bonjour");
    const counter = screen.getByText("7 / 20");
    expect(counter).toHaveAttribute("aria-live", "off");
  });

  it("près de la limite (90 %) : le compteur change de ton et est annoncé poliment", async () => {
    render(<Controlled />);
    await userEvent.type(screen.getByLabelText("Notes"), "x".repeat(18));
    const counter = screen.getByText("18 / 20");
    expect(counter).toHaveAttribute("aria-live", "polite");
    expect(counter).toHaveClass("text-warning");
  });

  it("au-delà de la limite : la saisie n'est pas tronquée en silence, le compteur passe en erreur", async () => {
    render(<Controlled />);
    await userEvent.type(screen.getByLabelText("Notes"), "y".repeat(25));
    expect(screen.getByLabelText("Notes")).toHaveValue("y".repeat(25));
    expect(screen.getByText("25 / 20")).toHaveClass("text-danger");
    expect(screen.getByLabelText("Notes")).not.toHaveAttribute("maxlength");
  });

  it("en erreur : message annoncé, champ invalide, bord rouge", () => {
    render(<Controlled error="Trop long." />);
    expect(screen.getByRole("alert")).toHaveTextContent("Trop long.");
    expect(screen.getByLabelText("Notes")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Notes")).toHaveClass("border-danger");
  });

  it("sans limite : pas de compteur", () => {
    render(<Textarea label="Libre" value="" onChange={() => {}} />);
    expect(screen.queryByText(/\/ /)).not.toBeInTheDocument();
  });

  it("redimensionnable verticalement uniquement et au moins 24 (96 px) de haut", () => {
    render(<Textarea label="Libre" value="" onChange={() => {}} />);
    expect(screen.getByLabelText("Libre")).toHaveClass("resize-y", "min-h-24");
  });
});
