import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import { Field, controlClasses, describedBy, useFieldIds, type FieldChrome } from "./Field";
import { cn } from "./cn";

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id">, FieldChrome {
  id?: string;
  /** Contrôle placé à l'intérieur du champ, à droite (par exemple « afficher le mot de passe »). */
  trailing?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { id: explicitId, label, hint, error, required, className, trailing, ...rest },
  ref,
) {
  const ids = useFieldIds(explicitId);
  const input = (
    <input
      ref={ref}
      id={ids.id}
      required={required}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(ids, { hint, error })}
      className={cn(controlClasses(Boolean(error)), Boolean(trailing) && "pr-14")}
      {...rest}
    />
  );
  return (
    <Field id={ids.id} label={label} hint={hint} error={error} required={required} className={className}>
      {trailing ? (
        <div className="relative">
          {input}
          <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div>
        </div>
      ) : (
        input
      )}
    </Field>
  );
});
