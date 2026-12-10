import { useId, useState } from "react";
import { Check, CircleHelp, MapPin, X } from "lucide-react";
import { useParams } from "react-router-dom";
import { Alert } from "../../components/ui/Alert";
import { Badge } from "../../components/ui/Badge";
import { Breadcrumb } from "../../components/ui/Breadcrumb";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Modal } from "../../components/ui/Overlay";
import { Progress } from "../../components/ui/Progress";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { DataTable, type Column } from "../../components/ui/Table";
import { Tabs } from "../../components/ui/Tabs";
import { Textarea } from "../../components/ui/Textarea";
import { useToast } from "../../components/ui/Toast";
import { INVENTORY_STATUS_LABELS } from "../../data/labels";
import { invalidateResources, useInventory } from "../../data/providers";
import type { InventoryItem } from "../../data/types";
import { formatDate, pluralize } from "../../lib/format";
import { ApiError } from "../../api/http";
import { useMutation } from "../../api/useMutation";
import { useSimulated } from "../../api/useSimulated";
import { apiErrorToSubmitResult } from "../../lib/apiForm";
import { useForm, type SubmitResult } from "../../lib/useForm";
import { useApi } from "../../session/SessionProvider";
import { useCan } from "../../session/useCan";
import { AddEquipmentsDialog } from "./AddEquipmentsDialog";
import { NOTE_FIELDS, validateNote, type NoteField } from "./inventoryValidation";

type ItemState = "found" | "moved" | "missing" | "todo";
type Filter = ItemState | "all";
interface Mark {
  found: boolean;
  note: string | null;
}

const STATE_LABELS: Record<ItemState, string> = { found: "Trouvé", moved: "Autre localisation", missing: "Introuvable", todo: "À contrôler" };

/**
 * Résultat d'une ligne, tel que l'API le déduit : trouvée, trouvée dans une autre localisation, introuvable (pointée non trouvée,
 * ou jamais pointée à la clôture), ou encore à contrôler. Un pointage fait sur cet écran prend le dessus jusqu'à la relecture.
 */
const stateOf = (item: InventoryItem, mark?: Mark): ItemState => {
  if (mark) return mark.found ? "found" : "missing";
  switch (item.result) {
    case "VERIFIED":
      return "found";
    case "OTHER_LOCATION":
      return "moved";
    case "NOT_FOUND":
      return "missing";
    default:
      return "todo";
  }
};

function StateBadge({ state }: { state: ItemState }) {
  if (state === "found") return <Badge tone="success" icon={Check}>{STATE_LABELS.found}</Badge>;
  if (state === "moved") return <Badge tone="warning" icon={MapPin}>{STATE_LABELS.moved}</Badge>;
  if (state === "missing") return <Badge tone="danger" icon={X}>{STATE_LABELS.missing}</Badge>;
  return <Badge tone="neutral" icon={CircleHelp}>{STATE_LABELS.todo}</Badge>;
}

