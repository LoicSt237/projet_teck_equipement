import { useId, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Alert } from "../../components/ui/Alert";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Overlay";
import { Pagination } from "../../components/ui/Pagination";
import { Select } from "../../components/ui/Select";
import { Progress } from "../../components/ui/Progress";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { DataTable, type Column } from "../../components/ui/Table";
import { Tabs } from "../../components/ui/Tabs";
import { useToast } from "../../components/ui/Toast";
import { INVENTORY_STATUS_LABELS } from "../../data/labels";
import { invalidateResources, useDepartments, useInventories } from "../../data/providers";
import type { Inventory, InventoryStatus } from "../../data/types";
import { formatDate, pluralize } from "../../lib/format";
import { useSimulated } from "../../api/useSimulated";
import { apiErrorToSubmitResult } from "../../lib/apiForm";
import { useForm, type SubmitResult } from "../../lib/useForm";
import { useApi } from "../../session/SessionProvider";
import { useCan } from "../../session/useCan";
import { CAMPAIGN_FIELDS, validateCampaign, type CampaignField } from "./inventoryValidation";

const PAGE_SIZE = 20;
type Tab = InventoryStatus | "ALL";
const TABS: Array<{ value: Tab; label: string }> = [
  { value: "IN_PROGRESS", label: "En cours" },
  { value: "COMPLETED", label: "Clôturées" },
  { value: "ALL", label: "Toutes" },
];

/** Avancement d'une campagne : retrouvés sur total (les totaux de l'API ne distinguent pas « introuvable » de « à contrôler »). */
function Advancement({ inventory: i }: { inventory: Inventory }) {
  const { total, found } = i.totals;
  if (total === 0) return <span className="text-text-muted">Aucun équipement ajouté</span>;
  return (
    <span className="flex min-w-[10rem] flex-col gap-1">
      <Progress value={found} max={total} label={`Avancement de « ${i.title} »`} tone={found === total ? "success" : "primary"} />
      <span className="text-caption tabular-nums text-text-muted">
        {found} sur {pluralize(total, "équipement")} retrouvé{found > 1 ? "s" : ""}
      </span>
    </span>
  );
}

const columns: Column<Inventory>[] = [
  { key: "title", header: "Campagne", className: "sm:min-w-[16rem]", cell: (i) => <span className="[overflow-wrap:anywhere]">{i.title}</span> },
  {
    key: "status",
    header: "Statut",
    className: "sm:whitespace-nowrap",
    cell: (i) => <Badge tone={i.status === "IN_PROGRESS" ? "info" : "success"}>{INVENTORY_STATUS_LABELS[i.status]}</Badge>,
  },
  { key: "start", header: "Début", cell: (i) => formatDate(i.startedAt), className: "sm:whitespace-nowrap", hideOnTablet: true },
  { key: "end", header: "Clôture", cell: (i) => (i.endedAt ? formatDate(i.endedAt) : "—"), className: "sm:whitespace-nowrap", hideOnTablet: true },
  { key: "progress", header: "Avancement", cell: (i) => <Advancement inventory={i} /> },
];

