import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Building2, Ellipsis, Pencil, Plus, Search, Trash, Trash2 } from "lucide-react";
import { PurgeListDialog } from "../../components/PurgeListDialog";
import { Alert } from "../../components/ui/Alert";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Menu } from "../../components/ui/Menu";
import { Modal } from "../../components/ui/Overlay";
import { Select } from "../../components/ui/Select";
import { Switch } from "../../components/ui/Switch";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { Textarea } from "../../components/ui/Textarea";
import { useToast } from "../../components/ui/Toast";
import { ApiError } from "../../api/http";
import { useMutation } from "../../api/useMutation";
import { useSimulated } from "../../api/useSimulated";
import { invalidateResources, useDepartments, useMockData } from "../../data/providers";
import type { Department } from "../../data/types";
import { apiErrorToSubmitResult } from "../../lib/apiForm";
import { pluralize } from "../../lib/format";
import { useForm, type SubmitResult } from "../../lib/useForm";
import { useApi } from "../../session/SessionProvider";
import { useCan } from "../../session/useCan";
import { DEPARTMENT_FIELDS, sameName, validateDepartment, type DepartmentField } from "./departmentValidation";

const SEARCH_DEBOUNCE_MS = 250;
const STATUS_OPTIONS = [
  { value: "", label: "Tous les départements" },
  { value: "true", label: "Actifs" },
  { value: "false", label: "Inactifs" },
];

/** Création et modification partagent le même formulaire (`POST /departments`, `PATCH /departments/:id`). */
function DepartmentDialog({ department, onClose }: { department?: Department; onClose: () => void }) {
  const { db } = useMockData();
  const { notify } = useToast();
  const api = useApi();
  const sim = useSimulated();
  const formId = useId();
  const editing = Boolean(department);
  const form = useForm<DepartmentField>({
    fields: DEPARTMENT_FIELDS,
    initial: { name: department?.name ?? "", description: department?.description ?? "", isActive: String(department?.isActive ?? true) },
    validate: validateDepartment,
    submit: async (values, { forcedError }): Promise<SubmitResult<DepartmentField>> => {
      // Mode api : création ou modification réelle ; un nom déjà pris est signalé sous le champ.
      if (api) {
        const body = { name: values.name.trim(), description: values.description.trim() === "" ? null : values.description.trim(), isActive: values.isActive === "true" };
        try {
          if (department) await api.patch(`/departments/${encodeURIComponent(department.id)}`, body);
          else await api.post("/departments", body);
          invalidateResources("department");
          invalidateResources("position");
          return { ok: true };
        } catch (error) {
          return apiErrorToSubmitResult<DepartmentField>(error, {
            fields: DEPARTMENT_FIELDS,
            codes: { DEPARTMENT_ALREADY_EXISTS: { field: "name", message: "Un département porte déjà ce nom." } },
          });
        }
      }
      if (forcedError) return { ok: false, formError: { title: "Enregistrement impossible", detail: "Le serveur ne répond pas. Vos saisies sont conservées : réessayez dans un instant." } };
      if (db.departments.some((d) => d.id !== department?.id && sameName(d.name, values.name))) {
        return { ok: false, fieldErrors: { name: "Un département porte déjà ce nom." }, focus: "name" };
      }
      return { ok: true };
    },
    onSuccess: (values) => {
      onClose();
      notify({ tone: "success", title: sim(editing ? "Département modifié" : "Département créé"), description: values.name.trim() });
    },
  });
  const active = form.values.isActive === "true";
  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? "Modifier le département" : "Nouveau département"}
      description={editing ? undefined : "Les postes et les utilisateurs s'y rattachent ensuite."}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form={formId} loading={form.submitting}>
            {editing ? "Enregistrer" : "Créer le département"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={form.handleSubmit} noValidate className="space-y-4">
        {form.formError && (
          <Alert tone="danger" title={form.formError.title}>
            {form.formError.detail}
          </Alert>
        )}
        <Input label="Nom" required autoComplete="off" {...form.field("name")} />
        <Textarea label="Description" maxLength={500} rows={3} hint="Facultatif : rôle du service, périmètre…" {...form.field("description")} />
        <Switch label="Département actif" checked={active} onCheckedChange={(v) => form.setValue("isActive", String(v))} />
      </form>
    </Modal>
  );
}

