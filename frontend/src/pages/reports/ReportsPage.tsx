import { useState } from "react";
import { Download } from "lucide-react";
import { BarList } from "../../components/charts/BarList";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardHeader } from "../../components/ui/Card";
import { Pagination } from "../../components/ui/Pagination";
import { Select } from "../../components/ui/Select";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { DataTable, type Column } from "../../components/ui/Table";
import { Tabs } from "../../components/ui/Tabs";
import { useToast } from "../../components/ui/Toast";
import { STATUS_LABELS } from "../../data/labels";
import { paginate } from "../../data/mock";
import { useMockData, useReports } from "../../data/providers";
import type { ReportsData } from "../../data/reports";
import type { Assignment, Equipment } from "../../data/types";
import { formatDate, formatFcfa, formatNumber, formatRelative, pluralize } from "../../lib/format";

const PAGE_SIZE = 8;

type ReportKey = "garanties" | "retards" | "completer";

/** Format d'export accepté par l'API (`GET /equipments/export?format=`). */
const EXPORT_FORMATS = [
  { value: "csv", label: "CSV" },
  { value: "xlsx", label: "Excel (XLSX)" },
];

// ------------------------------------------------------------------------------------------------ Tableaux

function warrantyColumns(now: number): Column<Equipment>[] {
  return [
    { key: "name", header: "Équipement", cell: (e) => e.name },
    { key: "serial", header: "Série", cell: (e) => e.serialNumber, mono: true },
    { key: "category", header: "Catégorie", cell: (e) => e.category.name, hideOnTablet: true },
    {
      key: "warranty",
      header: "Fin de garantie",
      cell: (e) => {
        const expired = Date.parse(e.warrantyEndDate!) < now;
        return (
          <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 sm:justify-start">
            <Badge tone={expired ? "danger" : "warning"}>{expired ? "Expirée" : "Bientôt"}</Badge>
            <time dateTime={e.warrantyEndDate!} title={formatDate(e.warrantyEndDate!)}>
              {formatRelative(e.warrantyEndDate!, now)}
            </time>
          </span>
        );
      },
    },
  ];
}

function overdueColumns(now: number): Column<Assignment>[] {
  return [
    { key: "name", header: "Équipement", cell: (a) => a.equipmentName ?? "Équipement supprimé" },
    { key: "serial", header: "Série", cell: (a) => a.serialNumber ?? "—", mono: true },
    { key: "who", header: "Bénéficiaire", cell: (a) => a.assigneeName ?? "Bénéficiaire supprimé", hideOnTablet: true },
    {
      key: "due",
      header: "Retour prévu",
      cell: (a) => (
        <time dateTime={a.expectedReturnAt!} title={formatDate(a.expectedReturnAt!)}>
          {formatRelative(a.expectedReturnAt!, now)}
        </time>
      ),
    },
  ];
}

const toCompleteColumns: Column<Equipment>[] = [
  { key: "name", header: "Équipement", cell: (e) => e.name },
  { key: "serial", header: "Numéro provisoire", cell: (e) => e.serialNumber, mono: true },
  { key: "category", header: "Catégorie", cell: (e) => e.category.name, hideOnTablet: true },
  { key: "status", header: "Statut", cell: () => STATUS_LABELS.A_COMPLETER },
];

// ------------------------------------------------------------------------------------------------ Un rapport

