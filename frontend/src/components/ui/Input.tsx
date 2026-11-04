import { forwardRef, type InputHTMLAttributes } from "react";
import { Field, controlClasses, describedBy, useFieldIds, type FieldChrome } from "./Field";

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id">, FieldChrome {
  id?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { id: explicitId, label, hint, error, required, className, ...rest },
  ref,
) {
  const ids = useFieldIds(explicitId);
  return (
    <Field id={ids.id} label={label} hint={hint} error={error} required={required} className={className}>
      <input
        ref={ref}
        id={ids.id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(ids, { hint, error })}
        className={controlClasses(Boolean(error))}
        {...rest}
      />
    </Field>
  );
});
