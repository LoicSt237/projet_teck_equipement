import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Badge, StatusBadge, type EquipmentStatus } from "./Badge";
import { DataTable, type Column } from "./Table";
import { EmptyState, ErrorState } from "./States";
import { LoadingRegion, Skeleton } from "./Skeleton";
import { Pagination } from "./Pagination";
import { Tabs } from "./Tabs";
import { Card } from "./Card";
import { Button } from "./Button";

describe("StatusBadge", () => {
  const all: EquipmentStatus[] = ["available", "assigned", "maintenance", "lost", "retired", "incomplete"];

  it.each(all)("le statut %s porte un libellé textuel ET une icône (pas seulement une couleur)", (status) => {
    const { container } = render(<StatusBadge status={status} />);
    const badge = container.firstElementChild as HTMLElement;
    expect(badge.textContent?.trim().length).toBeGreaterThan(0);
    expect(badge.querySelector("svg")).not.toBeNull();
  });

  it("affiche les libellés français attendus", () => {
    render(<StatusBadge status="maintenance" />);
    expect(screen.getByText("En maintenance")).toBeInTheDocument();
  });

  it("Badge générique : rend le texte donné", () => {
    render(<Badge tone="danger">Critique</Badge>);
    expect(screen.getByText("Critique")).toBeInTheDocument();
  });
});

describe("Card", () => {
  it("carte interactive : rend ses enfants", () => {
    render(<Card interactive>Contenu</Card>);
    expect(screen.getByText("Contenu")).toBeInTheDocument();
  });
});

interface Row {
  id: string;
  name: string;
  serial: string;
}
const rows: Row[] = [
  { id: "1", name: "Portable Dell", serial: "SN-0001" },
  { id: "2", name: "Écran HP", serial: "SN-0002" },
];
const columns: Column<Row>[] = [
  { key: "name", header: "Nom", cell: (r) => r.name },
  { key: "serial", header: "Série", cell: (r) => r.serial, mono: true },
];

