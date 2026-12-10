import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Ellipsis, Pencil, Plus, Search, Trash, Trash2, Upload } from "lucide-react";
import { PurgeListDialog } from "../../components/PurgeListDialog";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Menu } from "../../components/ui/Menu";
import { Modal } from "../../components/ui/Overlay";
import { Pagination } from "../../components/ui/Pagination";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { DataTable, type Column } from "../../components/ui/Table";
import { Textarea } from "../../components/ui/Textarea";
import { useToast } from "../../components/ui/Toast";
import { ApiError } from "../../api/http";
import { useMutation } from "../../api/useMutation";
import { useSimulated } from "../../api/useSimulated";
import { invalidateResources, useCategoryList, useMockData } from "../../data/providers";
import type { Category } from "../../data/types";
import { apiErrorToSubmitResult } from "../../lib/apiForm";
import { pluralize } from "../../lib/format";
import { useForm, type FieldErrors, type SubmitResult } from "../../lib/useForm";
import { useApi } from "../../session/SessionProvider";
import { useCan } from "../../session/useCan";
import { ImportCategoriesDialog } from "./ImportCategoriesDialog";

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 250;
const FIELDS = ["name", "description"] as const;
type Field = (typeof FIELDS)[number];

/** Règles de l'API : nom de 2 à 100 caractères, description de 500 au plus. */
function validate(values: Record<Field, string>): FieldErrors<Field> {
  const errors: FieldErrors<Field> = {};
  const name = values.name.trim();
  if (name === "") errors.name = "Le nom est obligatoire.";
  else if (name.length < 2) errors.name = "Le nom doit contenir au moins 2 caractères.";
  else if (name.length > 100) errors.name = "Le nom ne peut pas dépasser 100 caractères.";
  if (values.description.length > 500) errors.description = "La description ne peut pas dépasser 500 caractères.";
  return errors;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Création et modification partagent le même formulaire (`POST /categories`, `PATCH /categories/:id`). */
function CategoryDialog({ category, onClose }: { category?: Category; onClose: () => void }) {
  const { db } = useMockData();
  const { notify } = useToast();
  const api = useApi();
  const sim = useSimulated();
  const formId = useId();
  const editing = Boolean(category);
  const form = useForm<Field>({
    fields: FIELDS,
    initial: { name: category?.name ?? "", description: category?.description ?? "" },
    validate,
    submit: async (values, { forcedError }): Promise<SubmitResult<Field>> => {
      if (api) {
        const body = { name: values.name.trim(), description: values.description.trim() === "" ? null : values.description.trim() };
        try {
          if (category) await api.patch(`/categories/${encodeURIComponent(category.id)}`, body);
          else await api.post("/categories", body);
          invalidateResources("categories");
          return { ok: true };
        } catch (error) {
          return apiErrorToSubmitResult<Field>(error, {
            fields: FIELDS,
            codes: { CATEGORY_ALREADY_EXISTS: { field: "name", message: "Une catégorie porte déjà ce nom." } },
          });
        }
      }
      if (forcedError) return { ok: false, formError: { title: "Enregistrement impossible", detail: "Le serveur ne répond pas. Vos saisies sont conservées : réessayez dans un instant." } };
      if (db.categories.some((c) => c.id !== category?.id && sameName(c.name, values.name))) {
        return { ok: false, fieldErrors: { name: "Une catégorie porte déjà ce nom." }, focus: "name" };
      }
      return { ok: true };
    },
    onSuccess: (values) => {
      onClose();
      notify({ tone: "success", title: sim(editing ? "Catégorie modifiée" : "Catégorie créée"), description: values.name.trim() });
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? "Modifier la catégorie" : "Nouvelle catégorie"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form={formId} loading={form.submitting}>
            {editing ? "Enregistrer" : "Créer la catégorie"}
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
        <Textarea label="Description" maxLength={500} rows={3} hint="Facultatif." {...form.field("description")} />
      </form>
    </Modal>
  );
}

type Dialog = { kind: "new" } | { kind: "edit"; category: Category } | { kind: "delete"; category: Category } | { kind: "import" } | { kind: "purge" } | null;

export default function CategoriesPage() {
  const { db } = useMockData();
  const { notify } = useToast();
  const api = useApi();
  const sim = useSimulated();
  const can = useCan();
  const canWrite = can("category:write");
  const canPurge = can("list:purge");
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<string | null>(null);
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

  const query = useMemo(() => ({ q: q || undefined, page, limit: PAGE_SIZE }), [q, page]);
  const list = useCategoryList(query);
  const items = list.data?.items ?? [];
  const meta = list.data?.meta;
  const empty = (list.status === "empty" || (list.data && items.length === 0)) && list.status !== "error";
  const [dialog, setDialog] = useState<Dialog>(null);

  const target = dialog?.kind === "delete" ? dialog.category : null;
  // Mode mock : le refus est anticipé depuis les équipements fictifs. Mode api : c'est l'API qui refuse (CATEGORY_IN_USE).
  const [refusedCount, setRefusedCount] = useState<number | null>(null);
  const mockCount = target ? db.equipments.filter((e) => e.categoryId === target.id).length : 0;
  const blocking = api ? (refusedCount ?? 0) : mockCount;
  const remove = useMutation(async (category: Category) => {
    if (!api) return;
    await api.delete(`/categories/${encodeURIComponent(category.id)}`);
    invalidateResources("categories");
  });
  const closeDelete = () => {
    setDialog(null);
    setRefusedCount(null);
  };
  async function confirmDelete(category: Category) {
    const result = await remove.run(category);
    if (result.ok) {
      notify({ tone: "success", title: sim(`« ${category.name} » supprimée`) });
      closeDelete();
      return;
    }
    const cause = result.cause instanceof ApiError ? result.cause : null;
    if (cause?.code === "CATEGORY_IN_USE") setRefusedCount((cause.details as { equipmentCount?: number } | undefined)?.equipmentCount ?? 1);
    else if (cause?.status === 404) {
      notify({ tone: "info", title: "Cette catégorie n'existe plus", description: "La liste va se mettre à jour." });
      invalidateResources("categories");
      closeDelete();
    } else if (cause?.status === 403) {
      notify({ tone: "danger", title: "Action non autorisée", description: "Seul un administrateur peut supprimer une catégorie." });
      closeDelete();
    } else notify({ tone: "danger", title: "La suppression n'a pas pu être effectuée", description: "Réessayez dans un instant." });
  }

  const columns: Column<Category>[] = [
    { key: "name", header: "Catégorie", cell: (c) => <span className="font-medium text-text [overflow-wrap:anywhere]">{c.name}</span> },
    { key: "description", header: "Description", cell: (c) => <span className="line-clamp-2 text-text-muted">{c.description ?? "—"}</span>, hideOnTablet: true },
    { key: "count", header: "Équipements", align: "right", cell: (c) => <span className="tabular-nums">{c.equipmentCount ?? 0}</span> },
    ...(canWrite
      ? [
          {
            key: "actions",
            header: "Actions",
            align: "right" as const,
            cell: (c: Category) => (
              <Menu
                triggerLabel={`Actions pour ${c.name}`}
                trigger={<Ellipsis className="size-5" aria-hidden="true" />}
                items={[
                  { label: "Modifier", icon: <Pencil className="size-4" aria-hidden="true" />, onSelect: () => setDialog({ kind: "edit", category: c }) },
                  { label: "Supprimer…", icon: <Trash2 className="size-4" aria-hidden="true" />, danger: true, onSelect: () => setDialog({ kind: "delete", category: c }) },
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
          <h1 className="text-h1 text-text">Catégories</h1>
          {meta && <p className="mt-1 text-body tabular-nums text-text-muted">{pluralize(meta.total, "catégorie")}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {canWrite && (
            <Button variant="secondary" leadingIcon={<Upload className="size-4" aria-hidden="true" />} onClick={() => setDialog({ kind: "import" })}>
              Importer
            </Button>
          )}
          {canPurge && (
            <Button variant="secondary" leadingIcon={<Trash className="size-4" aria-hidden="true" />} onClick={() => setDialog({ kind: "purge" })}>
              Vider la liste
            </Button>
          )}
          {canWrite && (
            <Button leadingIcon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setDialog({ kind: "new" })}>
              Nouvelle catégorie
            </Button>
          )}
        </div>
      </header>

      <Card>
        <form role="search" aria-label="Filtrer les catégories" onSubmit={(e) => e.preventDefault()}>
          <Input
            label="Rechercher"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder="Nom de la catégorie…"
            value={draft ?? q}
            onChange={(e) => onSearch(e.target.value)}
            trailing={<Search className="mr-3 size-5 text-text-subtle" aria-hidden="true" />}
          />
        </form>
      </Card>

      {list.status === "loading" && !list.data && (
        <LoadingRegion label="Chargement des catégories">
          <Card padded={false}>
            <ul className="divide-y divide-border">
              {Array.from({ length: 5 }, (_, i) => (
                <li key={i} className="flex items-center gap-4 p-4">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="ml-auto h-4 w-16" />
                </li>
              ))}
            </ul>
          </Card>
        </LoadingRegion>
      )}
      {list.status === "error" && (
        <Card padded={false}>
          <ErrorState title="Les catégories n'ont pas pu être chargées" onRetry={list.reload} />
        </Card>
      )}
      {empty && (
        <Card padded={false}>
          <EmptyState
            title={q ? "Aucun résultat" : "Aucune catégorie"}
            description={q ? "Aucune catégorie ne correspond à cette recherche." : "Créez la première catégorie, ou importez-les depuis un fichier."}
            action={
              q ? (
                <Button variant="secondary" onClick={() => { setQ(""); setPage(1); }}>
                  Effacer la recherche
                </Button>
              ) : canWrite ? (
                <Button onClick={() => setDialog({ kind: "new" })}>Nouvelle catégorie</Button>
              ) : undefined
            }
          />
        </Card>
      )}
      {list.data && items.length > 0 && list.status !== "error" && (
        <div className="flex flex-col gap-4">
          <DataTable caption="Liste des catégories" columns={columns} rows={items} rowKey={(c) => c.id} />
          {meta && <Pagination page={meta.page} pageCount={meta.totalPages} onPageChange={setPage} />}
        </div>
      )}

      {dialog?.kind === "new" && <CategoryDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === "edit" && <CategoryDialog category={dialog.category} onClose={() => setDialog(null)} />}
      {dialog?.kind === "import" && <ImportCategoriesDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === "purge" && (
        <PurgeListDialog
          list="categories"
          noun="catégorie"
          feminine
          title="Vider la liste des catégories"
          description="Toutes les catégories sont supprimées. C'est refusé tant qu'il reste des équipements : videz d'abord la liste des équipements."
          invalidate={["categories"]}
          onClose={() => setDialog(null)}
        />
      )}
      <Modal
        open={target !== null}
        onClose={closeDelete}
        title={blocking > 0 ? "Suppression impossible" : `Supprimer « ${target?.name ?? ""} » ?`}
        description={
          !target
            ? undefined
            : blocking > 0
              ? `Cette catégorie est utilisée par ${pluralize(blocking, "équipement")}. Changez leur catégorie ou supprimez-les d'abord.`
              : "La catégorie est supprimée définitivement."
        }
        footer={
          blocking > 0 ? (
            <Button data-autofocus onClick={closeDelete}>
              Compris
            </Button>
          ) : (
            <>
              <Button variant="secondary" data-autofocus onClick={closeDelete}>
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
