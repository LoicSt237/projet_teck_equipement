import { useFieldIds } from "./Field";
import { cn } from "./cn";

export interface SwitchProps {
  id?: string;
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

/** Interrupteur : rôle « switch » natif, activable au clavier (Espace). */
export function Switch({ id: explicitId, label, checked, onCheckedChange, disabled, className }: SwitchProps) {
  const { id } = useFieldIds(explicitId);
  return (
    <div className={cn("inline-flex min-h-touch items-center gap-3 sm:fine:min-h-8", disabled && "opacity-50", className)}>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-transparent",
          "transition-colors duration-base ease-standard disabled:cursor-not-allowed",
          checked ? "bg-primary" : "bg-border-strong",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "absolute left-0.5 size-5 rounded-full bg-surface shadow-sm transition-transform duration-base ease-emphasized",
            checked && "translate-x-5",
          )}
        />
      </button>
      <label htmlFor={id} className="cursor-pointer text-body text-text">
        {label}
      </label>
    </div>
  );
}
