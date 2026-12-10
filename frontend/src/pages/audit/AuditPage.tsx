import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, Search } from "lucide-react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Overlay";
import { Pagination } from "../../components/ui/Pagination";
import { Select } from "../../components/ui/Select";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { DataTable, type Column } from "../../components/ui/Table";
import { auditActionLabel, MODULE_LABELS } from "../../data/labels";
import { useAuditLogs } from "../../data/providers";
import type { AuditEntry } from "../../data/types";
import { formatDateTime, pluralize } from "../../lib/format";

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 250;
const MODULE_OPTIONS = [{ value: "", label: "Tous les modules" }, ...Object.entries(MODULE_LABELS).map(([value, label]) => ({ value, label }))];

const moduleLabel = (module: string) => MODULE_LABELS[module] ?? module;
const actorOf = (e: AuditEntry) => e.actorName ?? "Système";

/** Les valeurs de métadonnées sont techniques (JSON) : on les montre telles quelles, lisibles, sans en deviner le sens. */
const show = (value: unknown): string => (typeof value === "string" ? value : Array.isArray(value) ? value.join(", ") : JSON.stringify(value));

function DetailDialog({ entry, onClose }: { entry: AuditEntry; onClose: () => void }) {
  const metadata = entry.metadata ? Object.entries(entry.metadata) : [];
  const rows: Array<[string, string, boolean?]> = [
    ["Date", formatDateTime(entry.createdAt)],
    ["Auteur", actorOf(entry)],
    ["Module", moduleLabel(entry.module)],
    ["Code de l'action", entry.action, true],
    ...(entry.entity ? ([["Objet concerné", entry.entity]] as Array<[string, string]>) : []),
    ...(entry.entityId ? ([["Identifiant", entry.entityId, true]] as Array<[string, string, boolean]>) : []),
  ];
  return (
    <Modal open onClose={onClose} title={auditActionLabel(entry.action)} description={`${actorOf(entry)} · ${formatDateTime(entry.createdAt)}`} footer={<Button data-autofocus onClick={onClose}>Fermer</Button>}>
      <dl className="divide-y divide-border">
        {rows.map(([label, value, mono]) => (
          <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
            <dt className="text-body text-text-muted">{label}</dt>
            <dd className={`ml-auto min-w-0 text-right text-body text-text [overflow-wrap:anywhere] ${mono ? "font-mono text-caption" : ""}`}>{value}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mb-2 mt-4 text-label text-text">Détails enregistrés</h3>
      {metadata.length === 0 ? (
        <p className="text-body text-text-muted">Aucun détail supplémentaire pour cette action.</p>
      ) : (
        <dl className="divide-y divide-border rounded-md border border-border px-3">
          {metadata.map(([key, value]) => (
            <div key={key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
              <dt className="font-mono text-caption text-text-muted">{key}</dt>
              <dd className="ml-auto min-w-0 text-right text-body text-text [overflow-wrap:anywhere]">{show(value)}</dd>
            </div>
          ))}
        </dl>
      )}
    </Modal>
  );
}

export default function AuditPage() {
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<string | null>(null);
  const [module, setModule] = useState("");
  const [date, setDate] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<AuditEntry | null>(null);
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

  const query = useMemo(() => ({ q: q || undefined, module: module || undefined, date: date || undefined, page, limit: PAGE_SIZE }), [q, module, date, page]);
  const list = useAuditLogs(query);
  const items = list.data?.items ?? [];
  const meta = list.data?.meta;
  const filtered = Boolean(q || module || date);
  const empty = (list.status === "empty" || (list.data && items.length === 0)) && list.status !== "error";
  const reset = () => {
    setQ("");
    setModule("");
    setDate("");
    setPage(1);
  };

  const columns: Column<AuditEntry>[] = [
    { key: "date", header: "Date", cell: (e) => formatDateTime(e.createdAt), className: "sm:whitespace-nowrap" },
    {
      key: "action",
      header: "Action",
      className: "sm:min-w-[14rem]",
      cell: (e) => (
        <span className="flex min-w-0 flex-col">
          <span>{auditActionLabel(e.action)}</span>
          <span className="font-mono text-caption font-normal text-text-muted">{e.action}</span>
        </span>
      ),
    },
    { key: "actor", header: "Auteur", cell: (e) => actorOf(e) },
    { key: "module", header: "Module", cell: (e) => <Badge tone="neutral">{moduleLabel(e.module)}</Badge>, hideOnTablet: true, className: "sm:whitespace-nowrap" },
    {
      key: "detail",
      header: "Détail",
      align: "right",
      cell: (e) => (
        <Button size="sm" variant="secondary" leadingIcon={<Eye className="size-4" aria-hidden="true" />} aria-label={`Voir le détail : ${auditActionLabel(e.action)}, ${formatDateTime(e.createdAt)}`} onClick={() => setDetail(e)}>
          Détail
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header className="min-w-0">
        <h1 className="text-h1 text-text">Journal d'audit</h1>
        <p className="mt-1 text-body text-text-muted">
          Historique des actions sur la plateforme, du plus récent au plus ancien.
          {meta && <span className="tabular-nums"> {pluralize(meta.total, filtered ? "entrée trouvée" : "entrée", filtered ? "entrées trouvées" : "entrées")}.</span>}
        </p>
      </header>

      <Card>
        <form role="search" aria-label="Filtrer le journal" onSubmit={(e) => e.preventDefault()} className="flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <Input
              label="Rechercher"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              placeholder="Auteur, action, objet…"
              value={draft ?? q}
              onChange={(e) => onSearch(e.target.value)}
              trailing={<Search className="mr-3 size-5 text-text-subtle" aria-hidden="true" />}
            />
            <Select
              label="Module"
              value={module}
              onChange={(e) => {
                setModule(e.target.value);
                setPage(1);
              }}
              options={MODULE_OPTIONS}
            />
            <Input
              label="Jour"
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setPage(1);
              }}
            />
          </div>
          {filtered && (
            <div>
              <Button variant="ghost" size="sm" onClick={reset}>
                Effacer les filtres
              </Button>
            </div>
          )}
        </form>
      </Card>

      {list.status === "loading" && !list.data && (
        <LoadingRegion label="Chargement du journal">
          <Card padded={false}>
            <ul className="divide-y divide-border">
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="flex items-center gap-4 p-4">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="ml-auto h-4 w-1/4" />
                </li>
              ))}
            </ul>
          </Card>
        </LoadingRegion>
      )}
      {list.status === "error" && (
        <Card padded={false}>
          <ErrorState title="Le journal n'a pas pu être chargé" onRetry={list.reload} />
        </Card>
      )}
      {empty && (
        <Card padded={false}>
          <EmptyState
            title={filtered ? "Aucune entrée" : "Le journal est vide"}
            description={filtered ? "Aucune action ne correspond à ces critères. Modifiez les filtres ou effacez-les." : "Les actions des utilisateurs apparaîtront ici."}
            action={filtered ? <Button variant="secondary" onClick={reset}>Effacer les filtres</Button> : undefined}
          />
        </Card>
      )}
      {list.data && items.length > 0 && list.status !== "error" && (
        <div className="flex flex-col gap-4">
          <DataTable caption="Journal d'audit" columns={columns} rows={items} rowKey={(e) => e.id} />
          {meta && (
            <div className="flex flex-col gap-3">
              <p className="text-caption tabular-nums text-text-muted">
                Affichage de {(meta.page - 1) * meta.limit + 1} à {(meta.page - 1) * meta.limit + items.length} sur {pluralize(meta.total, "entrée")}
              </p>
              <Pagination page={meta.page} pageCount={meta.totalPages} onPageChange={setPage} />
            </div>
          )}
        </div>
      )}

      {detail && <DetailDialog entry={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}