function DepartmentCard({ department: d, canWrite, onEdit, onDelete }: { department: Department; canWrite: boolean; onEdit: () => void; onDelete: () => void }) {
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary-subtle text-primary-text" aria-hidden="true">
            <Building2 className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-h3 text-text [overflow-wrap:anywhere]">{d.name}</h2>
            <Badge tone={d.isActive ? "success" : "neutral"}>{d.isActive ? "Actif" : "Inactif"}</Badge>
          </div>
        </div>
        {canWrite && (
          <Menu
            triggerLabel={`Actions pour ${d.name}`}
            trigger={<Ellipsis className="size-5" aria-hidden="true" />}
            items={[
              { label: "Modifier", icon: <Pencil className="size-4" aria-hidden="true" />, onSelect: onEdit },
              { label: "Supprimer…", icon: <Trash2 className="size-4" aria-hidden="true" />, danger: true, onSelect: onDelete },
            ]}
          />
        )}
      </div>
      <p className="line-clamp-3 min-h-[3.75rem] text-body text-text-muted">{d.description ?? "Aucune description."}</p>
      <dl className="grid grid-cols-2 gap-3 border-t border-border pt-4">
        <div>
          <dt className="text-caption text-text-muted">Utilisateurs</dt>
          <dd className="text-h3 tabular-nums text-text">{d._count.users}</dd>
        </div>
        <div>
          <dt className="text-caption text-text-muted">Postes</dt>
          <dd className="text-h3 tabular-nums text-text">{d._count.positions}</dd>
        </div>
      </dl>
    </Card>
  );
}

