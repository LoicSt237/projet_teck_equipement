import { ApiError, NetworkError } from "../api/http";
import type { FormError, SubmitResult } from "./useForm";

/** Réponse métier connue : rattachée à un champ, ou affichée comme message général du formulaire / de la boîte de dialogue. */
export type CodeOutcome<K extends string> =
  | { field: K; message: string }
  | { title: string; detail?: string; /** Champs à vider (mot de passe refusé). */ clear?: K[]; /** Champ à focaliser pour la correction. */ focus?: K };

export interface ApiErrorMapping<K extends string> {
  /** Champs du formulaire dans l'ordre d'affichage : le premier en erreur reçoit le focus. */
  fields: readonly K[];
  /** Nom de champ de l'API → champ du formulaire, quand ils diffèrent (« categoryId » → « category »). */
  fieldNames?: Record<string, K>;
  /** Codes métier à expliquer (`SERIAL_NUMBER_TAKEN`, `LAST_ADMIN_PROTECTED`…). */
  codes?: Record<string, CodeOutcome<K>>;
}

const GENERIC: FormError = { title: "Une erreur est survenue", detail: "L'opération n'a pas pu être effectuée. Réessayez dans un instant." };

/** Les champs de l'API sont préfixés par la partie de la requête (« body.serialNumber ») ; seul le nom compte pour l'écran. */
const bareName = (field: string): string => field.replace(/^(body|query|params)\./, "");

/**
 * Traduit une erreur d'envoi en résultat de formulaire :
 *  - 400 de validation : chaque message est rattaché à son champ, le premier champ en erreur reçoit le focus ;
 *  - code métier connu (409…) : message du champ ou message général, selon `codes` ;
 *  - 403 : « action non autorisée », affiché sur place (l'utilisateur garde son écran) ;
 *  - 429, panne réseau, 5xx et erreurs inattendues : message général, sans détail technique.
 */
export function apiErrorToSubmitResult<K extends string>(error: unknown, { fields, fieldNames = {}, codes = {} }: ApiErrorMapping<K>): SubmitResult<K> {
  if (error instanceof NetworkError) {
    return { ok: false, formError: { title: "Serveur injoignable", detail: "Vérifiez votre connexion puis réessayez. Vos données saisies sont conservées." } };
  }
  if (!(error instanceof ApiError)) return { ok: false, formError: GENERIC };

  const known = codes[error.code];
  if (known) {
    if ("field" in known) return { ok: false, fieldErrors: { [known.field]: known.message } as Record<K, string>, focus: known.field };
    return { ok: false, formError: { title: known.title, detail: known.detail }, ...(known.clear ? { clear: known.clear } : {}), ...(known.focus ? { focus: known.focus } : {}) };
  }

  if (error.code === "VALIDATION_ERROR") {
    const fieldErrors: Partial<Record<K, string>> = {};
    const leftovers: string[] = [];
    for (const issue of error.fieldIssues) {
      const name = bareName(issue.field);
      const key = fieldNames[name] ?? (fields as readonly string[]).find((f) => f === name);
      if (key !== undefined && !fieldErrors[key as K]) fieldErrors[key as K] = issue.message;
      else if (key === undefined) leftovers.push(issue.message);
    }
    const focus = fields.find((f) => fieldErrors[f]);
    if (focus === undefined) {
      return { ok: false, formError: { title: "Certaines informations sont invalides", detail: leftovers.join(" ") || error.message } };
    }
    return { ok: false, fieldErrors, focus, ...(leftovers.length ? { formError: { title: "Certaines informations sont invalides", detail: leftovers.join(" ") } } : {}) };
  }

  if (error.status === 403) {
    return { ok: false, formError: { title: "Action non autorisée", detail: "Votre rôle ne permet pas cette opération." } };
  }
  if (error.status === 429) {
    return { ok: false, formError: { title: "Trop de tentatives", detail: "Patientez quelques minutes avant de réessayer." } };
  }
  if (error.status >= 500 || error.code === "INVALID_RESPONSE") return { ok: false, formError: GENERIC };
  // Refus métier non répertorié (4xx) : le message de l'API est rédigé pour l'utilisateur.
  return { ok: false, formError: { title: "L'opération a été refusée", detail: error.message } };
}
