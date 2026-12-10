import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConfigErrorScreen } from "./ConfigErrorScreen";

describe("écran de configuration invalide", () => {
  it("annonce l'erreur, titre de niveau 1, et indique où corriger", () => {
    render(<ConfigErrorScreen message="VITE_API_MODE=api exige VITE_API_URL (par exemple http://localhost:3000)." />);
    expect(screen.getByRole("heading", { level: 1, name: "Configuration de l'application invalide" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("VITE_API_MODE=api exige VITE_API_URL");
    expect(screen.getByText(/frontend\/\.env/)).toBeInTheDocument();
  });
});
