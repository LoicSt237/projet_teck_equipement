import { useEffect, useMemo, useRef, useState } from "react";
import { Clock, Ellipsis, Plus, Search, Undo2, ArrowLeftRight } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Menu } from "../../components/ui/Menu";
import { Pagination } from "../../components/ui/Pagination";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { DataTable, type Column } from "../../components/ui/Table";
import { Tabs } from "../../components/ui/Tabs";
import { useToast } from "../../components/ui/Toast";
import { ASSIGNEE_TYPE_SINGULAR, ASSIGNMENT_STATUS_LABELS } from "../../data/labels";
import { useActiveAssignmentFor, useActiveAssignments, useAssignments, useMockData, useNow } from "../../data/providers";
import type { Assignment, AssignmentStatus } from "../../data/types";
import { formatDate, formatNumber, pluralize } from "../../lib/format";
import { useApi } from "../../session/SessionProvider";
import { useCan } from "../../session/useCan";
import { AssignDialog, ReturnDialog, TransferDialog } from "./AssignmentDialogs";

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 250;
const DAY = 86_400_000;

type Tab = AssignmentStatus | "ALL";
const TABS: Array<{ value: Tab; label: string }> = [
  { value: "ACTIVE", label: "En cours" },
  { value: "RETURNED", label: "Retournées" },
  { value: "TRANSFERRED", label: "Transférées" },
  { value: "ALL", label: "Toutes" },
];

type Dialog = { kind: "assign"; ids: string[] } | { kind: "transfer"; assignment: Assignment } | { kind: "return"; assignment: Assignment } | null;

const isOverdue = (a: { status?: string; expectedReturnAt: string | null }, now: number) => (a.status === undefined || a.status === "ACTIVE") && a.expectedReturnAt !== null && Date.parse(a.expectedReturnAt) < now;

function Figure({ label, value, hint, tone }: { label: string; value: number; hint: string; tone?: "danger" }) {
  return (
    <Card className={tone === "danger" && value > 0 ? "border-danger/50" : undefined}>
      <p className="text-label text-text-muted">{label}</p>
      <p className={`mt-1 text-h1 tabular-nums ${tone === "danger" && value > 0 ? "text-danger" : "text-text"}`}>{formatNumber(value)}</p>
      <p className="text-caption text-text-muted">{hint}</p>
    </Card>
  );
}

function ListSkeleton() {
  return (
    <LoadingRegion label="Chargement des affectations">
      <Card padded={false}>
        <ul className="divide-y divide-border">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="flex items-center gap-4 p-4">
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3.5 w-1/3" />
              </div>
              <Skeleton className="hidden h-5 w-24 sm:block" />
            </li>
          ))}
        </ul>
      </Card>
    </LoadingRegion>
  );
}

