import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "./cn";

export interface MenuItem {
  label: string;
  onSelect: () => void;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
}

export interface MenuProps {
  /** Contenu du bouton déclencheur. */
  trigger: ReactNode;
  /** Nom accessible du bouton déclencheur. */
  triggerLabel: string;
  items: MenuItem[];
  align?: "start" | "end";
  /** Contenu informatif affiché au-dessus des actions (identité du compte…) : non interactif, hors de la liste d'actions. */
  header?: ReactNode;
}

/** Menu déroulant : flèches haut/bas, Début/Fin, Échap pour fermer (le focus revient au bouton), clic extérieur. */
export function Menu({ trigger, triggerLabel, items, align = "end", header }: MenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const firstEnabled = items.findIndex((i) => !i.disabled);
    itemRefs.current[firstEnabled]?.focus();
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open, items]);

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent, index: number) {
    const enabled = items.map((item, i) => (item.disabled ? -1 : i)).filter((i) => i >= 0);
    const position = enabled.indexOf(index);
    let target: number | undefined;
    if (event.key === "ArrowDown") target = enabled[(position + 1) % enabled.length];
    else if (event.key === "ArrowUp") target = enabled[(position - 1 + enabled.length) % enabled.length];
    else if (event.key === "Home") target = enabled[0];
    else if (event.key === "End") target = enabled[enabled.length - 1];
    else if (event.key === "Escape") {
      event.preventDefault();
      close(true);
      return;
    } else if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    if (target !== undefined) {
      event.preventDefault();
      itemRefs.current[target]?.focus();
    }
  }

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={triggerLabel}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-touch min-w-touch items-center justify-center rounded-md text-text-muted transition-colors duration-fast hover:bg-surface-sunken hover:text-text sm:fine:min-h-9 sm:fine:min-w-9"
      >
        {trigger}
      </button>
      {open && (
        <div
          className={cn(
            "absolute z-40 mt-1 min-w-48 animate-scale-in rounded-md border border-border bg-surface-raised p-1 shadow-md",
            align === "end" ? "right-0 origin-top-right" : "left-0 origin-top-left",
          )}
        >
          {header && <div className="mb-1 border-b border-border px-3 py-2">{header}</div>}
          <div id={menuId} role="menu" aria-label={triggerLabel}>
            {items.map((item, index) => (
              <button
                key={item.label}
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
                role="menuitem"
                type="button"
                disabled={item.disabled}
                tabIndex={-1}
                onKeyDown={(e) => onKeyDown(e, index)}
                onClick={() => {
                  close(true);
                  item.onSelect();
                }}
                className={cn(
                  "flex min-h-touch w-full items-center gap-2 rounded-sm px-3 text-left text-body transition-colors duration-fast sm:fine:min-h-9",
                  "hover:bg-surface-sunken focus:bg-surface-sunken focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                  "disabled:cursor-not-allowed disabled:opacity-50",
                  item.danger ? "text-danger" : "text-text",
                )}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