describe("DataTable", () => {
  it("rend un tableau accessible avec légende, en-têtes et lignes", () => {
    render(<DataTable caption="Équipements" columns={columns} rows={rows} rowKey={(r) => r.id} />);
    expect(screen.getByRole("table", { name: "Équipements" })).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Nom", "Série"]);
    expect(screen.getAllByRole("row")).toHaveLength(3); // en-tête + 2 lignes
  });

  it("répète l'en-tête de colonne devant chaque valeur (variante carte sur mobile)", () => {
    render(<DataTable caption="Équipements" columns={columns} rows={rows} rowKey={(r) => r.id} />);
    const cell = screen.getByText("SN-0001").closest("td")!;
    expect(cell).toHaveAttribute("data-label", "Série");
  });

  it("les identifiants techniques utilisent la police à chasse fixe, au rôle « identifier », sans transformation de casse", () => {
    render(<DataTable caption="Équipements" columns={columns} rows={rows} rowKey={(r) => r.id} />);
    const cell = screen.getByText("SN-0001").closest("td")!;
    expect(cell).toHaveClass("font-mono", "text-identifier");
    expect(cell).not.toHaveClass("uppercase");
  });

  it("une colonne alignée à droite (valeurs, montants) utilise des chiffres tabulaires", () => {
    render(
      <DataTable
        caption="Valeurs"
        rowKey={(r) => r.id}
        rows={rows}
        columns={[...columns, { key: "val", header: "Valeur", cell: () => "1 200 000 FCFA", align: "right" }]}
      />,
    );
    expect(screen.getAllByText("1 200 000 FCFA")[0].closest("td")).toHaveClass("tabular-nums");
  });

  describe("ligne ouvrable", () => {
    const setup = () => {
      const onRowClick = vi.fn();
      render(<DataTable caption="Équipements" columns={columns} rows={rows} rowKey={(r) => r.id} onRowClick={onRowClick} />);
      return onRowClick;
    };

    it("expose un vrai bouton nommé par la première colonne (pas une ligne focalisable muette)", () => {
      setup();
      expect(screen.getByRole("button", { name: "Portable Dell" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Écran HP" })).toBeInTheDocument();
      for (const row of screen.getAllByRole("row")) expect(row).not.toHaveAttribute("tabindex");
    });

    it("s'active au clavier avec Entrée ET avec Espace, une seule fois", async () => {
      const onRowClick = setup();
      await userEvent.tab();
      expect(screen.getByRole("button", { name: "Portable Dell" })).toHaveFocus();
      await userEvent.keyboard("{Enter}");
      expect(onRowClick).toHaveBeenCalledTimes(1);
      await userEvent.keyboard(" ");
      expect(onRowClick).toHaveBeenCalledTimes(2);
      expect(onRowClick).toHaveBeenLastCalledWith(rows[0]);
    });

    it("un clic de souris sur la ligne ouvre l'élément, sans double déclenchement via le bouton", async () => {
      const onRowClick = setup();
      await userEvent.click(screen.getByText("SN-0002"));
      expect(onRowClick).toHaveBeenCalledTimes(1);
      expect(onRowClick).toHaveBeenCalledWith(rows[1]);
      await userEvent.click(screen.getByRole("button", { name: "Portable Dell" }));
      expect(onRowClick).toHaveBeenCalledTimes(2);
    });

    it("l'anneau de focus du bouton reste à l'intérieur du conteneur (décalage négatif)", () => {
      setup();
      expect(screen.getByRole("button", { name: "Portable Dell" })).toHaveClass("focus-visible:outline-offset-[-2px]");
    });

    it("un contrôle imbriqué dans une autre cellule n'ouvre pas la ligne", async () => {
      const onRowClick = vi.fn();
      const onInner = vi.fn();
      render(
        <DataTable
          caption="Équipements"
          rowKey={(r) => r.id}
          rows={rows}
          onRowClick={onRowClick}
          columns={[
            ...columns,
            { key: "act", header: "Actions", cell: () => <button onClick={onInner}>Menu</button> },
          ]}
        />,
      );
      await userEvent.click(screen.getAllByRole("button", { name: "Menu" })[0]);
      expect(onInner).toHaveBeenCalledTimes(1);
      expect(onRowClick).not.toHaveBeenCalled();
    });

    it("sans onRowClick, aucun bouton n'est ajouté", () => {
      render(<DataTable caption="Équipements" columns={columns} rows={rows} rowKey={(r) => r.id} />);
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });
  });

  describe("sélection de lignes", () => {
    const setup = (initial: string[] = []) => {
      const onToggle = vi.fn();
      const utils = render(
        <DataTable
          caption="Équipements"
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          selection={{ selected: new Set(initial), onToggle, label: (r) => `Sélectionner ${r.name}` }}
        />,
      );
      return { onToggle, ...utils };
    };

    it("ajoute une colonne « Sélection » (libellé masqué) et une case nommée par ligne", () => {
      setup();
      expect(screen.getByRole("columnheader", { name: "Sélection" })).toBeInTheDocument();
      expect(screen.getByRole("checkbox", { name: "Sélectionner Portable Dell" })).toBeInTheDocument();
      expect(screen.getByRole("checkbox", { name: "Sélectionner Écran HP" })).toBeInTheDocument();
    });

    it("cocher appelle onToggle avec la clé de la ligne ; l'état vient des props", async () => {
      const { onToggle } = setup(["2"]);
      expect((screen.getByRole("checkbox", { name: "Sélectionner Écran HP" }) as HTMLInputElement).checked).toBe(true);
      expect((screen.getByRole("checkbox", { name: "Sélectionner Portable Dell" }) as HTMLInputElement).checked).toBe(false);
      await userEvent.click(screen.getByRole("checkbox", { name: "Sélectionner Portable Dell" }));
      expect(onToggle).toHaveBeenCalledWith("1");
    });

    it("une ligne cochée est marquée (aria-selected) et teintée ; les autres ne le sont pas", () => {
      setup(["1"]);
      const [, first, second] = screen.getAllByRole("row");
      expect(first).toHaveAttribute("aria-selected", "true");
      expect(first).toHaveClass("bg-primary-soft/10");
      expect(second).toHaveAttribute("aria-selected", "false");
    });

    it("avec sélection, le titre d'une carte mobile garde de la place pour la case (pas de chevauchement)", () => {
      setup();
      expect(screen.getByText("Portable Dell").closest("td")).toHaveClass("max-sm:pr-11");
    });

    it("sans sélection, le titre n'a pas ce retrait", () => {
      render(<DataTable caption="Équipements" columns={columns} rows={rows} rowKey={(r) => r.id} />);
      expect(screen.getByText("Portable Dell").closest("td")!.className).not.toMatch(/max-sm:pr-11/);
    });

    it("sans sélection : ni colonne ni attribut aria-selected", () => {
      render(<DataTable caption="Équipements" columns={columns} rows={rows} rowKey={(r) => r.id} />);
      expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
      expect(screen.getAllByRole("row")[1]).not.toHaveAttribute("aria-selected");
    });

    it("cocher une case n'ouvre pas la ligne (clic sur un contrôle imbriqué)", async () => {
      const onRowClick = vi.fn();
      render(
        <DataTable
          caption="Équipements"
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={onRowClick}
          selection={{ selected: new Set(), onToggle: () => {}, label: (r) => `Sélectionner ${r.name}` }}
        />,
      );
      await userEvent.click(screen.getByRole("checkbox", { name: "Sélectionner Portable Dell" }));
      expect(onRowClick).not.toHaveBeenCalled();
    });

    it("la première colonne de données reste le titre : le bouton d'ouverture n'est pas la case", () => {
      render(
        <DataTable
          caption="Équipements"
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={() => {}}
          selection={{ selected: new Set(), onToggle: () => {}, label: (r) => `Sélectionner ${r.name}` }}
        />,
      );
      expect(screen.getByRole("button", { name: "Portable Dell" })).toBeInTheDocument();
    });

    it("carte mobile : la case se place en haut à droite de la carte (ligne positionnée), cellule normale dès 640 px", () => {
      setup();
      const row = screen.getAllByRole("row")[1];
      expect(row).toHaveClass("max-sm:relative");
      const cell = screen.getByRole("checkbox", { name: "Sélectionner Portable Dell" }).closest("td")!;
      expect(cell).toHaveClass("max-sm:absolute", "sm:table-cell");
    });
  });

  describe("classes propres à une colonne", () => {
    it("s'appliquent à l'en-tête ET aux cellules (largeur minimale partagée)", () => {
      render(
        <DataTable
          caption="Équipements"
          rowKey={(r) => r.id}
          rows={rows}
          columns={[{ key: "name", header: "Nom", cell: (r) => r.name, className: "sm:min-w-[15rem]" }, ...columns.slice(1)]}
        />,
      );
      expect(screen.getByRole("columnheader", { name: "Nom" })).toHaveClass("sm:min-w-[15rem]");
      expect(screen.getByText("Portable Dell").closest("td")).toHaveClass("sm:min-w-[15rem]");
    });
  });

  describe("variante carte et cas limites", () => {
    it("la première colonne sert de titre : pas de libellé répété ; les autres gardent le leur", () => {
      render(<DataTable caption="Équipements" columns={columns} rows={rows} rowKey={(r) => r.id} />);
      const titleCell = screen.getByText("Portable Dell").closest("td")!;
      expect(titleCell.className).not.toMatch(/before:content-\[attr/);
      expect(titleCell).toHaveClass("max-sm:font-semibold");
      expect(screen.getByText("SN-0001").closest("td")!.className).toMatch(/before:content-\[attr\(data-label\)\]/);
    });

    it("une colonne secondaire est masquée dans la variante carte seulement (alignée sur le seuil de 640 px)", () => {
      render(
        <DataTable
          caption="Équipements"
          rowKey={(r) => r.id}
          rows={rows}
          columns={[...columns, { key: "dept", header: "Département", cell: () => "Informatique", hideOnMobile: true }]}
        />,
      );
      expect(screen.getAllByText("Informatique")[0].closest("td")).toHaveClass("max-sm:hidden");
      expect(screen.getByText("Département")).toHaveClass("max-sm:hidden");
      expect(screen.getByText("Département").className).not.toMatch(/md:/);
    });

    it("colonne réservée au grand bureau : masquée en tableau compact (640–1279 px) mais visible dans les cartes mobiles", () => {
      render(
        <DataTable
          caption="Équipements"
          rowKey={(r) => r.id}
          rows={rows}
          columns={[...columns, { key: "dept", header: "Département", cell: () => "Informatique", hideOnTablet: true }]}
        />,
      );
      const cell = screen.getAllByText("Informatique")[0].closest("td")!;
      expect(cell).toHaveClass("sm:max-xl:hidden");
      expect(cell).not.toHaveClass("max-sm:hidden");
      expect(screen.getByText("Département")).toHaveClass("sm:max-xl:hidden");
    });

    it("le bouton de titre garde une cible tactile de 44 px sur tout appareil à pointeur grossier, tablettes comprises", () => {
      render(<DataTable caption="Équipements" columns={columns} rows={rows} rowKey={(r) => r.id} onRowClick={() => {}} />);
      expect(screen.getByRole("button", { name: "Portable Dell" })).toHaveClass("coarse:min-h-touch");
    });

    describe("conteneur défilant", () => {
      const original = { sw: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollWidth"), cw: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth") };
      const setWidths = (scrollWidth: number, clientWidth: number) => {
        Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get: () => scrollWidth });
        Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => clientWidth });
      };
      afterEach(() => {
        if (original.sw) Object.defineProperty(HTMLElement.prototype, "scrollWidth", original.sw);
        else delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
        if (original.cw) Object.defineProperty(HTMLElement.prototype, "clientWidth", original.cw);
        else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
      });

      it("quand le contenu dépasse : région nommée et atteignable au clavier pour pouvoir défiler", () => {
        setWidths(900, 400);
        render(<DataTable caption="Équipements" columns={columns} rows={rows} rowKey={(r) => r.id} />);
        const region = screen.getByRole("region", { name: "Équipements" });
        expect(region).toHaveAttribute("tabindex", "0");
      });

      it("quand tout tient : aucun arrêt de tabulation superflu", () => {
        setWidths(400, 400);
        render(<DataTable caption="Équipements" columns={columns} rows={rows} rowKey={(r) => r.id} />);
        expect(screen.queryByRole("region")).not.toBeInTheDocument();
      });
    });

    it("texte très long ou insécable : il peut se couper et le conteneur défile au lieu de rogner", () => {
      const long = { id: "9", name: "x".repeat(300), serial: "SN-9" };
      const { container } = render(<DataTable caption="Équipements" columns={columns} rows={[long]} rowKey={(r) => r.id} />);
      expect(screen.getByText(long.name)).toHaveClass("break-words", "min-w-0");
      expect(container.firstElementChild).toHaveClass("overflow-x-auto");
      expect(container.firstElementChild).not.toHaveClass("overflow-hidden");
    });

    it("colonne alignée à droite : en-tête et cellule alignés", () => {
      render(
        <DataTable
          caption="Valeurs"
          rowKey={(r) => r.id}
          rows={rows}
          columns={[...columns, { key: "val", header: "Valeur", cell: () => "1 200 000 FCFA", align: "right" }]}
        />,
      );
      expect(screen.getByText("Valeur")).toHaveClass("text-right");
      expect(screen.getAllByText("1 200 000 FCFA")[0].closest("td")).toHaveClass("sm:text-right");
    });

    it("sans ligne : affiche l'état vide fourni à la place du tableau", () => {
      render(
        <DataTable
          caption="Équipements"
          columns={columns}
          rows={[]}
          rowKey={(r: Row) => r.id}
          emptyState={<EmptyState title="Aucun équipement" description="Ajoutez le premier." />}
        />,
      );
      expect(screen.getByRole("heading", { name: "Aucun équipement" })).toBeInTheDocument();
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
    });
  });
});

