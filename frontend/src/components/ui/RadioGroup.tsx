import { useId, type ReactNode } from "react";
import { cn } from "./cn";

export interface RadioOption<V extends string> {
  value: V;
  label: string;
  hint?: string;
  icon?: ReactNode;
}

/**
 * Choix unique parmi quelques options visibles en même temps (thème, densité…). Boutons radio natifs : flèches pour changer,
 * un seul arrêt de tabulation, annoncé comme un groupe nommé. L'option choisie est signalée par son contour ET une coche de bordure épaisse,
 * jamais par la couleur seule.
 */
export function RadioGroup<V extends string>({ legend, value, onValueChange, options, className }: { legend: string; value: V; onValueChange: (value: V) => void; options: RadioOption<V>[]; className?: string }) {
  const name = useId();
  return (
    <fieldset className={cn("min-w-0", className)}>
      <legend className="mb-2 text-label text-text">{legend}</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        {options.map((o) => {
          const checked = o.value === value;
          return (
            <label
              key={o.value}
              className={cn(
                "flex min-h-touch cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors duration-fast ease-standard sm:fine:min-h-12",
                "has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus",
                checked ? "border-primary border-2 bg-primary-subtle" : "border-border hover:bg-surface-sunken",
              )}
            >
              <input type="radio" name={name} value={o.value} checked={checked} onChange={() => onValueChange(o.value)} className="mt-1 size-4 shrink-0 accent-primary" />
              <span className="flex min-w-0 flex-col">
                <span className="flex items-center gap-2 text-body font-medium text-text">
                  {o.icon}
                  {o.label}
                </span>
                {o.hint && <span className="text-caption text-text-muted">{o.hint}</span>}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
