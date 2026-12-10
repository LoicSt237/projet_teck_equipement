import { useId, type ReactNode } from "react";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Overlay";
import { Select } from "../../components/ui/Select";
import { Textarea } from "../../components/ui/Textarea";
import { ASSIGNEE_TYPE_SINGULAR, RETURN_CONDITION_LABELS } from "../../data/labels";
import { ApiError } from "../../api/http";
import { useSimulated } from "../../api/useSimulated";
import {
  invalidateResources,
  useDepartments,
  useEquipments,
  useEquipmentsByIds,
  useMockData,
  usePositions,
  useUsers,
} from "../../data/providers";
import type { Assignment, AssigneeType, Department, Equipment, Position, User } from "../../data/types";
import { apiErrorToSubmitResult } from "../../lib/apiForm";
import { useForm, type SubmitResult } from "../../lib/useForm";
import { useApi } from "../../session/SessionProvider";
import {
  ASSIGN_FIELDS,
  RETURN_FIELDS,
  TRANSFER_FIELDS,
  packIds,
  unpackIds,
  validateAssign,
  validateReturn,
  validateTransfer,
  type AssignField,
  type ReturnField,
  type TransferField,
} from "./assignmentValidation";

const SERVER_DOWN = { title: "Enregistrement impossible", detail: "Le serveur ne répond pas. Vos saisies sont conservées : réessayez dans un instant." };

interface DialogProps {
  onClose: () => void;
  /** Appelé après un enregistrement réussi, avec le message de confirmation. */
  onDone: (message: string) => void;
}

