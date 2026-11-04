import { useId, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "./cn";

export interface FieldChrome {
  label: string;
  hint?: string;
  /** Message d'erreur : met le champ en état d'erreur et l'annonce aux lecteurs d'écran. */
  error?: string;
  required?: boolean;
}

interface FieldProps extends FieldChrome {
  id: string;
  children: ReactNode;
  className?: string;
}

/** Identifiants liés entre l'étiquette, le champ, l'aide et le message d'erreur. */
export function useFieldIds(explicitId?: string) {
  const generated = useId();
  const id = explicitId ?? generated;
  return { id, hintId: `${id}-hint`, errorId: `${id}-error` };
}

export function describedBy(ids: { hintId: string; errorId: string }, chrome: Pick<FieldChrome, "hint" | "error">) {
  const parts = [chrome.error ? ids.errorId : chrome.hint ? ids.hintId : undefined].filter(Boolean);
  return parts.length ? parts.join(" ") : undefined;
}

/** Coque commune des champs : étiquette, contrôle, aide et erreur textuelle (icône + texte, pas seulement la couleur). */
export function Field({ id, label, hint, error, required, children, className }: FieldProps) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-caption font-medium text-text">
        {label}
        {required && (
          <span aria-hidden="true" className="ml-0.5 text-danger">
            *
          </span>
        )}
      </label>
      {children}
      {hint && !error && (
        <p id={hintId} className="text-caption text-text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="flex items-start gap-1.5 text-caption text-danger">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

/** Classes communes aux contrôles de saisie (champ, liste déroulante). */
export const controlClasses = (invalid: boolean) =>
  cn(
    "min-h-touch w-full rounded-md border bg-surface-sunken px-3 text-text placeholder:text-text-subtle sm:fine:min-h-10",
    "transition-[border-color,box-shadow] duration-fast ease-standard",
    "focus:outline-none focus:ring-2",
    "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-border-strong",
    // En erreur, le bord et l'anneau restent rouges même au focus : l'erreur ne disparaît pas quand on corrige.
    invalid
      ? "border-danger focus:border-danger focus:ring-danger/40"
      : "border-border-strong hover:border-text-subtle focus:border-focus-ring focus:ring-focus-ring/40",
  );