export default function AssignmentsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { notify } = useToast();
  const { db } = useMockData();
  const now = useNow();
  const api = useApi();
  const can = useCan();
  const canWrite = can("assignment:write");

  const [tab, setTab] = useState<Tab>("ACTIVE");
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<string | null>(null);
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

  // Arrivée depuis un équipement (« Affecter », « Retourner », « Transférer ») ou depuis la sélection de la liste : on ouvre la modale
  // correspondante, puis on efface l'état de navigation pour qu'un rechargement ne la rouvre pas.
  const [dialog, setDialog] = useState<Dialog>(() => {
    const s = location.state as { equipmentIds?: string[]; equipmentId?: string; action?: "return" | "transfer" } | null;
    if (s?.equipmentIds?.length) return { kind: "assign", ids: s.equipmentIds };
    if (s?.equipmentId && s.action) {
      const assignment = db.assignments.find((a) => a.equipmentId === s.equipmentId && a.status === "ACTIVE");
      if (assignment) return { kind: s.action, assignment };
    }
    return null;
  });
  useEffect(() => {
    if (location.state) navigate(location.pathname + location.search, { replace: true, state: null });
  }, [location.state, location.pathname, location.search, navigate]);

  // Mode api : « Retourner » / « Transférer » depuis une fiche arrivent avec l'équipement ; l'affectation en cours se lit à l'API,
  // puis la boîte s'ouvre. (En mode mock, elle est lue tout de suite dans les jeux fictifs, plus haut.)
  const [intent] = useState(() => {
    const s = location.state as { equipmentId?: string; action?: "return" | "transfer" } | null;
    return api && s?.equipmentId && s.action ? { equipmentId: s.equipmentId, action: s.action } : null;
  });
  const [intentOpen, setIntentOpen] = useState(true);
  const intentTarget = useActiveAssignmentFor(intent?.equipmentId ?? null);
  const intentNotified = useRef(false);
  useEffect(() => {
    if (intent && intentTarget.status === "ready" && intentTarget.data === null && !intentNotified.current) {
      intentNotified.current = true;
      notify({ tone: "info", title: "Cet équipement n'est plus affecté", description: "Aucun retour ni transfert à enregistrer." });
    }
  }, [intent, intentTarget.status, intentTarget.data, notify]);

  // L'API n'a pas de recherche textuelle sur les affectations : en mode api la recherche est retirée (voir ECRANS.md), `q` reste vide.
  const query = useMemo(() => ({ q: q || undefined, status: tab === "ALL" ? undefined : tab, page, limit: PAGE_SIZE }), [q, tab, page]);
  const list = useAssignments(query);
  // Indicateurs : `GET /assignments/active-summary`, une ligne par équipement affecté (sans pagination).
  const activeSummary = useActiveAssignments();

  const items = list.data?.items ?? [];
  const meta = list.data?.meta;
  const activeItems = activeSummary.data ?? [];
  const overdue = activeItems.filter((a) => isOverdue(a, now)).length;
  const dueSoon = activeItems.filter((a) => a.expectedReturnAt && Date.parse(a.expectedReturnAt) >= now && Date.parse(a.expectedReturnAt) < now + 7 * DAY).length;
  const filtered = Boolean(q);

  const columns: Column<Assignment>[] = [
    {
      key: "equipment",
      header: "Équipement",
      className: "sm:min-w-[14rem]",
      cell: (a) => (
        <span className="flex min-w-0 flex-col">
          <span>{a.equipmentName ?? "Équipement supprimé"}</span>
          {a.serialNumber && <span className="font-mono text-caption font-normal text-text-muted">{a.serialNumber}</span>}
        </span>
      ),
    },
    {
      key: "assignee",
      header: "Bénéficiaire",
      className: "sm:min-w-[11rem]",
      cell: (a) => (
        <span className="flex min-w-0 flex-col">
          <span>{a.assigneeName ?? "Bénéficiaire supprimé"}</span>
          <span className="text-caption font-normal text-text-muted">{ASSIGNEE_TYPE_SINGULAR[a.assigneeType]}</span>
        </span>
      ),
    },
    { key: "assignedAt", header: "Affectée le", cell: (a) => formatDate(a.assignedAt), className: "sm:whitespace-nowrap" },
    {
      key: "expected",
      header: "Retour prévu",
      className: "sm:whitespace-nowrap",
      cell: (a) =>
        a.expectedReturnAt ? (
          <span className="flex flex-wrap items-center gap-2">
            {formatDate(a.expectedReturnAt)}
            {isOverdue(a, now) && (
              <Badge tone="danger" icon={Clock}>
                En retard
              </Badge>
            )}
          </span>
        ) : (
          "—"
        ),
    },
    { key: "condition", header: "État remis", cell: (a) => a.conditionOnAssign ?? "—", hideOnTablet: true, className: "sm:min-w-[10rem]" },
    ...(tab === "ALL"
      ? [{ key: "status", header: "Statut", cell: (a: Assignment) => <Badge tone={a.status === "ACTIVE" ? "info" : "neutral"}>{ASSIGNMENT_STATUS_LABELS[a.status]}</Badge>, className: "sm:whitespace-nowrap" }]
      : []),
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (a) =>
        a.status === "ACTIVE" && canWrite ? (
          <Menu
            triggerLabel={`Actions pour ${a.equipmentName ?? "l'affectation"}`}
            trigger={<Ellipsis className="size-5" aria-hidden="true" />}
            items={[
              { label: "Retourner", icon: <Undo2 className="size-4" aria-hidden="true" />, onSelect: () => setDialog({ kind: "return", assignment: a }) },
              { label: "Transférer", icon: <ArrowLeftRight className="size-4" aria-hidden="true" />, onSelect: () => setDialog({ kind: "transfer", assignment: a }) },
            ]}
          />
        ) : (
          <span className="text-caption text-text-subtle">—</span>
        ),
    },
  ];

  const fromIntent: Dialog = intent && intentOpen && intentTarget.data ? { kind: intent.action, assignment: intentTarget.data } : null;
  const shown = dialog ?? fromIntent;
  const close = () => {
    setDialog(null);
    setIntentOpen(false);
  };
  const done = (message: string) => {
    close();
    notify({ tone: "success", title: message });
  };

  const firstLoad = list.status === "loading" && !list.data;
  const empty = (list.status === "empty" || (list.data && items.length === 0)) && list.status !== "error";
  const subtitle = meta ? pluralize(meta.total, "affectation") : undefined;

  const table = (
    <div className="flex flex-col gap-4">
      {firstLoad && <ListSkeleton />}
      {list.status === "error" && (
        <Card padded={false}>
          <ErrorState title="La liste des affectations n'a pas pu être chargée" onRetry={list.reload} />
        </Card>
      )}
      {empty && (
        <Card padded={false}>
          <EmptyState
            title={filtered ? "Aucun résultat" : tab === "ACTIVE" ? "Aucune affectation en cours" : "Aucune affectation"}
            description={filtered ? "Aucune affectation ne correspond à cette recherche." : canWrite ? "Affectez un équipement disponible pour commencer." : "Aucune affectation à afficher pour le moment."}
            action={
              filtered ? (
                <Button variant="secondary" onClick={() => setQ("")}>
                  Effacer la recherche
                </Button>
              ) : canWrite ? (
                <Button onClick={() => setDialog({ kind: "assign", ids: [] })}>Nouvelle affectation</Button>
              ) : undefined
            }
          />
        </Card>
      )}
      {list.data && items.length > 0 && list.status !== "error" && (
        <>
          <DataTable caption="Liste des affectations" columns={columns} rows={items} rowKey={(a) => a.id} onRowClick={(a) => a.equipmentName && navigate(`/equipements/${a.equipmentId}`)} />
          {meta && (
            <div className="flex flex-col gap-3">
              <p className="text-caption tabular-nums text-text-muted">
                Affichage de {(meta.page - 1) * meta.limit + 1} à {(meta.page - 1) * meta.limit + items.length} sur {pluralize(meta.total, "affectation")}
              </p>
              <Pagination page={meta.page} pageCount={meta.totalPages} onPageChange={setPage} />
            </div>
          )}
        </>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-h1 text-text">Affectations</h1>
          {subtitle && <p className="mt-1 text-body tabular-nums text-text-muted">{subtitle}</p>}
        </div>
        {canWrite && (
          <Button leadingIcon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setDialog({ kind: "assign", ids: [] })}>
            Nouvelle affectation
          </Button>
        )}
      </header>

      <section aria-label="Indicateurs" className="grid gap-4 sm:grid-cols-3">
        <Figure label="En cours" value={activeItems.length} hint="équipements affectés" />
        <Figure label="Retours en retard" value={overdue} hint="date de retour dépassée" tone="danger" />
        <Figure label="À rendre sous 7 jours" value={dueSoon} hint="retours prévus cette semaine" />
      </section>

      {!api && (
        <Card>
          <form role="search" aria-label="Rechercher une affectation" onSubmit={(e) => e.preventDefault()}>
            <Input
              label="Rechercher"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              placeholder="Équipement, numéro de série, bénéficiaire…"
              value={draft ?? q}
              onChange={(e) => onSearch(e.target.value)}
              trailing={<Search className="mr-3 size-5 text-text-subtle" aria-hidden="true" />}
            />
          </form>
        </Card>
      )}

      <Tabs
        label="Statut des affectations"
        value={tab}
        onValueChange={(v) => {
          setTab(v as Tab);
          setPage(1);
        }}
        items={TABS.map((t) => ({ value: t.value, label: t.label, content: t.value === tab ? table : null }))}
      />

      {shown?.kind === "assign" && <AssignDialog equipmentIds={shown.ids} onClose={close} onDone={done} />}
      {shown?.kind === "transfer" && <TransferDialog assignment={shown.assignment} onClose={close} onDone={done} />}
      {shown?.kind === "return" && <ReturnDialog assignment={shown.assignment} onClose={close} onDone={done} />}
    </div>
  );
}