function Shell({ title, description, onClose, formId, submitLabel, submitting, children }: {
  title: string;
  description: string;
  onClose: () => void;
  formId: string;
  submitLabel: string;
  submitting: boolean;
  children: ReactNode;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form={formId} loading={submitting}>
            {submitLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}

/** Une affectation est modifiée : les listes d'affectations, les fiches et les statuts d'équipements doivent être relus. */
const refreshAssignments = () => {
  invalidateResources("assignments");
  invalidateResources("equipment");
};

interface AssignmentChoices {
  users: User[];
  departments: Department[];
  positions: Position[];
  available: Equipment[];
  chosen: Equipment[];
  loading: boolean;
  failed: boolean;
  reload: () => void;
}

/**
 * Listes proposées par les boîtes de dialogue (bénéficiaires, équipements disponibles, équipements présélectionnés).
 * Mode `mock` : lues dans les jeux fictifs (l'aperçu `?etat=erreur` concerne l'envoi, pas ces listes). Mode `api` : lues depuis l'API,
 * 100 éléments au plus par liste (limite de l'API).
 */
function useAssignmentChoices(equipmentIds: string[]): AssignmentChoices {
  const api = useApi();
  const { db } = useMockData();
  const users = useUsers({ isActive: true, limit: 100 });
  const departments = useDepartments({ limit: 100 });
  const positions = usePositions();
  const available = useEquipments({ status: "AVAILABLE", sortBy: "name", sortOrder: "asc", limit: 100 });
  const chosen = useEquipmentsByIds(equipmentIds);
  if (!api) {
    return {
      users: db.users,
      departments: db.departments,
      positions: db.positions,
      available: db.equipments.filter((e) => e.status === "AVAILABLE"),
      chosen: equipmentIds.map((id) => db.equipments.find((e) => e.id === id)).filter((e): e is Equipment => Boolean(e)),
      loading: false,
      failed: false,
      reload: () => {},
    };
  }
  const all = [users, departments, positions, available, chosen];
  return {
    users: users.data?.items ?? [],
    departments: departments.data?.items ?? [],
    positions: positions.data ?? [],
    available: available.data?.items ?? [],
    chosen: chosen.data ?? [],
    loading: all.some((r) => r.status === "loading"),
    failed: all.some((r) => r.status === "error"),
    reload: () => all.forEach((r) => r.reload()),
  };
}

const choicesAlert = (choices: AssignmentChoices) =>
  choices.failed ? (
    <Alert tone="danger" title="Les listes n'ont pas pu être chargées">
      <Button variant="secondary" size="sm" onClick={choices.reload}>
        Réessayer
      </Button>
    </Alert>
  ) : null;

/** Refus d'une affectation par l'API, y compris le détail équipement par équipement d'une affectation groupée. */
function assignError(error: unknown): SubmitResult<AssignField> {
  if (error instanceof ApiError && error.code === "BULK_ASSIGNMENT_REFUSED") {
    const refused = ((error.details as { refused?: Array<{ message?: string }> } | undefined)?.refused ?? []).map((r) => r.message).filter(Boolean);
    return {
      ok: false,
      formError: {
        title: "Affectation refusée : aucun équipement n'a été modifié",
        detail: refused.length ? `${refused.join(" ")} Retirez-les de la sélection ou rechargez la liste.` : error.message,
      },
    };
  }
  return apiErrorToSubmitResult<AssignField>(error, {
    fields: ASSIGN_FIELDS,
    codes: {
      BENEFICIARY_NOT_FOUND: { field: "assigneeId", message: "Ce bénéficiaire n'existe plus : choisissez-en un autre." },
      BENEFICIARY_INACTIVE: { field: "assigneeId", message: "Ce bénéficiaire est inactif : choisissez-en un autre." },
    },
  });
}

const assigneeOptions = (choices: AssignmentChoices, type: AssigneeType) => {
  if (type === "USER") return choices.users.filter((u) => u.isActive).map((u) => ({ value: u.id, label: `${u.firstName} ${u.lastName}${u.department ? ` — ${u.department.name}` : ""}` }));
  if (type === "DEPARTMENT") return choices.departments.filter((d) => d.isActive).map((d) => ({ value: d.id, label: d.name }));
  return choices.positions.map((p) => ({ value: p.id, label: `${p.name} — ${p.department.name}` }));
};

// ------------------------------------------------------------------------------------------------ Affecter

const TYPE_OPTIONS = (Object.keys(ASSIGNEE_TYPE_SINGULAR) as AssigneeType[]).map((value) => ({ value, label: ASSIGNEE_TYPE_SINGULAR[value] }));

/** Affecter un ou plusieurs équipements (tout ou rien, comme `POST /assignments/bulk`). `equipmentIds` vide : on choisit un équipement disponible. */
export function AssignDialog({ equipmentIds, onClose, onDone }: DialogProps & { equipmentIds: string[] }) {
  const { db } = useMockData();
  const api = useApi();
  const sim = useSimulated();
  const formId = useId();
  const preset = equipmentIds.length > 0;
  const choices = useAssignmentChoices(equipmentIds);
  const { available, chosen } = choices;

  const form = useForm<AssignField>({
    fields: ASSIGN_FIELDS,
    initial: { equipmentIds: packIds(equipmentIds), assigneeType: "USER", assigneeId: "", expectedReturnAt: "", conditionOnAssign: "", notes: "" },
    validate: validateAssign,
    submit: async (values, { forcedError }): Promise<SubmitResult<AssignField>> => {
      // Mode api : affectation groupée réelle (tout ou rien), même pour un seul équipement.
      if (api) {
        try {
          await api.post("/assignments/bulk", {
            equipmentIds: unpackIds(values.equipmentIds),
            assigneeType: values.assigneeType,
            assigneeId: values.assigneeId,
            expectedReturnAt: values.expectedReturnAt || null,
            conditionOnAssign: values.conditionOnAssign.trim() || null,
            notes: values.notes.trim() || null,
          });
          refreshAssignments();
          return { ok: true };
        } catch (error) {
          return assignError(error);
        }
      }
      if (forcedError) return { ok: false, formError: SERVER_DOWN };
      const refused = unpackIds(values.equipmentIds)
        .map((id) => db.equipments.find((e) => e.id === id))
        .filter((e) => e && e.status !== "AVAILABLE");
      if (refused.length > 0) {
        return {
          ok: false,
          formError: {
            title: "Affectation refusée : aucun équipement n'a été modifié",
            detail: `${refused.map((e) => `« ${e!.name} »`).join(", ")} ${refused.length === 1 ? "n'est" : "ne sont"} plus disponible${refused.length === 1 ? "" : "s"}. Retirez-${refused.length === 1 ? "le" : "les"} de la sélection.`,
          },
        };
      }
      return { ok: true };
    },
    onSuccess: (values) => {
      const n = unpackIds(values.equipmentIds).length;
      onDone(sim(n === 1 ? "Équipement affecté" : `${n} équipements affectés`));
    },
  });

  const type = form.values.assigneeType as AssigneeType;
  const typeField = form.field("assigneeType");
  const equipmentField = form.field("equipmentIds");

  return (
    <Shell
      title="Nouvelle affectation"
      description={preset && chosen.length > 1 ? `Les ${chosen.length} équipements sélectionnés seront affectés au même bénéficiaire, ou aucun.` : "Choisissez l'équipement et son bénéficiaire."}
      onClose={onClose}
      formId={formId}
      submitLabel={chosen.length > 1 ? `Affecter ${chosen.length} équipements` : "Affecter"}
      submitting={form.submitting}
    >
      <form id={formId} onSubmit={form.handleSubmit} noValidate className="space-y-4">
        {choicesAlert(choices)}
        {form.formError && (
          <Alert tone="danger" title={form.formError.title}>
            {form.formError.detail}
          </Alert>
        )}

        {preset ? (
          <div>
            <p className="text-label text-text">Équipement{chosen.length > 1 ? "s" : ""}</p>
            <ul className="mt-1 max-h-40 divide-y divide-border overflow-y-auto rounded-md border border-border">
              {chosen.map((e) => (
                <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-body">
                  <span className="min-w-0 break-words">{e.name}</span>
                  <span className="font-mono text-caption text-text-muted">{e.serialNumber}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <Select
            label="Équipement"
            required
            placeholder={choices.loading ? "Chargement…" : "Choisir un équipement disponible"}
            options={available.map((e) => ({ value: e.id, label: `${e.name} (${e.serialNumber})` }))}
            {...equipmentField}
            onChange={(e) => form.setValue("equipmentIds", e.target.value)}
          />
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Type de bénéficiaire"
            required
            options={TYPE_OPTIONS}
            {...typeField}
            onChange={(e) => {
              typeField.onChange(e);
              form.setValue("assigneeId", ""); // l'ancien bénéficiaire n'existe pas dans la nouvelle liste
            }}
          />
          <Select label={ASSIGNEE_TYPE_SINGULAR[type] ?? "Bénéficiaire"} required placeholder={choices.loading ? "Chargement…" : "Choisir"} options={assigneeOptions(choices, type)} {...form.field("assigneeId")} />
        </div>

        <Input label="Retour prévu" type="date" hint="Facultatif." {...form.field("expectedReturnAt")} />
        <Input label="État à la remise" autoComplete="off" placeholder="Neuf, rayures légères…" {...form.field("conditionOnAssign")} />
        <Textarea label="Notes" maxLength={1000} rows={3} {...form.field("notes")} />
      </form>
    </Shell>
  );
}

// ------------------------------------------------------------------------------------------------ Transférer

/** Transférer une affectation en cours vers un autre utilisateur (`POST /assignments/:id/transfer`). */
export function TransferDialog({ assignment, onClose, onDone }: DialogProps & { assignment: Assignment }) {
  const api = useApi();
  const sim = useSimulated();
  const formId = useId();
  const holderId = assignment.assigneeType === "USER" ? assignment.assigneeId : null;
  const choices = useAssignmentChoices([]);
  const users = choices.users.filter((u) => u.isActive);

  const form = useForm<TransferField>({
    fields: TRANSFER_FIELDS,
    initial: { toUserId: "", reason: "" },
    validate: validateTransfer(holderId),
    submit: async (values, { forcedError }): Promise<SubmitResult<TransferField>> => {
      if (api) {
        try {
          await api.post(`/assignments/${encodeURIComponent(assignment.id)}/transfer`, { toUserId: values.toUserId, reason: values.reason.trim() || null });
          refreshAssignments();
          return { ok: true };
        } catch (error) {
          return apiErrorToSubmitResult<TransferField>(error, {
            fields: TRANSFER_FIELDS,
            codes: {
              ASSIGNMENT_NOT_ACTIVE: { title: "Cette affectation n'est plus active", detail: "L'équipement a déjà été retourné ou transféré. Fermez cette fenêtre : la liste va se mettre à jour." },
              BENEFICIARY_NOT_FOUND: { field: "toUserId", message: "Cet utilisateur n'existe plus : choisissez-en un autre." },
              BENEFICIARY_INACTIVE: { field: "toUserId", message: "Cet utilisateur est inactif : choisissez-en un autre." },
            },
          });
        }
      }
      return forcedError ? { ok: false, formError: SERVER_DOWN } : { ok: true };
    },
    onSuccess: (values) => {
      const target = users.find((u) => u.id === values.toUserId);
      onDone(sim(`Transféré à ${target ? `${target.firstName} ${target.lastName}` : "l'utilisateur"}`));
    },
  });

  return (
    <Shell
      title="Transférer l'équipement"
      description={`« ${assignment.equipmentName ?? "Équipement"} » est actuellement affecté à ${assignment.assigneeName ?? "un bénéficiaire inconnu"}. L'affectation en cours sera clôturée et une nouvelle sera créée.`}
      onClose={onClose}
      formId={formId}
      submitLabel="Transférer"
      submitting={form.submitting}
    >
      <form id={formId} onSubmit={form.handleSubmit} noValidate className="space-y-4">
        {form.formError && (
          <Alert tone="danger" title={form.formError.title}>
            {form.formError.detail}
          </Alert>
        )}
        {choicesAlert(choices)}
        <Select
          label="Nouvel utilisateur"
          required
          placeholder={choices.loading ? "Chargement…" : "Choisir un utilisateur"}
          options={users.map((u) => ({ value: u.id, label: `${u.firstName} ${u.lastName}${u.id === holderId ? " (détenteur actuel)" : ""}` }))}
          {...form.field("toUserId")}
        />
        <Textarea label="Motif" maxLength={500} rows={3} hint="Facultatif : changement de service, départ…" {...form.field("reason")} />
      </form>
    </Shell>
  );
}

// ------------------------------------------------------------------------------------------------ Retourner

const RETURN_OPTIONS = (Object.keys(RETURN_CONDITION_LABELS) as Array<keyof typeof RETURN_CONDITION_LABELS>).map((value) => ({ value, label: RETURN_CONDITION_LABELS[value] }));

/** Enregistrer le retour d'un équipement (`POST /assignments/:id/return`) : l'état au retour est obligatoire. */
export function ReturnDialog({ assignment, onClose, onDone }: DialogProps & { assignment: Assignment }) {
  const api = useApi();
  const sim = useSimulated();
  const formId = useId();
  const form = useForm<ReturnField>({
    fields: RETURN_FIELDS,
    initial: { condition: "", notes: "" },
    validate: validateReturn,
    submit: async (values, { forcedError }): Promise<SubmitResult<ReturnField>> => {
      if (api) {
        try {
          await api.post(`/assignments/${encodeURIComponent(assignment.id)}/return`, { condition: values.condition, notes: values.notes.trim() || null });
          refreshAssignments();
          return { ok: true };
        } catch (error) {
          return apiErrorToSubmitResult<ReturnField>(error, {
            fields: RETURN_FIELDS,
            codes: {
              ASSIGNMENT_NOT_ACTIVE: { title: "Cette affectation n'est plus active", detail: "L'équipement a déjà été retourné ou transféré. Fermez cette fenêtre : la liste va se mettre à jour." },
              ASSIGNMENT_ALREADY_RETURNED: { title: "Ce retour est déjà enregistré", detail: "Fermez cette fenêtre : la liste va se mettre à jour." },
            },
          });
        }
      }
      return forcedError ? { ok: false, formError: SERVER_DOWN } : { ok: true };
    },
    onSuccess: () => onDone(sim("Retour enregistré")),
  });

  return (
    <Shell
      title="Retourner l'équipement"
      description={`« ${assignment.equipmentName ?? "Équipement"} » rendu par ${assignment.assigneeName ?? "son détenteur"}.`}
      onClose={onClose}
      formId={formId}
      submitLabel="Enregistrer le retour"
      submitting={form.submitting}
    >
      <form id={formId} onSubmit={form.handleSubmit} noValidate className="space-y-4">
        {form.formError && (
          <Alert tone="danger" title={form.formError.title}>
            {form.formError.detail}
          </Alert>
        )}
        <Select label="État au retour" required placeholder="Choisir l'état" options={RETURN_OPTIONS} {...form.field("condition")} />
        <Textarea label="Notes" maxLength={1000} rows={3} hint="Facultatif : dommages constatés, accessoires manquants…" {...form.field("notes")} />
      </form>
    </Shell>
  );
}
