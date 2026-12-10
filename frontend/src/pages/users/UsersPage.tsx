import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Ellipsis, Plus, Search, ShieldCheck, Trash, UserCheck, UserX } from "lucide-react";
import { PurgeListDialog } from "../../components/PurgeListDialog";
import { Alert } from "../../components/ui/Alert";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Menu } from "../../components/ui/Menu";
import { Modal } from "../../components/ui/Overlay";
import { Pagination } from "../../components/ui/Pagination";
import { PasswordInput } from "../../components/ui/PasswordInput";
import { Select } from "../../components/ui/Select";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { DataTable, type Column } from "../../components/ui/Table";
import { useToast } from "../../components/ui/Toast";
import { ROLE_LABELS } from "../../data/labels";
import { ApiError } from "../../api/http";
import { useMutation } from "../../api/useMutation";
import { useSimulated } from "../../api/useSimulated";
import { invalidateResources, useDepartments, useMockData, usePositions, useUserHoldings, useUsers } from "../../data/providers";
import type { Role, User } from "../../data/types";
import { apiErrorToSubmitResult } from "../../lib/apiForm";
import { pluralize } from "../../lib/format";
import { useForm, type SubmitResult } from "../../lib/useForm";
import { useApi } from "../../session/SessionProvider";
import { useCan } from "../../session/useCan";
import { EMPTY_USER, USER_FIELDS, validateUser, type UserField } from "./userValidation";

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 250;

const ROLE_OPTIONS = (Object.keys(ROLE_LABELS) as Role[]).map((value) => ({ value, label: ROLE_LABELS[value] }));
const ROLE_FILTER = [{ value: "", label: "Tous les rôles" }, ...ROLE_OPTIONS];
const STATUS_FILTER = [
  { value: "", label: "Tous les statuts" },
  { value: "true", label: "Actifs" },
  { value: "false", label: "Inactifs" },
];

const fullName = (u: User) => `${u.firstName} ${u.lastName}`;
const initials = (u: User) => `${u.firstName[0] ?? ""}${u.lastName[0] ?? ""}`.toUpperCase();

/** Le rôle est toujours écrit en toutes lettres : jamais la couleur seule. */
function RoleBadge({ role }: { role: Role }) {
  return <Badge tone={role === "ADMIN" ? "info" : "neutral"}>{ROLE_LABELS[role]}</Badge>;
}

function StatusBadge({ active }: { active: boolean }) {
  return <Badge tone={active ? "success" : "neutral"}>{active ? "Actif" : "Inactif"}</Badge>;
}

