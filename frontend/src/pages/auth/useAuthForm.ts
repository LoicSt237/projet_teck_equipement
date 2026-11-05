import { useCallback, useRef, useState, type ChangeEvent, type FocusEvent, type FormEvent } from "react";
import { useMockData, usePreviewState } from "../../data/providers";
import type { FieldErrors } from "./validation";

export interface FormError {
  title: string;
  detail?: string;
}

export type SubmitResult<K extends string> =
  | { ok: true }
  | {
      ok: false;
      /** Message au niveau du formulaire (identifiants refusés, serveur injoignable…). */
      formError?: FormError;
      /** Erreurs rattachées à un champ (e-mail déjà utilisé…). */
      fieldErrors?: FieldErrors<K>;
      /** Champs à vider (le mot de passe après un refus). */
      clear?: K[];
      /** Champ à focaliser pour la correction. */
      focus?: K;
    };

interface Options<K extends string> {
  /** Champs dans l'ordre d'affichage : détermine quel champ reçoit le focus en premier. */
  fields: readonly K[];
  initial: Record<K, string>;
  validate: (values: Record<K, string>) => FieldErrors<K>;
  /** « Serveur » simulé : reçoit des valeurs déjà valides. */
  submit: (values: Record<K, string>, ctx: { forcedError: boolean }) => FormResult<K>;
  onSuccess: (values: Record<K, string>) => void;
}
type FormResult<K extends string> = SubmitResult<K>;

/**
 * Logique commune des formulaires d'accès : validation en ligne (au départ du champ, puis à chaque frappe), validation
 * complète à l'envoi avec focus sur le premier champ invalide, envoi simulé avec délai, protection contre le double envoi,
 * retours du « serveur » (message général ou erreur de champ).
 */
export function useAuthForm<K extends string>({ fields, initial, validate, submit, onSuccess }: Options<K>) {
  const { delayMs } = useMockData();
  const forcedError = usePreviewState() === "erreur";
  const [values, setValues] = useState<Record<K, string>>(initial);
  const [touched, setTouched] = useState<Partial<Record<K, boolean>>>({});
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<FormError | null>(null);
  const [serverErrors, setServerErrors] = useState<FieldErrors<K>>({});
  const refs = useRef<Partial<Record<K, HTMLInputElement | null>>>({});
  const inFlight = useRef(false);

  const clientErrors = validate(values);

  const focusField = (field: K) => refs.current[field]?.focus();

  const field = useCallback(
    (name: K) => {
      const showClient = touched[name] || attempted;
      return {
        name,
        value: values[name],
        error: serverErrors[name] ?? (showClient ? clientErrors[name] : undefined),
        ref: (el: HTMLInputElement | null) => {
          refs.current[name] = el;
        },
        onChange: (event: ChangeEvent<HTMLInputElement>) => {
          const next = event.target.value;
          setValues((v) => ({ ...v, [name]: next }));
          // Corriger un champ efface l'erreur du serveur qui le concernait.
          setServerErrors((e) => (e[name] ? { ...e, [name]: undefined } : e));
        },
        onBlur: (_event: FocusEvent<HTMLInputElement>) => setTouched((t) => ({ ...t, [name]: true })),
      };
    },
    [values, touched, attempted, serverErrors, clientErrors],
  );

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return; // double envoi (Entrée répétée, double clic)
    setAttempted(true);
    setFormError(null);

    const errors = validate(values);
    const firstInvalid = fields.find((f) => errors[f]);
    if (firstInvalid) {
      focusField(firstInvalid);
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    const result = submit(values, { forcedError });
    inFlight.current = false;
    setSubmitting(false);

    if (result.ok) {
      onSuccess(values);
      return;
    }
    if (result.formError) setFormError(result.formError);
    if (result.fieldErrors) setServerErrors(result.fieldErrors);
    if (result.clear) {
      const cleared = result.clear;
      setValues((v) => ({ ...v, ...Object.fromEntries(cleared.map((k) => [k, ""])) }));
      // Un champ vidé par le système ne doit pas être signalé « manquant » : le message général suffit, l'erreur de champ
      // n'apparaîtra qu'au prochain départ du champ ou au prochain envoi.
      setAttempted(false);
      setTouched((t) => ({ ...t, ...Object.fromEntries(cleared.map((k) => [k, false])) }));
    }
    if (result.focus) focusField(result.focus);
  }

  return { values, field, formError, submitting, handleSubmit };
}