describe("états vide, erreur et chargement", () => {
  it("EmptyState : explique et propose une action", () => {
    render(<EmptyState title="Aucun équipement" description="Ajoutez le premier." action={<Button>Créer</Button>} />);
    expect(screen.getByRole("heading", { name: "Aucun équipement" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Créer" })).toBeInTheDocument();
  });

  it("ErrorState : annonce l'erreur et permet de réessayer", async () => {
    const onRetry = vi.fn();
    render(<ErrorState onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("LoadingRegion : annonce le chargement une seule fois et masque les squelettes", () => {
    render(
      <LoadingRegion>
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-20" />
      </LoadingRegion>,
    );
    const region = screen.getByRole("status");
    expect(within(region).getByText("Chargement en cours")).toBeInTheDocument();
    expect(region).toHaveAttribute("aria-busy", "true");
  });
});

describe("Pagination", () => {
  it("désactive Précédent sur la première page et Suivant sur la dernière", () => {
    const { rerender } = render(<Pagination page={1} pageCount={3} onPageChange={() => {}} />);
    expect(screen.getByRole("button", { name: /Précédent/ })).toBeDisabled();
    expect(screen.getByText("Page 1 sur 3")).toBeInTheDocument();
    rerender(<Pagination page={3} pageCount={3} onPageChange={() => {}} />);
    expect(screen.getByRole("button", { name: /Suivant/ })).toBeDisabled();
  });

  it("appelle onPageChange avec la page voisine", async () => {
    const onPageChange = vi.fn();
    render(<Pagination page={2} pageCount={3} onPageChange={onPageChange} />);
    await userEvent.click(screen.getByRole("button", { name: /Suivant/ }));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it("ne s'affiche pas quand il n'y a qu'une page", () => {
    const { container } = render(<Pagination page={1} pageCount={1} onPageChange={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("Tabs", () => {
  function Demo() {
    const [value, setValue] = useState("a");
    return (
      <Tabs
        label="Sections"
        value={value}
        onValueChange={setValue}
        items={[
          { value: "a", label: "Général", content: <p>Contenu A</p> },
          { value: "b", label: "Historique", content: <p>Contenu B</p> },
          { value: "c", label: "Notes", content: <p>Contenu C</p> },
        ]}
      />
    );
  }

  it("expose les rôles tablist/tab/tabpanel et affiche le panneau actif", () => {
    render(<Demo />);
    expect(screen.getByRole("tablist", { name: "Sections" })).toBeInTheDocument();
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Contenu A");
  });

  it("flèches droite/gauche, Fin et Début déplacent la sélection et le focus", async () => {
    render(<Demo />);
    await userEvent.tab();
    expect(screen.getByRole("tab", { name: "Général" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Historique" })).toHaveFocus();
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Contenu B");
    await userEvent.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Notes" })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Général" })).toHaveAttribute("aria-selected", "true");
  });

  it("un seul onglet est dans l'ordre de tabulation", () => {
    render(<Demo />);
    const tabbable = screen.getAllByRole("tab").filter((t) => t.tabIndex === 0);
    expect(tabbable).toHaveLength(1);
  });
});
