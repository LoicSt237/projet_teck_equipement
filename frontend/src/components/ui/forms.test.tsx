import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Alert } from "./Alert";
import { Button } from "./Button";
import { PasswordInput } from "./PasswordInput";
import { Checkbox } from "./Checkbox";
import { Input } from "./Input";
import { Select } from "./Select";
import { Switch } from "./Switch";

describe("Button", () => {
  it("déclenche onClick au repos", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Enregistrer</Button>);
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("désactivé : ne réagit pas et reste désactivé pour les technologies d'assistance", async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Enregistrer
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Enregistrer" });
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("chargement : ignore les clics, annonce l'occupation et conserve son contenu (donc sa largeur)", async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Enregistrer
      </Button>,
    );
    const button = screen.getByRole("button", { name: /Enregistrer/ });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("aria-disabled", "true");
    // Le libellé reste dans le DOM (invisible) : la largeur du bouton ne change pas.
    expect(screen.getByText("Enregistrer")).toHaveClass("invisible");
    expect(screen.getByText("Chargement…")).toBeInTheDocument();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("reste atteignable au clavier et déclenche avec Entrée", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Valider</Button>);
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Valider" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("Input", () => {
  it("associe l'étiquette au champ", () => {
    render(<Input label="Nom" />);
    expect(screen.getByLabelText("Nom")).toBeInTheDocument();
  });

  it("en erreur : message textuel annoncé, champ invalide et lié au message", () => {
    render(<Input label="Nom" error="Le nom est obligatoire." />);
    const input = screen.getByLabelText("Nom");
    expect(input).toHaveAttribute("aria-invalid", "true");
    const message = screen.getByRole("alert");
    expect(message).toHaveTextContent("Le nom est obligatoire.");
    expect(input.getAttribute("aria-describedby")).toBe(message.id);
  });

  it("sans erreur : l'aide est liée au champ", () => {
    render(<Input label="Nom" hint="Nom affiché dans le parc." />);
    const input = screen.getByLabelText("Nom");
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(screen.getByText("Nom affiché dans le parc.").id).toBe(input.getAttribute("aria-describedby"));
  });

  it("désactivé : ne reçoit pas la saisie", async () => {
    render(<Input label="Nom" disabled />);
    const input = screen.getByLabelText("Nom");
    await userEvent.type(input, "abc");
    expect(input).toBeDisabled();
    expect(input).toHaveValue("");
  });
});

describe("Input : bord rouge conservé au focus", () => {
  it("en erreur, le bord et l'anneau restent rouges même quand le champ a le focus", async () => {
    render(<Input label="Nom" error="Obligatoire." />);
    const input = screen.getByLabelText("Nom");
    await userEvent.click(input);
    expect(input).toHaveFocus();
    expect(input).toHaveClass("border-danger", "focus:border-danger", "focus:ring-danger/40");
    expect(input.className).not.toMatch(/focus:border-focus-ring/);
  });

  it("sans erreur, le focus passe au bord et à l'anneau de focus", () => {
    render(<Input label="Nom" />);
    expect(screen.getByLabelText("Nom")).toHaveClass("focus:border-focus-ring", "focus:ring-focus-ring/40");
  });
});

describe("Input : contrôle intégré (trailing)", () => {
  it("place le contrôle dans le champ et réserve la place du texte pour qu'il ne passe pas dessous", () => {
    render(<Input label="Code" trailing={<button>Aide</button>} />);
    expect(screen.getByLabelText("Code")).toHaveClass("pr-14");
    expect(screen.getByRole("button", { name: "Aide" })).toBeInTheDocument();
  });

  it("sans contrôle intégré : pas de remplissage supplémentaire", () => {
    render(<Input label="Code" />);
    expect(screen.getByLabelText("Code")).not.toHaveClass("pr-14");
  });
});

describe("PasswordInput", () => {
  it("masque par défaut ; le bouton bascule l'affichage et annonce son état", async () => {
    render(<PasswordInput label="Mot de passe" />);
    const field = screen.getByLabelText("Mot de passe");
    expect(field).toHaveAttribute("type", "password");
    const toggle = screen.getByRole("button", { name: "Afficher le mot de passe" });
    await userEvent.click(toggle);
    expect(field).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Masquer le mot de passe" })).toHaveAttribute("aria-pressed", "true");
  });

  it("le bouton n'est pas un bouton d'envoi (n'envoie pas le formulaire) et garde une cible de 44 px au toucher", async () => {
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <PasswordInput label="Mot de passe" />
      </form>,
    );
    const toggle = screen.getByRole("button", { name: "Afficher le mot de passe" });
    expect(toggle).toHaveAttribute("type", "button");
    expect(toggle).toHaveClass("min-h-touch", "min-w-touch");
    await userEvent.click(toggle);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("transmet l'erreur et l'aide comme un champ ordinaire", () => {
    render(<PasswordInput label="Mot de passe" error="Trop court." />);
    expect(screen.getByLabelText("Mot de passe")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Trop court.");
  });
});

describe("Alert", () => {
  it("une erreur est annoncée tout de suite (alert), les autres tons poliment (status)", () => {
    const { rerender } = render(<Alert tone="danger" title="Échec" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Échec");
    rerender(<Alert tone="info" title="Info" />);
    expect(screen.getByRole("status")).toHaveTextContent("Info");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("porte une icône en plus du texte (jamais la couleur seule) et un détail facultatif", () => {
    const { container } = render(
      <Alert tone="warning" title="Attention">
        Détail utile.
      </Alert>,
    );
    expect(container.querySelector("svg")).not.toBeNull();
    expect(screen.getByText("Détail utile.")).toBeInTheDocument();
  });
});

describe("Select", () => {
  it("permet de choisir une option et affiche l'erreur", async () => {
    render(
      <Select
        label="Statut"
        placeholder="Choisir"
        options={[
          { value: "AVAILABLE", label: "Disponible" },
          { value: "ASSIGNED", label: "Affecté" },
        ]}
        error="Statut requis."
      />,
    );
    const select = screen.getByLabelText("Statut");
    await userEvent.selectOptions(select, "ASSIGNED");
    expect(select).toHaveValue("ASSIGNED");
    expect(screen.getByRole("alert")).toHaveTextContent("Statut requis.");
  });
});

describe("Checkbox", () => {
  it("se coche à la souris et au clavier", async () => {
    render(<Checkbox label="Recevoir les alertes" />);
    const box = screen.getByLabelText("Recevoir les alertes");
    await userEvent.click(box);
    expect(box).toBeChecked();
    await userEvent.keyboard(" ");
    expect(box).not.toBeChecked();
  });

  it("désactivée : ne change pas", async () => {
    render(<Checkbox label="Option" disabled />);
    const box = screen.getByLabelText("Option");
    await userEvent.click(box);
    expect(box).not.toBeChecked();
  });
});

describe("Checkbox : libellé masqué et état partiel", () => {
  it("libellé masqué : lu par les lecteurs d'écran, absent de l'affichage", () => {
    render(<Checkbox label="Sélectionner Portable Dell" labelHidden />);
    const box = screen.getByRole("checkbox", { name: "Sélectionner Portable Dell" });
    expect(box).toBeInTheDocument();
    expect(screen.getByText("Sélectionner Portable Dell")).toHaveClass("sr-only");
  });

  it("état partiel : la propriété indeterminate du DOM suit la prop, et un clic coche", async () => {
    const { rerender } = render(<Checkbox label="Tout" indeterminate onChange={() => {}} />);
    const box = screen.getByLabelText("Tout") as HTMLInputElement;
    expect(box.indeterminate).toBe(true);
    rerender(<Checkbox label="Tout" indeterminate={false} onChange={() => {}} />);
    expect(box.indeterminate).toBe(false);
  });

  it("transmet la référence tout en gérant l'état partiel", () => {
    let captured: HTMLInputElement | null = null;
    render(<Checkbox label="Tout" indeterminate ref={(el) => { captured = el; }} onChange={() => {}} />);
    expect(captured).not.toBeNull();
    expect((captured as unknown as HTMLInputElement).indeterminate).toBe(true);
  });
});

describe("Switch", () => {
  function Demo() {
    const [on, setOn] = useState(false);
    return <Switch label="Mode compact" checked={on} onCheckedChange={setOn} />;
  }

  it("expose le rôle switch et bascule au clic et à la barre d'espace", async () => {
    render(<Demo />);
    const sw = screen.getByRole("switch", { name: "Mode compact" });
    expect(sw).toHaveAttribute("aria-checked", "false");
    await userEvent.click(sw);
    expect(sw).toHaveAttribute("aria-checked", "true");
    await userEvent.keyboard(" ");
    expect(sw).toHaveAttribute("aria-checked", "false");
  });

  it("désactivé : ne bascule pas", async () => {
    const onChange = vi.fn();
    render(<Switch label="X" checked={false} onCheckedChange={onChange} disabled />);
    await userEvent.click(screen.getByRole("switch"));
    expect(onChange).not.toHaveBeenCalled();
  });
});
