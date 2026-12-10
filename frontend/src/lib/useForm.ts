import { useCallback, useRef, useState, type ChangeEvent, type FocusEvent, type FormEvent } from "react";
import { useMockData, usePreviewState } from "../data/providers";
import { useBusy } from "../pwa/busy";
import { useApi } from "../session/SessionProvider";

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

/** Champ de formulaire géré par le hook : saisie, liste déroulante ou zone de texte. */
type FieldElement = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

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
      /** Erreurs rattachées à un champ (e-mail ou numéro de série déjà utilisé…). */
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
  /**
   * Envoi : reçoit des valeurs déjà valides. En mode `mock`, c'est le « serveur » simulé (synchrone) ; en mode `api`, un appel
   * réel (asynchrone) dont l'échec se traduit avec `apiErrorToSubmitResult`.
   */
  submit: (values: Record<K, string>, ctx: { forcedError: boolean }) => SubmitResult<K> | Promise<SubmitResult<K>>;
  onSuccess: (values: Record<K, string>) => void;
}

/**
 * Logique commune des formulaires : validation en ligne (au départ du champ, puis à chaque frappe), validation complète à
 * l'envoi avec focus sur le premier champ invalide, envoi simulé avec délai, protection contre le double envoi, retours du
 * « serveur » (message général ou erreur de champ), et suivi des modifications non enregistrées.
 */
export function useForm<K extends string>({ fields, initial, validate, submit, onSuccess }: Options<K>) {
  const { delayMs } = useMockData();
  const api = useApi();
  // Les aperçus d'état (`?etat=erreur`) et le délai simulé sont un outil des maquettes : ils n'existent pas en mode `api`.
  const previewIsError = usePreviewState() === "erreur";
  const forcedError = api === null && previewIsError;
  const [values, setValues] = useState<Record<K, string>>(initial);
  const [touched, setTouched] = useState<Partial<Record<K, boolean>>>({});
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<FormError | null>(null);
  const [serverErrors, setServerErrors] = useState<FieldErrors<K>>({});
  const refs = useRef<Partial<Record<K, FieldElement | null>>>({});
  const inFlight = useRef(false);
  const [startValues] = useState(initial);

  const clientErrors = validate(values);

  const focusField = (field: K) => refs.current[field]?.focus();

  const field = useCallback(
    (name: K) => {
      const showClient = touched[name] || attempted;
      return {
        name,
        value: values[name],
        error: serverErrors[name] ?? (showClient ? clientErrors[name] : undefined),
        ref: (el: FieldElement | null) => {
          refs.current[name] = el;
        },
        onChange: (event: ChangeEvent<FieldElement>) => {
          const next = event.target.value;
          setValues((v) => ({ ...v, [name]: next }));
          // Corriger un champ efface l'erreur du serveur qui le concernait.
          setServerErrors((e) => (e[name] ? { ...e, [name]: undefined } : e));
        },
        onBlur: (_event: FocusEvent<FieldElement>) => setTouched((t) => ({ ...t, [name]: true })),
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
    let result: SubmitResult<K>;
    try {
      if (api === null) await new Promise((resolve) => setTimeout(resolve, delayMs));
      result = await submit(values, { forcedError });
    } catch {
      // Filet de sécurité : un envoi qui lève au lieu de renvoyer un résultat ne doit jamais laisser le formulaire bloqué.
      result = { ok: false, formError: { title: "Une erreur est survenue", detail: "L'opération n'a pas pu être effectuée. Réessayez dans un instant." } };
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }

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

  /** Vrai dès qu'une valeur diffère de sa valeur de départ : sert à demander confirmation avant d'abandonner la saisie. */
  const isDirty = fields.some((f) => values[f] !== startValues[f]);
  // Une saisie en cours (ou un envoi) retarde la proposition de rechargement après une mise à jour.
  useBusy(isDirty || submitting);

  /** Pour les champs sans contrôle natif (liste de cases à cocher…) : fixe la valeur et efface « touché ». */
  const setValue = useCallback((name: K, value: string) => {
    setValues((v) => ({ ...v, [name]: value }));
    setTouched((t) => ({ ...t, [name]: false })); // valeur imposée : pas d'erreur avant que l'utilisateur y touche
    setServerErrors((e) => (e[name] ? { ...e, [name]: undefined } : e));
  }, []);

  return { values, field, setValue, formError, submitting, handleSubmit, isDirty };
}
