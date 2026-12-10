import { forwardRef, useCallback, type InputHTMLAttributes } from "react";
import { Check, Minus } from "lucide-react";
import { useFieldIds } from "./Field";
import { cn } from "./cn";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type"> {
  id?: string;
  label: string;
  /** Libellé lu par les lecteurs d'écran mais non affiché (case seule dans une cellule de tableau). */
  labelHidden?: boolean;
  /** État « partiel » (une partie seulement d'un ensemble est cochée) : tiret au lieu de la coche. */
  indeterminate?: boolean;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { id: explicitId, label, labelHidden, indeterminate, className, disabled, ...rest },
  ref,
) {
  const { id } = useFieldIds(explicitId);

  // L'état indéterminé n'existe que comme propriété du DOM (pas comme attribut) : on la pose à la création et à chaque rendu.
  const setRefs = useCallback(
    (el: HTMLInputElement | null) => {
      if (el) el.indeterminate = Boolean(indeterminate);
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    },
    [ref, indeterminate],
  );

  return (
    <label
      htmlFor={id}
      className={cn(
        "inline-flex min-h-touch cursor-pointer items-center gap-3 text-body text-text sm:fine:min-h-8",
        disabled && "cursor-not-allowed opacity-50",
        className,
      )}
    >
      <span className="relative inline-flex size-5 shrink-0 items-center justify-center">
        <input
          ref={setRefs}
          id={id}
          type="checkbox"
          disabled={disabled}
          className={cn(
            "peer size-5 cursor-[inherit] appearance-none rounded-sm border border-border-strong bg-surface-sunken",
            "transition-[background-color,border-color] duration-fast ease-standard",
            "hover:border-text-subtle checked:border-primary checked:bg-primary indeterminate:border-primary indeterminate:bg-primary",
          )}
          {...rest}
        />
        <Check
          className="pointer-events-none absolute size-3.5 scale-50 text-on-primary opacity-0 transition-[opacity,transform] duration-fast ease-emphasized peer-checked:scale-100 peer-checked:opacity-100 peer-indeterminate:opacity-0"
          strokeWidth={3}
          aria-hidden="true"
        />
        <Minus
          className="pointer-events-none absolute size-3.5 scale-50 text-on-primary opacity-0 transition-[opacity,transform] duration-fast ease-emphasized peer-indeterminate:scale-100 peer-indeterminate:opacity-100"
          strokeWidth={3}
          aria-hidden="true"
        />
      </span>
      {labelHidden ? <span className="sr-only">{label}</span> : label}
    </label>
  );
});