/** Création par un administrateur (`POST /users`) : le rôle est choisi, le rattachement facultatif. */
function NewUserDialog({ onClose }: { onClose: () => void }) {
  const { db } = useMockData();
  const { notify } = useToast();
  const api = useApi();
  const sim = useSimulated();
  const formId = useId();
  // Départements et postes proposés : jeux fictifs en mode mock (l'aperçu ?etat=erreur concerne l'envoi), API en mode api.
  const departmentsRes = useDepartments({ limit: 100 });
  const positionsRes = usePositions();
  const departments = api ? (departmentsRes.data?.items ?? []) : db.departments;
  const allPositions = api ? (positionsRes.data ?? []) : db.positions;
  const form = useForm<UserField>({
    fields: USER_FIELDS,
    initial: EMPTY_USER,
    validate: validateUser((id) => allPositions.find((p) => p.id === id)?.departmentId),
    submit: async (values, { forcedError }): Promise<SubmitResult<UserField>> => {
      // Mode api : création réelle par l'administrateur (le rôle est choisi, le rattachement facultatif).
      if (api) {
        const optional = (v: string) => (v.trim() === "" ? null : v.trim());
        try {
          await api.post("/users", {
            email: values.email.trim(),
            password: values.password,
            firstName: values.firstName.trim(),
            lastName: values.lastName.trim(),
            role: values.role,
            phone: optional(values.phone),
            country: optional(values.country),
            departmentId: values.departmentId === "" ? null : values.departmentId,
            positionId: values.positionId === "" ? null : values.positionId,
          });
          invalidateResources("users");
          return { ok: true };
        } catch (error) {
          return apiErrorToSubmitResult<UserField>(error, {
            fields: USER_FIELDS,
            codes: { EMAIL_ALREADY_USED: { field: "email", message: "Cet e-mail est déjà utilisé." } },
          });
        }
      }
      if (forcedError) return { ok: false, formError: { title: "Création impossible", detail: "Le serveur ne répond pas. Vos saisies sont conservées : réessayez dans un instant." } };
      if (db.users.some((u) => u.email.toLowerCase() === values.email.trim().toLowerCase())) {
        return { ok: false, fieldErrors: { email: "Cet e-mail est déjà utilisé." }, focus: "email" };
      }
      return { ok: true };
    },
    onSuccess: (values) => {
      onClose();
      notify({ tone: "success", title: sim("Utilisateur créé"), description: `${values.firstName.trim()} ${values.lastName.trim()}` });
    },
  });
  const positions = allPositions.filter((p) => p.departmentId === form.values.departmentId);
  const departmentField = form.field("departmentId");

  return (
    <Modal
      open
      onClose={onClose}
      title="Nouvel utilisateur"
      description="Le compte est créé actif, avec le mot de passe saisi ici."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form={formId} loading={form.submitting}>
            Créer l'utilisateur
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
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Prénom" required autoComplete="off" {...form.field("firstName")} />
          <Input label="Nom" required autoComplete="off" {...form.field("lastName")} />
        </div>
        <Input label="Adresse e-mail" type="email" required autoComplete="off" {...form.field("email")} />
        <PasswordInput label="Mot de passe" required autoComplete="new-password" hint="8 caractères au minimum." {...form.field("password")} />
        <Select label="Rôle" required options={ROLE_OPTIONS} {...form.field("role")} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Téléphone" type="tel" autoComplete="off" {...form.field("phone")} />
          <Input label="Pays" autoComplete="off" {...form.field("country")} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Département"
            options={[{ value: "", label: "Aucun département" }, ...departments.filter((d) => d.isActive).map((d) => ({ value: d.id, label: d.name }))]}
            {...departmentField}
            onChange={(e) => {
              departmentField.onChange(e);
              form.setValue("positionId", ""); // le poste précédent n'appartient plus au département
            }}
          />
          <Select
            label="Poste"
            disabled={form.values.departmentId === ""}
            hint={form.values.departmentId === "" ? "Choisissez d'abord un département." : undefined}
            options={[{ value: "", label: "Aucun poste" }, ...positions.map((p) => ({ value: p.id, label: p.name }))]}
            {...form.field("positionId")}
          />
        </div>
      </form>
    </Modal>
  );
}

