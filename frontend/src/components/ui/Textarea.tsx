import { forwardRef, type TextareaHTMLAttributes } from "react";
import { Field, controlClasses, describedBy, useFieldIds, type FieldChrome } from "./Field";
import { cn } from "./cn";

export interface TextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id">, FieldChrome {
  id?: string;
  /** Longueur maximale : affiche un compteur « 120 / 2000 » et le signale quand on s'en approche ou qu'on la dépasse. */
  maxLength?: number;
}

/** Zone de texte multiligne, avec le même habillage que les autres champs (étiquette, aide, erreur) et un compteur facultatif. */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { id: explicitId, label, hint, error, required, className, maxLength, value, rows = 4, ...rest },
  ref,
) {
  const ids = useFieldIds(explicitId);
  const length = typeof value === "string" ? value.length : 0;
  const counterId = `${ids.id}-count`;
  const near = maxLength !== undefined && length >= maxLength * 0.9;
  const over = maxLength !== undefined && length > maxLength;
  const described = [describedBy(ids, { hint, error }), maxLength !== undefined ? counterId : null].filter(Boolean).join(" ") || undefined;

  return (
    <Field id={ids.id} label={label} hint={hint} error={error} required={required} className={className}>
      <textarea
        ref={ref}
        id={ids.id}
        rows={rows}
        value={value}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={described}
        // Pas de maxlength natif : la saisie n'est pas tronquée en silence, l'erreur dit combien de caractères retirer.
        className={cn(controlClasses(Boolean(error)), "min-h-24 resize-y py-2")}
        {...rest}
      />
      {maxLength !== undefined && (
        <p id={counterId} aria-live={near ? "polite" : "off"} className={cn("text-right text-caption tabular-nums", over ? "font-medium text-danger" : near ? "text-warning" : "text-text-subtle")}>
          {length} / {maxLength}
        </p>
      )}
    </Field>
  );
});
