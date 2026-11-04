import { forwardRef, type InputHTMLAttributes } from "react";
import { Check } from "lucide-react";
import { useFieldIds } from "./Field";
import { cn } from "./cn";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type"> {
  id?: string;
  label: string;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { id: explicitId, label, className, disabled, ...rest },
  ref,
) {
  const { id } = useFieldIds(explicitId);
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
          ref={ref}
          id={id}
          type="checkbox"
          disabled={disabled}
          className={cn(
            "peer size-5 cursor-[inherit] appearance-none rounded-sm border border-border-strong bg-surface-sunken",
            "transition-[background-color,border-color] duration-fast ease-standard",
            "hover:border-text-subtle checked:border-primary checked:bg-primary",
          )}
          {...rest}
        />
        <Check
          className="pointer-events-none absolute size-3.5 scale-50 text-on-primary opacity-0 transition-[opacity,transform] duration-fast ease-emphasized peer-checked:scale-100 peer-checked:opacity-100"
          strokeWidth={3}
          aria-hidden="true"
        />
      </span>
      {label}
    </label>
  );
});
