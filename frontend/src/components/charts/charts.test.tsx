import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BarList } from "./BarList";
import { DonutChart } from "./DonutChart";
import { TrendChart } from "./TrendChart";
import { SERIES } from "./palette";

describe("palette de séries", () => {
  it("utilise exclusivement les jetons de série (aucune couleur littérale) et propose au moins 5 séries distinctes", () => {
    expect(new Set(SERIES.map((s) => s.fill)).size).toBeGreaterThanOrEqual(5);
    for (const s of SERIES) expect(`${s.fill}${s.stroke}${s.svgFill}`).not.toMatch(/#|rgb\(/);
  });
});

describe("BarList", () => {
  it("affiche libellé et valeur en texte pour chaque barre", () => {
    render(<BarList data={[{ label: "Informatique", value: 120 }, { label: "Mobilier", value: 45 }]} />);
    expect(screen.getByText("Informatique")).toBeInTheDocument();
    expect(screen.getByText("120")).toBeInTheDocument();
    const meter = screen.getByRole("meter", { name: "Mobilier" });
    expect(meter).toHaveAttribute("aria-valuenow", "45");
    expect(meter).toHaveAttribute("aria-valuemax", "120");
  });

  it("gère une liste vide sans erreur", () => {
    const { container } = render(<BarList data={[]} />);
    expect(container.querySelectorAll("li")).toHaveLength(0);
  });
});

describe("DonutChart", () => {
  const data = [
    { label: "Disponible", value: 60 },
    { label: "Affecté", value: 30 },
    { label: "En maintenance", value: 10 },
  ];

  it("décrit la répartition dans un nom accessible et une légende textuelle avec pourcentages", () => {
    render(<DonutChart data={data} centerLabel="équipements" />);
    expect(screen.getByRole("img", { name: /Disponible : 60, Affecté : 30, En maintenance : 10/ })).toBeInTheDocument();
    expect(screen.getByText("100")).toBeInTheDocument();
    expect(screen.getByText(/60 %/)).toBeInTheDocument();
    expect(screen.getByText(/10 %/)).toBeInTheDocument();
  });

  it("la légende passe sous l'anneau et ne coupe jamais un libellé (« En maintenance » reste lisible dans une colonne étroite)", () => {
    const { container } = render(<DonutChart data={data} centerLabel="équipements" />);
    expect(container.firstElementChild).toHaveClass("flex-col");
    expect(container.firstElementChild!.className).not.toMatch(/sm:flex-row/);
    const label = screen.getByText("En maintenance");
    expect(label.className).not.toMatch(/truncate/);
    expect(label).toHaveClass("break-words");
  });

  it("total à zéro : pas de segment ni de division par zéro", () => {
    const { container } = render(<DonutChart data={[{ label: "Vide", value: 0 }]} centerLabel="équipements" />);
    expect(container.textContent).not.toMatch(/NaN|Infinity/);
  });
});

describe("TrendChart", () => {
  const data = [
    { label: "Jan", value: 10 },
    { label: "Fév", value: 25 },
    { label: "Mar", value: 18 },
  ];

  it("fournit un nom accessible et un tableau de données équivalent", () => {
    render(<TrendChart data={data} title="Affectations par mois" />);
    expect(screen.getByRole("img", { name: "Affectations par mois" })).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Affectations par mois" });
    expect(within(table).getAllByRole("row")).toHaveLength(4);
  });

  it("n'affiche rien pour une série vide et supporte un seul point", () => {
    const { container, rerender } = render(<TrendChart data={[]} title="Vide" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<TrendChart data={[{ label: "Jan", value: 5 }]} title="Un point" />);
    expect(container.innerHTML).not.toMatch(/NaN/);
  });
});