function NewCampaignDialog({ onClose }: { onClose: () => void }) {
  const { notify } = useToast();
  const navigate = useNavigate();
  const api = useApi();
  const sim = useSimulated();
  const formId = useId();
  const createdId = useRef<string | null>(null);
  const expected = useRef<number | null>(null);
  const departments = useDepartments({ limit: 100 });
  const form = useForm<CampaignField>({
    fields: CAMPAIGN_FIELDS,
    initial: { title: "", departmentId: "" },
    validate: validateCampaign,
    submit: async (values, { forcedError }): Promise<SubmitResult<CampaignField>> => {
      // Mode api : création réelle ; la campagne est vide, on l'ouvre ensuite pour y ajouter les équipements à contrôler.
      if (api) {
        try {
          const { data } = await api.post<{ id: string; totals: { total: number } }>("/inventories", { title: values.title.trim(), ...(values.departmentId ? { departmentId: values.departmentId } : {}) });
          createdId.current = data.id;
          expected.current = values.departmentId ? data.totals.total : null;
          invalidateResources("inventor");
          return { ok: true };
        } catch (error) {
          return apiErrorToSubmitResult<CampaignField>(error, { fields: CAMPAIGN_FIELDS });
        }
      }
      return forcedError ? { ok: false, formError: { title: "Création impossible", detail: "Le serveur ne répond pas. Votre titre est conservé : réessayez dans un instant." } } : { ok: true };
    },
    onSuccess: (values) => {
      onClose();
      const service = expected.current === null ? "" : expected.current === 0 ? " · aucun équipement n'est affecté à ce service" : ` · ${pluralize(expected.current, "équipement attendu", "équipements attendus")}`;
      notify({ tone: "success", title: sim("Campagne créée"), description: `${values.title.trim()}${service}` });
      if (createdId.current) navigate(`/inventaires/${createdId.current}`);
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title="Nouvelle campagne d'inventaire"
      description="Pour un service, les équipements qui lui sont affectés sont ajoutés automatiquement ; sinon, vous ajouterez ensuite les équipements à contrôler."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form={formId} loading={form.submitting}>
            Créer la campagne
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
        <Input label="Titre" required autoComplete="off" placeholder="Inventaire annuel 2026" {...form.field("title")} />
        <Select
          label="Service (facultatif)"
          hint="Équipements affectés au service, à ses postes ou à ses utilisateurs."
          options={[{ value: "", label: "Aucun : campagne libre" }, ...(departments.data?.items ?? []).filter((d) => d.isActive).map((d) => ({ value: d.id, label: d.name }))]}
          {...form.field("departmentId")}
        />
      </form>
    </Modal>
  );
}

function ListSkeleton() {
  return (
    <LoadingRegion label="Chargement des campagnes">
      <Card padded={false}>
        <ul className="divide-y divide-border">
          {Array.from({ length: 4 }, (_, i) => (
            <li key={i} className="flex items-center gap-4 p-4">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="ml-auto h-5 w-24" />
            </li>
          ))}
        </ul>
      </Card>
    </LoadingRegion>
  );
}

export default function InventoriesPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("IN_PROGRESS");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const canWrite = useCan()("inventory:write");
  const list = useInventories({ status: tab === "ALL" ? undefined : tab, page, limit: PAGE_SIZE });
  const items = list.data?.items ?? [];
  const meta = list.data?.meta;
  const empty = (list.status === "empty" || (list.data && items.length === 0)) && list.status !== "error";

  const content = (
    <div className="flex flex-col gap-4">
      {list.status === "loading" && !list.data && <ListSkeleton />}
      {list.status === "error" && (
        <Card padded={false}>
          <ErrorState title="Les campagnes n'ont pas pu être chargées" onRetry={list.reload} />
        </Card>
      )}
      {empty && (
        <Card padded={false}>
          <EmptyState
            title={tab === "COMPLETED" ? "Aucune campagne clôturée" : tab === "IN_PROGRESS" ? "Aucune campagne en cours" : "Aucune campagne d'inventaire"}
            description="Une campagne permet de contrôler, équipement par équipement, que le matériel est bien là."
            action={canWrite ? <Button onClick={() => setCreating(true)}>Nouvelle campagne</Button> : undefined}
          />
        </Card>
      )}
      {list.data && items.length > 0 && list.status !== "error" && (
        <>
          <DataTable caption="Campagnes d'inventaire" columns={columns} rows={items} rowKey={(i) => i.id} onRowClick={(i) => navigate(`/inventaires/${i.id}`)} />
          {meta && <Pagination page={meta.page} pageCount={meta.totalPages} onPageChange={setPage} />}
        </>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-h1 text-text">Inventaires</h1>
          {meta && <p className="mt-1 text-body tabular-nums text-text-muted">{pluralize(meta.total, "campagne")}</p>}
        </div>
        {canWrite && (
          <Button leadingIcon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setCreating(true)}>
            Nouvelle campagne
          </Button>
        )}
      </header>
      <Tabs
        label="Statut des campagnes"
        value={tab}
        onValueChange={(v) => {
          setTab(v as Tab);
          setPage(1);
        }}
        items={TABS.map((t) => ({ value: t.value, label: t.label, content: t.value === tab ? content : null }))}
      />
      {creating && <NewCampaignDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