function MissingDialog({ inventoryId, item, onClose, onDone }: { inventoryId: string; item: InventoryItem; onClose: () => void; onDone: (note: string | null) => void }) {
  const api = useApi();
  const formId = useId();
  const form = useForm<NoteField>({
    fields: NOTE_FIELDS,
    initial: { note: item.note ?? "" },
    validate: validateNote,
    submit: async (values, { forcedError }): Promise<SubmitResult<NoteField>> => {
      if (api) {
        try {
          await api.patch(`/inventories/${encodeURIComponent(inventoryId)}/items/${encodeURIComponent(item.id)}`, { found: false, note: values.note.trim() === "" ? null : values.note.trim() });
          invalidateResources("inventor");
          return { ok: true };
        } catch (error) {
          return apiErrorToSubmitResult<NoteField>(error, {
            fields: NOTE_FIELDS,
            codes: { INVENTORY_CLOSED: { title: "La campagne est clôturée", detail: "Le pointage n'est plus modifiable." } },
          });
        }
      }
      return forcedError ? { ok: false, formError: { title: "Enregistrement impossible", detail: "Le serveur ne répond pas. Votre note est conservée : réessayez dans un instant." } } : { ok: true };
    },
    onSuccess: (values) => onDone(values.note.trim() === "" ? null : values.note.trim()),
  });
  return (
    <Modal
      open
      onClose={onClose}
      title="Équipement introuvable"
      description={`« ${item.equipmentName ?? "Équipement supprimé"} » n'a pas été retrouvé. Une note aide à le localiser plus tard.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form={formId} loading={form.submitting}>
            Marquer introuvable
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
        <Textarea label="Note" maxLength={500} rows={3} hint="Facultatif : dernier lieu connu, personne contactée…" {...form.field("note")} />
      </form>
    </Modal>
  );
}

export default function InventoryDetailPage() {
  const { id = "" } = useParams();
  const { notify } = useToast();
  const api = useApi();
  const sim = useSimulated();
  const can = useCan();
  const canWrite = can("inventory:write");
  const canClose = can("inventory:close");
  const inventory = useInventory(id);
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [closed, setClosed] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [missing, setMissing] = useState<InventoryItem | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [adding, setAdding] = useState(false);
  const [announce, setAnnounce] = useState("");

  // Pointage « trouvé » (la note éventuelle est conservée côté serveur) et clôture : réels en mode api, simulés en mock.
  const check = useMutation(async (item: InventoryItem) => {
    if (!api) return;
    await api.patch(`/inventories/${encodeURIComponent(id)}/items/${encodeURIComponent(item.id)}`, { found: true });
    invalidateResources("inventor");
  });
  const closeCampaign = useMutation(async () => {
    if (!api) return;
    await api.post(`/inventories/${encodeURIComponent(id)}/close`);
    invalidateResources("inventor");
  });

  const crumbs = (last: string) => [{ label: "Inventaires", to: "/inventaires" }, { label: last }];

  if (inventory.status === "loading" && !inventory.data) {
    return (
      <div className="flex flex-col gap-6">
        <Breadcrumb items={crumbs("Chargement…")} />
        <LoadingRegion label="Chargement de la campagne">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="mt-4 h-40 w-full" />
        </LoadingRegion>
      </div>
    );
  }
  if (inventory.status === "error" || !inventory.data) {
    const notFound = inventory.error?.code === "INVENTORY_NOT_FOUND" || inventory.error?.status === 404 || inventory.error?.status === 400;
    return (
      <div className="flex flex-col gap-6">
        <Breadcrumb items={crumbs("Introuvable")} />
        <Card padded={false}>
          <ErrorState
            title={notFound ? "Campagne introuvable" : "La campagne n'a pas pu être chargée"}
            description={notFound ? "Elle a peut-être été supprimée." : undefined}
            onRetry={notFound ? undefined : inventory.reload}
          />
        </Card>
      </div>
    );
  }

  const data = inventory.data;
  const isClosed = closed || data.status === "COMPLETED";
  const rows = data.items.map((item) => ({ item, state: stateOf(item, marks[item.id]), note: marks[item.id] ? marks[item.id].note : item.note }));
  const count = (s: ItemState) => rows.filter((r) => r.state === s).length;
  // « Retrouvés » = trouvés, au bon endroit ou ailleurs : l'équipement existe et a été vu.
  const seen = count("found") + count("moved");
  const total = rows.length;
  const visible = filter === "all" ? rows : rows.filter((r) => r.state === filter);

  const mark = (item: InventoryItem, next: Mark) => {
    setMarks((m) => ({ ...m, [item.id]: next }));
    setAnnounce(`${item.equipmentName ?? "Équipement"} : ${next.found ? "trouvé" : "introuvable"}.`);
  };
  async function markFound(item: InventoryItem, note: string | null) {
    const result = await check.run(item);
    if (result.ok) {
      mark(item, { found: true, note });
      return;
    }
    const cause = result.cause instanceof ApiError ? result.cause : null;
    if (cause?.code === "INVENTORY_CLOSED") notify({ tone: "danger", title: "La campagne est clôturée", description: "Le pointage n'est plus modifiable." });
    else if (cause?.status === 403) notify({ tone: "danger", title: "Action non autorisée", description: "Votre rôle ne permet pas le pointage." });
    else notify({ tone: "danger", title: "Le pointage n'a pas pu être enregistré", description: "Réessayez dans un instant." });
  }
  async function closeNow() {
    const result = await closeCampaign.run();
    setConfirmClose(false);
    if (result.ok) {
      setClosed(true);
      notify({ tone: "success", title: sim("Campagne clôturée") });
      return;
    }
    const cause = result.cause instanceof ApiError ? result.cause : null;
    if (cause?.code === "INVENTORY_CLOSED") {
      setClosed(true);
      notify({ tone: "info", title: "Cette campagne était déjà clôturée" });
    } else if (cause?.status === 403) notify({ tone: "danger", title: "Action non autorisée", description: "Votre rôle ne permet pas de clôturer une campagne." });
    else notify({ tone: "danger", title: "La campagne n'a pas pu être clôturée", description: "Réessayez dans un instant." });
  }

  const columns: Column<(typeof rows)[number]>[] = [
    {
      key: "equipment",
      header: "Équipement",
      className: "sm:min-w-[14rem]",
      cell: (r) => (
        <span className="flex min-w-0 flex-col">
          <span>{r.item.equipmentName ?? "Équipement supprimé"}</span>
          {r.item.inventoryNumber && <span className="font-mono text-caption font-normal text-text-muted">{r.item.inventoryNumber}</span>}
          {r.item.serialNumber && <span className="font-mono text-caption font-normal text-text-muted">{r.item.serialNumber}</span>}
        </span>
      ),
    },
    { key: "state", header: "Pointage", cell: (r) => <StateBadge state={r.state} />, className: "sm:whitespace-nowrap" },
    {
      key: "note",
      header: "Note",
      cell: (r) => (
        <span className="flex min-w-0 flex-col">
          {r.state === "moved" && r.item.foundLocation && (
            <span className="text-body text-text [overflow-wrap:anywhere]">
              Trouvé : {r.item.foundLocation}
              <span className="block text-caption text-text-muted">Enregistré : {r.item.expectedLocation ?? "non renseigné"}</span>
            </span>
          )}
          <span>{r.note ?? (r.state === "moved" ? "" : "—")}</span>
        </span>
      ),
      hideOnTablet: true,
      className: "sm:min-w-[14rem]",
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (r) => {
        const name = r.item.equipmentName ?? "l'équipement";
        return (
          <span className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="secondary" disabled={isClosed || !canWrite || check.pending || r.state === "found"} aria-label={`Marquer ${name} comme trouvé`} onClick={() => void markFound(r.item, r.note)}>
              Trouvé
            </Button>
            <Button size="sm" variant="secondary" disabled={isClosed || !canWrite || r.state === "missing"} aria-label={`Marquer ${name} comme introuvable`} onClick={() => setMissing(r.item)}>
              Introuvable
            </Button>
          </span>
        );
      },
    },
  ];

  const table =
    visible.length === 0 ? (
      <Card padded={false}>
        <EmptyState
          title={total === 0 ? "Aucun équipement dans cette campagne" : "Aucun équipement dans cette catégorie"}
          description={total === 0 ? (canWrite ? "Ajoutez les équipements à contrôler pour démarrer le pointage." : "Aucun équipement n'a encore été ajouté.") : "Changez d'onglet pour voir les autres équipements."}
        />
      </Card>
    ) : (
      <DataTable caption="Équipements de la campagne" columns={columns} rows={visible} rowKey={(r) => r.item.id} />
    );

  const tabs: Array<{ value: Filter; label: string }> = [
    { value: "all", label: `Tous (${total})` },
    { value: "todo", label: `À contrôler (${count("todo")})` },
    { value: "missing", label: `Introuvables (${count("missing")})` },
    { value: "found", label: `Trouvés (${count("found")})` },
    ...(count("moved") > 0 ? [{ value: "moved" as const, label: `Autre localisation (${count("moved")})` }] : []),
  ];

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumb items={crumbs(data.title)} />
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-h1 text-text [overflow-wrap:anywhere]">{data.title}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-body text-text-muted">
            <Badge tone={isClosed ? "success" : "info"}>{INVENTORY_STATUS_LABELS[isClosed ? "COMPLETED" : "IN_PROGRESS"]}</Badge>
            <span>Démarrée le {formatDate(data.startedAt)}</span>
            {data.endedAt && <span>· clôturée le {formatDate(data.endedAt)}</span>}
            {data.createdByName && <span>· par {data.createdByName}</span>}
            {data.departmentName && <span>· service : {data.departmentName}</span>}
          </p>
        </div>
        {!isClosed && (canWrite || canClose) && (
          <div className="flex flex-wrap items-center gap-3">
            {canWrite && (
              <Button variant="secondary" onClick={() => setAdding(true)}>
                Ajouter des équipements
              </Button>
            )}
            {canClose && <Button onClick={() => setConfirmClose(true)}>Clôturer la campagne</Button>}
          </div>
        )}
      </header>

      {isClosed && (
        <Alert tone="info" title="Campagne clôturée">
          Le pointage n'est plus modifiable.
        </Alert>
      )}

      <Card>
        <p className="text-label text-text-muted">Avancement</p>
        <p className="mt-1 text-h2 tabular-nums text-text">
          {seen} sur {pluralize(total, "équipement")} retrouvé{seen > 1 ? "s" : ""}
        </p>
        <Progress className="mt-3" value={seen} max={total} label="Équipements retrouvés" tone={total > 0 && seen === total ? "success" : "primary"} />
        <p className="mt-2 text-caption tabular-nums text-text-muted">
          {pluralize(count("todo"), "à contrôler", "à contrôler")} · {pluralize(count("missing"), "introuvable")}
          {count("moved") > 0 && ` · ${pluralize(count("moved"), "trouvé dans une autre localisation", "trouvés dans une autre localisation")}`}
        </p>
      </Card>

      <p role="status" aria-live="polite" className="sr-only">
        {announce}
      </p>

      <Tabs label="Filtrer le pointage" value={filter} onValueChange={(v) => setFilter(v as Filter)} items={tabs.map((t) => ({ value: t.value, label: t.label, content: t.value === filter ? table : null }))} />

      {adding && (
        <AddEquipmentsDialog
          inventoryId={id}
          existingIds={new Set(data.items.map((i) => i.equipmentId))}
          onClose={() => setAdding(false)}
          onDone={(message) => {
            setAdding(false);
            notify({ tone: "success", title: message });
          }}
        />
      )}

      {missing && (
        <MissingDialog
          inventoryId={id}
          item={missing}
          onClose={() => setMissing(null)}
          onDone={(note) => {
            mark(missing, { found: false, note });
            setMissing(null);
          }}
        />
      )}

      <Modal
        open={confirmClose}
        onClose={() => setConfirmClose(false)}
        title="Clôturer la campagne ?"
        description={
          count("todo") > 0
            ? `${pluralize(count("todo"), "équipement")} ${count("todo") > 1 ? "n'ont" : "n'a"} pas encore été contrôlé${count("todo") > 1 ? "s" : ""}. Une campagne clôturée ne peut plus être modifiée.`
            : "Tous les équipements ont été contrôlés. Une campagne clôturée ne peut plus être modifiée."
        }
        footer={
          <>
            <Button variant="secondary" data-autofocus onClick={() => setConfirmClose(false)}>
              Continuer le pointage
            </Button>
            <Button loading={closeCampaign.pending} onClick={() => void closeNow()}>
              Clôturer
            </Button>
          </>
        }
      />
    </div>
  );
}
