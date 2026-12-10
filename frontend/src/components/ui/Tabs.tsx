import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "./cn";

export interface TabItem {
  value: string;
  label: string;
  content: ReactNode;
}

export interface TabsProps {
  items: TabItem[];
  value: string;
  onValueChange: (value: string) => void;
  label: string;
}

/** Onglets accessibles : flèches gauche/droite, Début/Fin, un seul onglet dans l'ordre de tabulation. */
export function Tabs({ items, value, onValueChange, label }: TabsProps) {
  const base = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKeyDown(event: KeyboardEvent, index: number) {
    const last = items.length - 1;
    const next =
      event.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : null;
    if (next === null) return;
    event.preventDefault();
    onValueChange(items[next].value);
    refs.current[next]?.focus();
  }

  const active = items.find((i) => i.value === value) ?? items[0];

  return (
    <div>
      <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border">
        {items.map((item, index) => {
          const selected = item.value === active.value;
          return (
            <button
              key={item.value}
              ref={(el) => {
                refs.current[index] = el;
              }}
              id={`${base}-tab-${item.value}`}
              role="tab"
              type="button"
              aria-selected={selected}
              aria-controls={`${base}-panel-${item.value}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onValueChange(item.value)}
              onKeyDown={(e) => onKeyDown(e, index)}
              className={cn(
                "relative -mb-px min-h-touch whitespace-nowrap border-b-2 px-4 text-body font-medium sm:fine:min-h-10",
                "transition-colors duration-fast ease-standard",
                selected ? "border-primary text-primary-text" : "border-transparent text-text-muted hover:text-text",
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      <div
        key={active.value}
        id={`${base}-panel-${active.value}`}
        role="tabpanel"
        aria-labelledby={`${base}-tab-${active.value}`}
        tabIndex={0}
        className="animate-fade-in pt-4"
      >
        {active.content}
      </div>
    </div>
  );
}
