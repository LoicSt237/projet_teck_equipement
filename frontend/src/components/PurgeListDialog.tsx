import { useId, useRef } from "react";
import { Trash2 } from "lucide-react";
import { ApiError } from "../api/http";
import { useSimulated } from "../api/useSimulated";
import { Alert } from "./ui/Alert";
import { Button } from "./ui/Button";
import { Modal } from "./ui/Overlay";
import { PasswordInput } from "./ui/PasswordInput";
import { useToast } from "./ui/Toast";
import { invalidateResources } from "../data/providers";
import { apiErrorToSubmitResult } from "../lib/apiForm";
import { pluralize } from "../lib/format";
import { useForm, type SubmitResult } from "../lib/useForm";
import { useApi } from "../session/SessionProvider";

/** Les cinq listes que l'API sait vider (`POST /<liste>/purge`). */
export type PurgeList = "equipments" | "categories" | "users" | "departments" | "positions";

export interface PurgeListDialogProps {
  list: PurgeList;
  /** Nom de l'élément au singulier, pour l'annonce du résultat (« 3 équipements supprimés »). */
  noun: string;
  /** Accord de « supprimé(e)(s) » avec le nom (catégories, mais équipements). */
  feminine?: boolean;
  /** Titre : « Vider la liste des équipements ». */
  title: string;
  /** Ce qui sera supprimé, et ce qui est conservé : le dialogue ne laisse aucune surprise. */
  description: string;
  /** Préfixes des ressources à relire après le vidage (voir `invalidateResources`). */
  invalidate: string[];
  onClose: () => void;
}

const FIELDS = ["password"] as const;
type Field = (typeof FIELDS)[number];

/**
 * Confirmation par mot de passe d'un vidage de liste. Le mot de passe est revérifié par l'API ; un refus métier (liste encore
 * utilisée) est expliqué sur place avec le message de l'API, qui contient les chiffres. En mode `mock`, le vidage est simulé.
 */
export function PurgeListDialog({ list, noun, feminine = false, title, description, invalidate, onClose }: PurgeListDialogProps) {
  const api = useApi();
  const sim = useSimulated();
  const { notify } = useToast();
  const formId = useId();
  // Nombre renvoyé par l'API pour le dernier envoi (null en mode mock).
  const deleted = useRef<number | null>(null);

  const form = useForm<Field>({
    fields: FIELDS,
    initial: { password: "" },
    validate: (values) => (values.password === "" ? { password: "Saisissez votre mot de passe pour confirmer." } : {}),
    submit: async (values): Promise<SubmitResult<Field>> => {
      if (!api) return { ok: true };
      try {
        const { data } = await api.post<{ deletedCount: number }>(`/${list}/purge`, { password: values.password });
        for (const prefix of invalidate) invalidateResources(prefix);
        deleted.current = data.deletedCount;
        return { ok: true };
      } catch (error) {
        if (error instanceof ApiError && error.code === "INVALID_PASSWORD") {
          return { ok: false, fieldErrors: { password: "Mot de passe incorrect." }, clear: ["password"], focus: "password" };
        }
        // Liste encore utilisée : le message de l'API donne les chiffres (« 3 équipement(s) y sont encore rattaché(s) »).
        if (error instanceof ApiError && error.status === 409) {
          return { ok: false, formError: { title: "Vidage impossible", detail: error.message }, clear: ["password"] };
        }
        return apiErrorToSubmitResult<Field>(error, { fields: FIELDS });
      }
    },
    onSuccess: () => {
      onClose();
      notify({
        tone: "success",
        title: sim(deleted.current === null ? "Liste vidée" : `${pluralize(deleted.current, noun)} ${deleted.current > 1 ? (feminine ? "supprimées" : "supprimés") : feminine ? "supprimée" : "supprimé"}`),
      });
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" data-autofocus onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form={formId} variant="danger" loading={form.submitting} leadingIcon={<Trash2 className="size-4" aria-hidden="true" />}>
            Vider la liste
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={form.handleSubmit} noValidate className="space-y-4">
        <Alert tone="danger" title="Action irréversible">
          Les éléments supprimés ne peuvent pas être récupérés.
        </Alert>
        {form.formError && (
          <Alert tone="danger" title={form.formError.title}>
            {form.formError.detail}
          </Alert>
        )}
        <PasswordInput label="Votre mot de passe administrateur" required autoComplete="current-password" {...form.field("password")} />
      </form>
    </Modal>
  );
}