/** Changement de rôle (`PATCH /users/:id/role`) : le dernier administrateur actif ne peut pas être rétrogradé. */
function RoleDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const { db } = useMockData();
  const { notify } = useToast();
  const api = useApi();
  const sim = useSimulated();
  const formId = useId();
  const lastAdmin = user.role === "ADMIN" && user.isActive && db.users.filter((u) => u.role === "ADMIN" && u.isActive).length === 1;
  const form = useForm<"role">({
    fields: ["role"],
    initial: { role: user.role },
    validate: (v) => (v.role === "" ? { role: "Choisissez un rôle." } : {}),
    submit: async (values, { forcedError }): Promise<SubmitResult<"role">> => {
      if (api) {
        try {
          await api.patch(`/users/${encodeURIComponent(user.id)}/role`, { role: values.role });
          invalidateResources("users");
          return { ok: true };
        } catch (error) {
          return apiErrorToSubmitResult<"role">(error, {
            fields: ["role"],
            codes: { LAST_ADMIN_PROTECTED: { title: "Modification refusée", detail: "Il s'agit du dernier administrateur actif : nommez d'abord un autre administrateur." } },
          });
        }
      }
      if (forcedError) return { ok: false, formError: { title: "Modification impossible", detail: "Le serveur ne répond pas. Réessayez dans un instant." } };
      if (lastAdmin && values.role !== "ADMIN") {
        return { ok: false, formError: { title: "Modification refusée", detail: "Il s'agit du dernier administrateur actif : nommez d'abord un autre administrateur." } };
      }
      return { ok: true };
    },
    onSuccess: (values) => {
      onClose();
      notify({ tone: "success", title: sim(`Rôle de ${fullName(user)} : ${ROLE_LABELS[values.role as Role]}`) });
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title="Modifier le rôle"
      description={`${fullName(user)} · ${user.email}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form={formId} loading={form.submitting}>
            Enregistrer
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
        <Select label="Rôle" required options={ROLE_OPTIONS} {...form.field("role")} />
      </form>
    </Modal>
  );
}

export default function UsersPage() {
  const { db } = useMockData();
  const { notify } = useToast();
  const api = useApi();
  const sim = useSimulated();
  const can = useCan();
  const canWrite = can("users:write");
  const canPurge = can("list:purge");
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<string | null>(null);
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const onSearch = (value: string) => {
    setDraft(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setQ(value.trim());
      setPage(1);
      setDraft(null);
    }, SEARCH_DEBOUNCE_MS);
  };

  const query = useMemo(
    () => ({ q: q || undefined, role: (role || undefined) as Role | undefined, isActive: status === "" ? undefined : status === "true", page, limit: PAGE_SIZE }),
    [q, role, status, page],
  );
  const list = useUsers(query);
  const items = list.data?.items ?? [];
  const meta = list.data?.meta;
  const empty = (list.status === "empty" || (list.data && items.length === 0)) && list.status !== "error";
  const filtered = Boolean(q || role || status);

  const [dialog, setDialog] = useState<{ kind: "new" } | { kind: "role"; user: User } | { kind: "toggle"; user: User } | { kind: "purge" } | null>(null);
  const toggleTarget = dialog?.kind === "toggle" ? dialog.user : null;

  const activeAdmins = db.users.filter((u) => u.role === "ADMIN" && u.isActive).length;
  /**
   * Mode mock : raison pour laquelle l'API refuserait de désactiver cet utilisateur, anticipée depuis les jeux fictifs.
   * Mode api : on ne devine rien, c'est la réponse du serveur qui décide (voir `apiRefusal`).
   */
  const deactivationBlock = (u: User): string | null => {
    if (api) return null;
    if (!u.isActive) return null;
    const held = db.assignments.filter((a) => a.status === "ACTIVE" && a.assigneeType === "USER" && a.assigneeId === u.id).length;
    if (held > 0) return `${pluralize(held, "équipement")} ${held > 1 ? "sont" : "est"} actuellement affecté${held > 1 ? "s" : ""} à cet utilisateur. Retournez-les ou transférez-les d'abord.`;
    if (u.role === "ADMIN" && activeAdmins === 1) return "Il s'agit du dernier administrateur actif : nommez d'abord un autre administrateur.";
    return null;
  };
  const [apiRefusal, setApiRefusal] = useState<string | null>(null);
  const block = apiRefusal ?? (toggleTarget ? deactivationBlock(toggleTarget) : null);
  // Information (non bloquante) : l'API autorise la désactivation d'un compte qui détient encore du matériel.
  const holdings = useUserHoldings(api && toggleTarget?.isActive ? toggleTarget.id : null);
  const held = api && toggleTarget?.isActive ? (holdings.data ?? 0) : 0;
  const toggle = useMutation(async (user: User) => {
    if (!api) return;
    await api.post(`/users/${encodeURIComponent(user.id)}/${user.isActive ? "deactivate" : "reactivate"}`);
    invalidateResources("users");
  });
  const closeToggle = () => {
    setDialog(null);
    setApiRefusal(null);
  };
  async function confirmToggle(user: User) {
    const result = await toggle.run(user);
    if (result.ok) {
      notify({ tone: "success", title: sim(`${fullName(user)} ${user.isActive ? "désactivé" : "réactivé"}`) });
      closeToggle();
      return;
    }
    const cause = result.cause instanceof ApiError ? result.cause : null;
    if (cause?.code === "LAST_ADMIN_PROTECTED") setApiRefusal("Il s'agit du dernier administrateur actif : nommez d'abord un autre administrateur.");
    else if (cause?.status === 404) {
      notify({ tone: "info", title: "Ce compte n'existe plus", description: "La liste va se mettre à jour." });
      invalidateResources("users");
      closeToggle();
    } else if (cause?.status === 403) {
      notify({ tone: "danger", title: "Action non autorisée", description: "Seul un administrateur peut modifier un compte." });
      closeToggle();
    } else notify({ tone: "danger", title: "L'opération n'a pas pu être effectuée", description: "Réessayez dans un instant." });
  }

  const columns: Column<User>[] = [
    {
      key: "name",
      header: "Utilisateur",
      className: "sm:min-w-[16rem]",
      cell: (u) => (
        <span className="flex items-center gap-3">
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-caption font-medium text-text-muted">
            {initials(u)}
          </span>
          <span className="flex min-w-0 flex-col">
            <span>{fullName(u)}</span>
            <span className="text-caption font-normal text-text-muted [overflow-wrap:anywhere]">{u.email}</span>
          </span>
        </span>
      ),
    },
    { key: "department", header: "Département", cell: (u) => u.department?.name ?? "—", hideOnTablet: true },
    { key: "role", header: "Rôle", cell: (u) => <RoleBadge role={u.role} />, className: "sm:whitespace-nowrap" },
    { key: "status", header: "Statut", cell: (u) => <StatusBadge active={u.isActive} />, className: "sm:whitespace-nowrap" },
    // Création, rôle et désactivation sont réservés aux administrateurs (un responsable consulte seulement).
    ...(canWrite
      ? [
          {
            key: "actions",
            header: "Actions",
            align: "right" as const,
            cell: (u: User) => (
              <Menu
                triggerLabel={`Actions pour ${fullName(u)}`}
                trigger={<Ellipsis className="size-5" aria-hidden="true" />}
                items={[
                  { label: "Modifier le rôle", icon: <ShieldCheck className="size-4" aria-hidden="true" />, onSelect: () => setDialog({ kind: "role", user: u }) },
                  u.isActive
                    ? { label: "Désactiver…", icon: <UserX className="size-4" aria-hidden="true" />, danger: true, onSelect: () => setDialog({ kind: "toggle", user: u }) }
                    : { label: "Réactiver…", icon: <UserCheck className="size-4" aria-hidden="true" />, onSelect: () => setDialog({ kind: "toggle", user: u }) },
                ]}
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-h1 text-text">Utilisateurs</h1>
          {meta && <p className="mt-1 text-body tabular-nums text-text-muted">{pluralize(meta.total, filtered ? "résultat" : "utilisateur")}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {canPurge && (
            <Button variant="secondary" leadingIcon={<Trash className="size-4" aria-hidden="true" />} onClick={() => setDialog({ kind: "purge" })}>
              Vider la liste
            </Button>
          )}
          {canWrite && (
            <Button leadingIcon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setDialog({ kind: "new" })}>
              Nouvel utilisateur
            </Button>
          )}
        </div>
      </header>

      <Card>
        <form role="search" aria-label="Filtrer les utilisateurs" onSubmit={(e) => e.preventDefault()} className="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <Input
            label="Rechercher"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder={api ? "Nom ou e-mail…" : "Nom, e-mail, département…"}
            value={draft ?? q}
            onChange={(e) => onSearch(e.target.value)}
            trailing={<Search className="mr-3 size-5 text-text-subtle" aria-hidden="true" />}
          />
          <Select
            label="Rôle"
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setPage(1);
            }}
            options={ROLE_FILTER}
          />
          <Select
            label="Statut"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            options={STATUS_FILTER}
          />
        </form>
      </Card>

      {list.status === "loading" && !list.data && (
        <LoadingRegion label="Chargement des utilisateurs">
          <Card padded={false}>
            <ul className="divide-y divide-border">
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="flex items-center gap-4 p-4">
                  <Skeleton className="size-10 shrink-0 rounded-full" />
                  <Skeleton className="h-4 w-1/2" />
                </li>
              ))}
            </ul>
          </Card>
        </LoadingRegion>
      )}
      {list.status === "error" && (
        <Card padded={false}>
          <ErrorState title="Les utilisateurs n'ont pas pu être chargés" onRetry={list.reload} />
        </Card>
      )}
      {empty && (
        <Card padded={false}>
          <EmptyState
            title={filtered ? "Aucun résultat" : "Aucun utilisateur"}
            description={filtered ? "Aucun utilisateur ne correspond à ces critères." : "Créez le premier compte pour donner accès à la plateforme."}
            action={
              filtered ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQ("");
                    setRole("");
                    setStatus("");
                  }}
                >
                  Effacer les filtres
                </Button>
              ) : canWrite ? (
                <Button onClick={() => setDialog({ kind: "new" })}>Nouvel utilisateur</Button>
              ) : undefined
            }
          />
        </Card>
      )}
      {list.data && items.length > 0 && list.status !== "error" && (
        <div className="flex flex-col gap-4">
          <DataTable caption="Liste des utilisateurs" columns={columns} rows={items} rowKey={(u) => u.id} />
          {meta && (
            <div className="flex flex-col gap-3">
              <p className="text-caption tabular-nums text-text-muted">
                Affichage de {(meta.page - 1) * meta.limit + 1} à {(meta.page - 1) * meta.limit + items.length} sur {pluralize(meta.total, "utilisateur")}
              </p>
              <Pagination page={meta.page} pageCount={meta.totalPages} onPageChange={setPage} />
            </div>
          )}
        </div>
      )}

      {dialog?.kind === "new" && <NewUserDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === "purge" && (
        <PurgeListDialog
          list="users"
          noun="utilisateur"
          title="Vider la liste des utilisateurs"
          description="Tous les comptes sont supprimés, sauf les administrateurs et le vôtre. C'est refusé tant qu'un de ces comptes détient du matériel : retournez-le d'abord."
          invalidate={["users"]}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "role" && <RoleDialog user={dialog.user} onClose={() => setDialog(null)} />}
      <Modal
        open={toggleTarget !== null}
        onClose={closeToggle}
        title={block ? "Désactivation impossible" : toggleTarget?.isActive ? `Désactiver ${toggleTarget ? fullName(toggleTarget) : ""} ?` : `Réactiver ${toggleTarget ? fullName(toggleTarget) : ""} ?`}
        description={
          !toggleTarget
            ? undefined
            : block
              ? block
              : toggleTarget.isActive
                ? `Le compte ne pourra plus se connecter. Son historique est conservé et vous pourrez le réactiver.${held > 0 ? ` ${pluralize(held, "équipement")} ${held > 1 ? "restent affectés" : "reste affecté"} à ce compte : pensez à ${held > 1 ? "les" : "le"} retourner ou à ${held > 1 ? "les" : "le"} transférer.` : ""}`
                : "Le compte pourra de nouveau se connecter."
        }
        footer={
          block ? (
            <Button data-autofocus onClick={closeToggle}>
              Compris
            </Button>
          ) : (
            <>
              <Button variant="secondary" data-autofocus onClick={closeToggle}>
                Annuler
              </Button>
              <Button variant={toggleTarget?.isActive ? "danger" : "primary"} loading={toggle.pending} onClick={() => toggleTarget && void confirmToggle(toggleTarget)}>
                {toggleTarget?.isActive ? "Désactiver" : "Réactiver"}
              </Button>
            </>
          )
        }
      />
    </div>
  );
}