export default function DepartmentsPage() {
  const { db } = useMockData();
  const { notify } = useToast();
  const api = useApi();
  const sim = useSimulated();
  const can = useCan();
  const canWrite = can("organization:write");
  const canPurge = can("list:purge");
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const onSearch = (value: string) => {
    setDraft(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setQ(value.trim());
      setDraft(null);
    }, SEARCH_DEBOUNCE_MS);
  };

  const query = useMemo(() => ({ q: q || undefined, isActive: status === "" ? undefined : status === "true", limit: 100 }), [q, status]);
  const list = useDepartments(query);
  // L'API ne filtre pas sur « actif » : le filtre s'applique ici sur la liste chargée (jusqu'à 100 départements, la limite de l'API).
  const loaded = list.data?.items ?? [];
  const items = status === "" ? loaded : loaded.filter((d) => d.isActive === (status === "true"));
  const total = status === "" ? (list.data?.meta.total ?? 0) : items.length;
  const empty = (list.status === "empty" || (list.data && items.length === 0)) && list.status !== "error";
  const filtered = Boolean(q || status);

  const [dialog, setDialog] = useState<{ kind: "new" } | { kind: "edit"; department: Department } | { kind: "delete"; department: Department } | { kind: "purge"; list: "departments" | "positions" } | null>(null);

  /** Affectations en cours sur le département ou sur l'un de ses postes : l'API refuse alors la suppression. */
  const activeAssignments = (d: Department) => {
    const positions = new Set(db.positions.filter((p) => p.departmentId === d.id).map((p) => p.id));
    return db.assignments.filter((a) => a.status === "ACTIVE" && ((a.assigneeType === "DEPARTMENT" && a.assigneeId === d.id) || (a.assigneeType === "POSITION" && positions.has(a.assigneeId)))).length;
  };

  const target = dialog?.kind === "delete" ? dialog.department : null;
  // Mode mock : le refus est anticipé depuis les affectations fictives. Mode api : c'est l'API qui refuse à la suppression.
  const [refusedCount, setRefusedCount] = useState<number | null>(null);
  const blocking = api ? (refusedCount ?? 0) : target ? activeAssignments(target) : 0;
  const remove = useMutation(async (department: Department) => {
    if (!api) return;
    await api.delete(`/departments/${encodeURIComponent(department.id)}`);
    invalidateResources("department");
    invalidateResources("position");
  });
  const closeDialog = () => {
    setDialog(null);
    setRefusedCount(null);
  };
  async function confirmDelete(department: Department) {
    const result = await remove.run(department);
    if (result.ok) {
      notify({ tone: "success", title: sim(`« ${department.name} » supprimé`) });
      closeDialog();
      return;
    }
    const cause = result.cause instanceof ApiError ? result.cause : null;
    if (cause?.code === "DEPARTMENT_HAS_ACTIVE_ASSIGNMENTS") {
      setRefusedCount((cause.details as { activeAssignments?: number } | undefined)?.activeAssignments ?? 1);
    } else if (cause?.status === 404) {
      notify({ tone: "info", title: "Ce département n'existe plus", description: "La liste va se mettre à jour." });
      invalidateResources("department");
      closeDialog();
    } else if (cause?.status === 403) {
      notify({ tone: "danger", title: "Action non autorisée", description: "Seul un administrateur peut supprimer un département." });
      closeDialog();
    } else {
      notify({ tone: "danger", title: "La suppression n'a pas pu être effectuée", description: "Réessayez dans un instant." });
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-h1 text-text">Départements</h1>
          {list.data && <p className="mt-1 text-body tabular-nums text-text-muted">{pluralize(total, "département")}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {canPurge && (
            <>
              <Button variant="secondary" leadingIcon={<Trash className="size-4" aria-hidden="true" />} onClick={() => setDialog({ kind: "purge", list: "positions" })}>
                Vider les postes
              </Button>
              <Button variant="secondary" leadingIcon={<Trash className="size-4" aria-hidden="true" />} onClick={() => setDialog({ kind: "purge", list: "departments" })}>
                Vider la liste
              </Button>
            </>
          )}
          {canWrite && (
            <Button leadingIcon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setDialog({ kind: "new" })}>
              Nouveau département
            </Button>
          )}
        </div>
      </header>

      <Card>
        <form role="search" aria-label="Filtrer les départements" onSubmit={(e) => e.preventDefault()} className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Input
            label="Rechercher"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder={api ? "Nom du département…" : "Nom ou description…"}
            value={draft ?? q}
            onChange={(e) => onSearch(e.target.value)}
            trailing={<Search className="mr-3 size-5 text-text-subtle" aria-hidden="true" />}
          />
          <Select label="Statut" value={status} onChange={(e) => setStatus(e.target.value)} options={STATUS_OPTIONS} />
        </form>
      </Card>

      {list.status === "loading" && !list.data && (
        <LoadingRegion label="Chargement des départements">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-52 w-full" />
            ))}
          </div>
        </LoadingRegion>
      )}
      {list.status === "error" && (
        <Card padded={false}>
          <ErrorState title="Les départements n'ont pas pu être chargés" onRetry={list.reload} />
        </Card>
      )}
      {empty && (
        <Card padded={false}>
          <EmptyState
            title={filtered ? "Aucun résultat" : "Aucun département"}
            description={filtered ? "Aucun département ne correspond à ces critères." : "Créez le premier département pour organiser les utilisateurs et les postes."}
            action={
              filtered ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQ("");
                    setStatus("");
                  }}
                >
                  Effacer les filtres
                </Button>
              ) : canWrite ? (
                <Button onClick={() => setDialog({ kind: "new" })}>Nouveau département</Button>
              ) : undefined
            }
          />
        </Card>
      )}
      {list.data && items.length > 0 && list.status !== "error" && (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Départements">
          {items.map((d) => (
            <li key={d.id} className="flex">
              <div className="w-full">
                <DepartmentCard department={d} canWrite={canWrite} onEdit={() => setDialog({ kind: "edit", department: d })} onDelete={() => setDialog({ kind: "delete", department: d })} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {dialog?.kind === "new" && <DepartmentDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === "purge" && (
        <PurgeListDialog
          list={dialog.list}
          noun={dialog.list === "departments" ? "département" : "poste"}
          title={dialog.list === "departments" ? "Vider la liste des départements" : "Vider la liste des postes"}
          description={
            dialog.list === "departments"
              ? "Tous les départements et leurs postes sont supprimés, et les utilisateurs sont détachés. C'est refusé tant qu'un équipement est affecté à un département ou à un poste : retournez-le d'abord."
              : "Tous les postes sont supprimés et les utilisateurs sont détachés de leur poste ; les départements sont conservés. C'est refusé tant qu'un équipement est affecté à un poste."
          }
          invalidate={["department", "position", "users"]}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "edit" && <DepartmentDialog department={dialog.department} onClose={() => setDialog(null)} />}
      <Modal
        open={target !== null}
        onClose={closeDialog}
        title={blocking > 0 ? "Suppression impossible" : `Supprimer « ${target?.name ?? ""} » ?`}
        description={
          !target
            ? undefined
            : blocking > 0
              ? `${pluralize(blocking, "équipement")} ${blocking > 1 ? "sont" : "est"} actuellement affecté${blocking > 1 ? "s" : ""} à ce département ou à l'un de ses postes. Retournez-les d'abord.`
              : `${pluralize(target._count.positions, "poste")} ${target._count.positions > 1 ? "seront supprimés" : "sera supprimé"} et ${pluralize(target._count.users, "utilisateur")} ${target._count.users > 1 ? "seront détachés" : "sera détaché"} du département. Cette action est définitive.`
        }
        footer={
          blocking > 0 ? (
            <Button data-autofocus onClick={closeDialog}>
              Compris
            </Button>
          ) : (
            <>
              <Button variant="secondary" data-autofocus onClick={closeDialog}>
                Annuler
              </Button>
              <Button variant="danger" loading={remove.pending} onClick={() => target && void confirmDelete(target)}>
                Supprimer
              </Button>
            </>
          )
        }
      />
    </div>
  );
}
