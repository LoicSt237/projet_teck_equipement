import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "./Button";
import { Menu } from "./Menu";
import { Drawer, Modal } from "./Overlay";
import { ToastProvider, useToast } from "./Toast";
import { Tooltip } from "./Tooltip";

function ModalDemo({ variant = "modal" }: { variant?: "modal" | "drawer" }) {
  const [open, setOpen] = useState(false);
  const Shell = variant === "modal" ? Modal : Drawer;
  return (
    <>
      <Button onClick={() => setOpen(true)}>Ouvrir</Button>
      <Shell open={open} onClose={() => setOpen(false)} title="Supprimer l'équipement" description="Action définitive.">
        <input aria-label="Motif" />
        <Button>Confirmer</Button>
      </Shell>
    </>
  );
}

describe.each(["modal", "drawer"] as const)("%s", (variant) => {
  it("s'ouvre avec les rôles ARIA, un titre et le focus à l'intérieur", async () => {
    render(<ModalDemo variant={variant} />);
    await userEvent.click(screen.getByRole("button", { name: "Ouvrir" }));
    const dialog = screen.getByRole("dialog", { name: "Supprimer l'équipement" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription("Action définitive.");
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it("piège le focus : Tab et Maj+Tab bouclent dans la boîte", async () => {
    render(<ModalDemo variant={variant} />);
    await userEvent.click(screen.getByRole("button", { name: "Ouvrir" }));
    const dialog = screen.getByRole("dialog");
    // Ordre : Fermer, Motif, Confirmer
    expect(screen.getByRole("button", { name: "Fermer" })).toHaveFocus();
    await userEvent.tab();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Confirmer" })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Fermer" })).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Confirmer" })).toHaveFocus();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it("Échap ferme et restitue le focus au déclencheur", async () => {
    render(<ModalDemo variant={variant} />);
    const opener = screen.getByRole("button", { name: "Ouvrir" });
    await userEvent.click(opener);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("le bouton Fermer ferme aussi", async () => {
    render(<ModalDemo variant={variant} />);
    await userEvent.click(screen.getByRole("button", { name: "Ouvrir" }));
    await userEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("Modale de confirmation : focus initial", () => {
  function Confirm() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Supprimer</Button>
        <Modal
          open={open}
          onClose={() => setOpen(false)}
          title="Supprimer ?"
          footer={
            <>
              <Button variant="secondary" data-autofocus onClick={() => setOpen(false)}>
                Annuler
              </Button>
              <Button variant="danger">Confirmer la suppression</Button>
            </>
          }
        />
      </>
    );
  }

  it("le focus arrive sur « Annuler » (data-autofocus), pas sur l'action risquée ni sur la fermeture", async () => {
    render(<Confirm />);
    await userEvent.click(screen.getByRole("button", { name: "Supprimer" }));
    expect(screen.getByRole("button", { name: "Annuler" })).toHaveFocus();
  });

  it("la touche Entrée ne déclenche donc pas la suppression", async () => {
    render(<Confirm />);
    await userEvent.click(screen.getByRole("button", { name: "Supprimer" }));
    await userEvent.keyboard("{Enter}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(); // « Annuler » a fermé la boîte
  });
});

describe("Tabs : pas de barre de défilement verticale parasite", () => {
  it("la liste d'onglets défile horizontalement seulement (le dépassement d'un pixel des onglets est masqué)", async () => {
    const { Tabs } = await import("./Tabs");
    render(<Tabs label="Sections" value="a" onValueChange={() => {}} items={[{ value: "a", label: "A", content: <p>A</p> }]} />);
    const list = screen.getByRole("tablist");
    expect(list).toHaveClass("overflow-x-auto", "overflow-y-hidden");
  });
});

describe("Menu", () => {
  const onEdit = vi.fn();
  const onDelete = vi.fn();
  const renderMenu = () =>
    render(
      <Menu
        trigger={<span>…</span>}
        triggerLabel="Actions"
        items={[
          { label: "Modifier", onSelect: onEdit },
          { label: "Archiver", onSelect: () => {}, disabled: true },
          { label: "Supprimer", onSelect: onDelete, danger: true },
        ]}
      />,
    );

  afterEach(() => vi.clearAllMocks());

  it("s'ouvre, met le focus sur le premier élément actif et navigue aux flèches en sautant les éléments désactivés", async () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: "Actions" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("menuitem", { name: "Modifier" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Supprimer" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Modifier" })).toHaveFocus();
  });

  it("Échap ferme et rend le focus au bouton", async () => {
    renderMenu();
    const trigger = screen.getByRole("button", { name: "Actions" });
    await userEvent.click(trigger);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("choisir un élément déclenche son action et ferme le menu", async () => {
    renderMenu();
    await userEvent.click(screen.getByRole("button", { name: "Actions" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Supprimer" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("un clic à l'extérieur ferme le menu", async () => {
    renderMenu();
    await userEvent.click(screen.getByRole("button", { name: "Actions" }));
    await userEvent.click(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});

describe("Tooltip : reste survolable (WCAG 1.4.13)", () => {
  it("n'ignore pas le pointeur et ne laisse aucun vide entre le déclencheur et la bulle", () => {
    render(
      <Tooltip content="Aide">
        <button>Info</button>
      </Tooltip>,
    );
    const tip = screen.getByRole("tooltip", { hidden: true });
    expect(tip.className).not.toMatch(/pointer-events-none/);
    // L'espace est un remplissage de l'infobulle elle-même (pas une marge extérieure) : le pointeur ne la quitte pas.
    expect(tip).toHaveClass("pb-2");
    expect(tip.className).not.toMatch(/\bmb-/);
  });
});

describe("Tooltip", () => {
  it("apparaît au focus clavier, est reliée par aria-describedby et se ferme avec Échap", async () => {
    render(
      <Tooltip content="Numéro de série">
        <button>Info</button>
      </Tooltip>,
    );
    const button = screen.getByRole("button", { name: "Info" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    await userEvent.tab();
    expect(button).toHaveFocus();
    const tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent("Numéro de série");
    expect(button.getAttribute("aria-describedby")).toBe(tip.id);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});

describe("Toast : régions, pause et position", () => {
  function Demo({ tone, duration }: { tone: "danger" | "success"; duration: number }) {
    const { notify } = useToast();
    return <Button onClick={() => notify({ title: "Message", tone, duration })}>Notifier</Button>;
  }
  const setup = (tone: "danger" | "success", duration = 1000) =>
    render(
      <ToastProvider>
        <Demo tone={tone} duration={duration} />
      </ToastProvider>,
    );

  it("une erreur est annoncée tout de suite (région alert), une réussite poliment (région status)", async () => {
    setup("danger", 0);
    await userEvent.click(screen.getByRole("button", { name: "Notifier" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Message");
    expect(screen.getByRole("status")).not.toHaveTextContent("Message");
  });

  it("une réussite reste dans la région status, pas dans alert", async () => {
    setup("success", 0);
    await userEvent.click(screen.getByRole("button", { name: "Notifier" }));
    expect(screen.getByRole("status")).toHaveTextContent("Message");
    expect(screen.getByRole("alert")).not.toHaveTextContent("Message");
  });

  it("le minuteur s'arrête tant que le pointeur est sur la notification, puis repart", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup("success", 1000);
    await userEvent.click(screen.getByRole("button", { name: "Notifier" }));
    const card = screen.getByText("Message").closest("div[class*='pointer-events-auto']") as HTMLElement;
    await userEvent.hover(card);
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Message"); // toujours là malgré 3 s
    await userEvent.unhover(card);
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(screen.getByRole("status")).not.toHaveTextContent("Message");
    vi.useRealTimers();
  });

  it("le minuteur s'arrête aussi quand le focus clavier est dans la notification", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup("success", 1000);
    await userEvent.click(screen.getByRole("button", { name: "Notifier" }));
    act(() => {
      screen.getByRole("button", { name: "Fermer la notification" }).focus();
    });
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Message");
    vi.useRealTimers();
  });

  it("ne recouvre pas la barre basse : bas de page relevé jusqu'à 1023 px, coin bas-droit seulement dès 1024 px", () => {
    const { container } = setup("success");
    const wrapper = container.ownerDocument.querySelector("div.fixed.z-50") as HTMLElement;
    expect(wrapper).toHaveClass("bottom-20", "lg:bottom-6");
    expect(wrapper.className).not.toMatch(/\bsm:bottom-/);
  });
});

describe("Toast", () => {
  function Demo() {
    const { notify } = useToast();
    return <Button onClick={() => notify({ title: "Équipement enregistré", tone: "success", duration: 1000 })}>Notifier</Button>;
  }

  it("annonce la notification dans une région status et la ferme à la demande", async () => {
    render(
      <ToastProvider>
        <Demo />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Notifier" }));
    expect(screen.getByRole("status")).toHaveTextContent("Équipement enregistré");
    await userEvent.click(screen.getByRole("button", { name: "Fermer la notification" }));
    expect(screen.getByRole("status")).not.toHaveTextContent("Équipement enregistré");
  });

  it("disparaît seule après sa durée", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(
      <ToastProvider>
        <Demo />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Notifier" }));
    expect(screen.getByRole("status")).toHaveTextContent("Équipement enregistré");
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(screen.getByRole("status")).not.toHaveTextContent("Équipement enregistré");
    vi.useRealTimers();
  });
});