function ReportPanel<T>({
  title,
  description,
  rows,
  columns,
  rowKey,
  emptyTitle,
  emptyDescription,
}: {
  title: string;
  description: string;
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  emptyTitle: string;
  emptyDescription: string;
}) {
  const { notify } = useToast();
  const [page, setPage] = useState(1);
  const [format, setFormat] = useState("csv");
  const paged = paginate(rows, page, PAGE_SIZE);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="max-w-prose text-body text-text-muted">{description}</p>
        {rows.length > 0 && (
          <div className="flex items-end gap-3">
            <Select label="Format" value={format} onChange={(e) => setFormat(e.target.value)} options={EXPORT_FORMATS} className="w-44" />
            <Button
              variant="secondary"
              leadingIcon={<Download className="size-4" aria-hidden="true" />}
              onClick={() => notify({ title: `Export ${format.toUpperCase()} lancé : ${title} (simulation)`, tone: "info" })}
            >
              Exporter
            </Button>
          </div>
        )}
      </div>
      {rows.length === 0 ? (
        <Card padded={false}>
          <EmptyState title={emptyTitle} description={emptyDescription} />
        </Card>
      ) : (
        <>
          <p className="text-caption tabular-nums text-text-muted">
            {rows.length === 1 ? "1 résultat" : `${formatNumber(rows.length)} résultats`}
          </p>
          <DataTable caption={title} columns={columns} rows={paged.items} rowKey={rowKey} />
          <Pagination page={paged.meta.page} pageCount={paged.meta.totalPages} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ Valeur du parc

function ValueCard({ data }: { data: ReportsData }) {
  const missingPrice = data.valueByCategory.reduce((sum, c) => sum + c.withoutPrice, 0);
  return (
    <Card>
      <CardHeader
        title="Valeur d'acquisition par catégorie"
        subtitle={`Total : ${formatFcfa(data.totalValue)} sur ${pluralize(data.equipmentCount, "équipement")}`}
      />
      <BarList
        formatValue={formatFcfa}
        data={data.valueByCategory.map((c) => ({
          label: c.name,
          value: c.total,
          note: c.withoutPrice > 0 ? `${pluralize(c.count, "équipement")}, dont ${formatNumber(c.withoutPrice)} sans prix renseigné` : pluralize(c.count, "équipement"),
        }))}
      />
      {missingPrice > 0 && (
        <p className="mt-4 text-caption text-text-muted">
          {missingPrice === 1 ? "1 équipement n'a pas de prix d'achat" : `${formatNumber(missingPrice)} équipements n'ont pas de prix d'achat`} : {missingPrice === 1 ? "il n'est" : "ils ne sont"} pas
          {missingPrice === 1 ? " compté" : " comptés"} dans ces totaux.
        </p>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------------------------------------ Squelette

function ReportsSkeleton() {
  return (
    <LoadingRegion label="Chargement des rapports">
      <div className="flex flex-col gap-6">
        <Card>
          <Skeleton className="mb-4 h-5 w-1/3" />
          <div className="flex flex-col gap-3">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-4 w-full" />
            ))}
          </div>
        </Card>
        <Card>
          <Skeleton className="mb-4 h-5 w-1/4" />
          <div className="flex flex-col gap-3">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        </Card>
      </div>
    </LoadingRegion>
  );
}

// ------------------------------------------------------------------------------------------------ Page

export default function ReportsPage() {
  const reports = useReports();
  const { now } = useMockData();
  const [tab, setTab] = useState<ReportKey>("garanties");
  const data = reports.status === "ready" ? reports.data : undefined;

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-h1 text-text">Rapports</h1>
        <p className="mt-1 max-w-prose text-body text-text-muted">Les points du parc qui demandent une action, et sa valeur d'acquisition.</p>
      </header>

      {reports.status === "loading" && <ReportsSkeleton />}

      {reports.status === "error" && (
        <Card padded={false}>
          <ErrorState title="Les rapports n'ont pas pu être chargés" onRetry={reports.reload} />
        </Card>
      )}

      {reports.status === "empty" && (
        <Card padded={false}>
          <EmptyState title="Aucun équipement dans le parc" description="Les rapports se calculent à partir des équipements : ajoutez-en pour les voir apparaître." />
        </Card>
      )}

      {data && (
        <>
          <ValueCard data={data} />
          <Card>
            <Tabs
              label="Rapports"
              value={tab}
              onValueChange={(v) => setTab(v as ReportKey)}
              items={[
                {
                  value: "garanties",
                  label: `Garanties à échéance (${formatNumber(data.warranty.length)})`,
                  content: (
                    <ReportPanel
                      key="garanties"
                      title="Garanties à échéance"
                      description="Équipements dont la garantie est expirée ou expire dans les 90 prochains jours, les plus urgents d'abord. Les équipements retirés sont exclus."
                      rows={data.warranty}
                      columns={warrantyColumns(now)}
                      rowKey={(e) => e.id}
                      emptyTitle="Aucune garantie à échéance"
                      emptyDescription="Aucun équipement n'a de garantie expirée ou proche de l'expiration."
                    />
                  ),
                },
                {
                  value: "retards",
                  label: `Retours en retard (${formatNumber(data.overdue.length)})`,
                  content: (
                    <ReportPanel
                      key="retards"
                      title="Retours en retard"
                      description="Affectations en cours dont la date de retour prévue est dépassée, les plus anciennes d'abord."
                      rows={data.overdue}
                      columns={overdueColumns(now)}
                      rowKey={(a) => a.id}
                      emptyTitle="Aucun retour en retard"
                      emptyDescription="Toutes les affectations en cours sont dans les délais prévus."
                    />
                  ),
                },
                {
                  value: "completer",
                  label: `À compléter (${formatNumber(data.toComplete.length)})`,
                  content: (
                    <ReportPanel
                      key="completer"
                      title="Équipements à compléter"
                      description="Équipements importés sans numéro de série : ils portent un numéro provisoire et doivent être complétés."
                      rows={data.toComplete}
                      columns={toCompleteColumns}
                      rowKey={(e) => e.id}
                      emptyTitle="Aucun équipement à compléter"
                      emptyDescription="Tous les équipements ont un numéro de série définitif."
                    />
                  ),
                },
              ]}
            />
          </Card>
        </>
      )}
    </div>
  );
}
