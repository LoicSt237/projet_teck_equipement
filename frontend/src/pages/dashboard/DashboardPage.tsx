import { Download, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, type BadgeTone } from "../../components/ui/Badge";
import { BarList } from "../../components/charts/BarList";
import { DonutChart } from "../../components/charts/DonutChart";
import { Button, buttonClasses } from "../../components/ui/Button";
import { Card, CardHeader } from "../../components/ui/Card";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { auditActionLabel } from "../../data/labels";
import { useAuditLogs, useDashboard, useNow } from "../../data/providers";
import type { ApiEquipmentStatus, AssigneeType, AuditEntry, DashboardKpis } from "../../data/types";
import { formatDate, formatFcfa, formatNumber, formatRelative } from "../../lib/format";
import { useCan } from "../../session/useCan";
import { useEquipmentExport } from "../equipments/useEquipmentExport";

/** Ordre d'affichage des statuts : du plus utile au moins utile pour piloter le parc. */
const STATUS_ORDER: ApiEquipmentStatus[] = ["AVAILABLE", "ASSIGNED", "IN_MAINTENANCE", "A_COMPLETER", "RETIRED"];
const ASSIGNEE_ORDER: AssigneeType[] = ["USER", "DEPARTMENT", "POSITION"];
const TOP_CATEGORIES = 6;

// ------------------------------------------------------------------------------------------------ Chiffres clés

function Figure({ label, value, hint, to }: { label: string; value: number; hint: string; to: string }) {
  return (
    <Link
      to={to}
      className="group flex min-w-0 flex-col gap-1 rounded-md p-3 transition-colors duration-fast ease-standard hover:bg-surface-sunken sm:p-5"
    >
      <span className="text-caption text-text-muted">{label}</span>
      <span className="text-h1 tabular-nums text-text">{formatNumber(value)}</span>
      <span className="text-caption text-text-muted group-hover:text-text">{hint}</span>
    </Link>
  );
}

/** Équipements à surveiller (fantômes) : visible seulement pour les rôles qui lisent les inventaires (l'API n'envoie alors pas le compteur). */
function GhostsCard({ count }: { count: number }) {
  return (
    <Link to="/inventaires/fantomes" className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
      <Card className="transition-colors duration-fast hover:bg-surface-sunken">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-label text-text-muted">Équipements à surveiller</p>
            <p className="mt-1 text-h2 tabular-nums text-text">{formatNumber(count)}</p>
            <p className="mt-1 text-caption text-text-muted">
              {count === 0 ? "Aucun équipement introuvable ou non vérifié depuis longtemps." : "Introuvables aux derniers inventaires, ou non vérifiés depuis longtemps."}
            </p>
          </div>
          {count > 0 && <Badge tone="warning">À vérifier</Badge>}
        </div>
      </Card>
    </Link>
  );
}

// ------------------------------------------------------------------------------------------------ Vue d'ensemble

const SITUATIONS: Array<{ key: keyof DashboardKpis["overview"]["situation"]; label: string; tone: BadgeTone }> = [
  { key: "inService", label: "En service", tone: "success" },
  { key: "inStock", label: "En stock", tone: "neutral" },
  { key: "inMaintenance", label: "En maintenance", tone: "warning" },
  { key: "broken", label: "En panne", tone: "danger" },
];

/** Total du parc puis chaque situation (nombre, libellé ET pastille : jamais la couleur seule). Somme garantie par l'API. */
function SituationCard({ data }: { data: DashboardKpis }) {
  const { situation } = data.overview;
  const aside = [
    situation.toComplete > 0 ? `${formatNumber(situation.toComplete)} à compléter` : null,
    situation.retired > 0 ? `${formatNumber(situation.retired)} retiré${situation.retired > 1 ? "s" : ""}` : null,
  ].filter(Boolean);
  return (
    <Card>
      <CardHeader title="Équipements" subtitle="Situation actuelle du parc" />
      <p className="text-h1 tabular-nums text-text">
        {formatNumber(data.equipments.total)} <span className="text-body font-normal text-text-muted">équipement{data.equipments.total > 1 ? "s" : ""}</span>
      </p>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2" aria-label="Répartition par situation">
        {SITUATIONS.map((s) => (
          <li key={s.key} className="flex items-center justify-between gap-3 rounded-md bg-surface-sunken px-3 py-2">
            <Badge tone={s.tone}>{s.label}</Badge>
            <span className="text-h3 tabular-nums text-text">{formatNumber(situation[s.key])}</span>
          </li>
        ))}
      </ul>
      {aside.length > 0 && <p className="mt-3 text-caption text-text-muted">En plus : {aside.join(" · ")}.</p>}
    </Card>
  );
}

/** Valeur d'achat (sans amortissement) : on dit combien d'équipements n'ont pas de prix pour ne pas faire croire à un total complet. */
function ValueCard({ data }: { data: DashboardKpis }) {
  const { parkValue } = data.overview;
  return (
    <Card>
      <CardHeader title="Valeur du parc" subtitle="Prix d'achat des équipements non retirés" />
      <p className="text-h1 tabular-nums text-text">{formatFcfa(parkValue.total)}</p>
      <p className="mt-2 text-caption text-text-muted">Valeur d'achat, sans amortissement.</p>
      {parkValue.unpricedCount > 0 && (
        <p className="mt-1 text-caption text-text-muted">
          {parkValue.unpricedCount === 1 ? "1 équipement sans prix d'achat n'est pas compté." : `${formatNumber(parkValue.unpricedCount)} équipements sans prix d'achat ne sont pas comptés.`}
        </p>
      )}
    </Card>
  );
}

function TopDepartmentsCard({ data }: { data: DashboardKpis }) {
  const { topDepartments } = data.overview;
  return (
    <Card>
      <CardHeader title="Services qui utilisent le plus d'équipements" subtitle="Affectés au service, à ses postes ou à ses utilisateurs" />
      {topDepartments.length === 0 ? (
        <p className="text-body text-text-muted">Aucun service n'utilise encore d'équipement.</p>
      ) : (
        <>
          <BarList data={topDepartments.map((d) => ({ label: d.name, value: d.count }))} />
          <p className="mt-3 text-caption text-text-muted">
            <Link to="/departements" className="font-medium text-primary-text underline underline-offset-2">
              Voir les départements
            </Link>
          </p>
        </>
      )}
    </Card>
  );
}

function KeyFigures({ data }: { data: DashboardKpis }) {
  const { total } = data.equipments;
  const { active } = data.assignments;
  const { inProgress } = data.inventories;
  return (
    <Card padded={false} role="group" aria-label="Chiffres clés">
      <div className="grid grid-cols-3 divide-x divide-border">
        <Figure label="Équipements" value={total} hint="dans le parc" to="/equipements" />
        <Figure label="Affectations" value={active} hint="en cours" to="/affectations" />
        <Figure label="Inventaires" value={inProgress} hint={inProgress > 1 ? "campagnes en cours" : "campagne en cours"} to="/inventaires" />
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------------ Répartitions

function StatusCard({ data }: { data: DashboardKpis }) {
  const slices = STATUS_ORDER.filter((s) => (data.equipments.byStatus[s] ?? 0) > 0).map((s) => ({
    label: data.labels.status[s],
    value: data.equipments.byStatus[s] ?? 0,
  }));
  return (
    <Card>
      <CardHeader title="Répartition par statut" subtitle="Tous les équipements du parc" />
      <DonutChart data={slices} centerLabel="équipements" />
    </Card>
  );
}

function CategoryCard({ data }: { data: DashboardKpis }) {
  const top = data.equipments.byCategory.slice(0, TOP_CATEGORIES);
  const hidden = data.equipments.byCategory.length - top.length;
  return (
    <Card>
      <CardHeader title="Équipements par catégorie" subtitle={hidden > 0 ? `${TOP_CATEGORIES} plus fournies sur ${data.equipments.byCategory.length}` : undefined} />
      <BarList
        data={top.map((c) => ({
          label: c.name,
          value: c.total,
          note: c.available === 0 ? "Aucun disponible" : c.available === 1 ? "1 disponible" : `${formatNumber(c.available)} disponibles`,
        }))}
      />
    </Card>
  );
}

function AssignmentsCard({ data }: { data: DashboardKpis }) {
  const rows = ASSIGNEE_ORDER.map((t) => ({ label: data.labels.assigneeType[t], value: data.assignments.byAssigneeType[t] }));
  return (
    <Card>
      <CardHeader title="Affectations en cours" subtitle="Selon le type de bénéficiaire" />
      {data.assignments.active === 0 ? (
        <p className="text-body text-text-muted">Aucune affectation en cours.</p>
      ) : (
        <BarList data={rows} />
      )}
    </Card>
  );
}

// ------------------------------------------------------------------------------------------------ Activité récente

function actorOf(entry: AuditEntry): string {
  if (entry.actorName) return entry.actorName;
  return entry.actorId ? "Compte introuvable" : "Non authentifié";
}

function ActivityCard() {
  const activity = useAuditLogs({ limit: 8 });
  const now = useNow();
  return (
    <Card>
      <CardHeader title="Activité récente" />
      {activity.status === "loading" && (
        <LoadingRegion label="Chargement de l'activité récente">
          <ul className="flex flex-col gap-4">
            {[0, 1, 2, 3, 4].map((i) => (
              <li key={i} className="flex flex-col gap-1.5">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3.5 w-1/3" />
              </li>
            ))}
          </ul>
        </LoadingRegion>
      )}
      {/* Un échec de l'activité ne bloque pas le reste de la page : il reste confiné à cette carte. */}
      {activity.status === "error" && <ErrorState title="Activité indisponible" description="Les dernières actions n'ont pas pu être chargées." onRetry={activity.reload} />}
      {activity.status === "empty" && <p className="text-body text-text-muted">Aucune activité récente.</p>}
      {activity.status === "ready" && activity.data && (
        <>
          <ol className="flex flex-col divide-y divide-border">
            {activity.data.items.map((entry) => (
              <li key={entry.id} className="flex flex-col gap-0.5 py-3 first:pt-0">
                <span className="text-body font-medium text-text">{auditActionLabel(entry.action)}</span>
                <span className="text-caption text-text-muted">
                  {actorOf(entry)} ·{" "}
                  <time dateTime={entry.createdAt} title={formatDate(entry.createdAt)}>
                    {formatRelative(entry.createdAt, now)}
                  </time>
                </span>
              </li>
            ))}
          </ol>
          <Link to="/audit" className="mt-3 inline-flex items-center text-body font-medium text-primary-text underline-offset-4 hover:underline coarse:min-h-touch">
            Voir tout le journal
          </Link>
        </>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------------------------------------ Squelette

function DashboardSkeleton() {
  const card = (key: string, lines: number) => (
    <Card key={key}>
      <Skeleton className="mb-4 h-5 w-1/2" />
      <div className="flex flex-col gap-3">
        {Array.from({ length: lines }, (_, i) => (
          <Skeleton key={i} className="h-4 w-full" />
        ))}
      </div>
    </Card>
  );
  return (
    <LoadingRegion label="Chargement du tableau de bord">
      <div className="flex flex-col gap-6">
        <Card padded={false}>
          <div className="grid grid-cols-3 divide-x divide-border">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex flex-col gap-2 p-3 sm:p-5">
                <Skeleton className="h-3.5 w-1/3" />
                <Skeleton className="h-10 w-1/2" />
                <Skeleton className="h-3.5 w-2/5" />
              </div>
            ))}
          </div>
        </Card>
        <div className="grid gap-6 xl:grid-cols-3">
          <div className="grid gap-6 md:grid-cols-2 xl:col-span-2">
            {card("statut", 5)}
            {card("categorie", 5)}
          </div>
          {card("activite", 6)}
        </div>
      </div>
    </LoadingRegion>
  );
}

// ------------------------------------------------------------------------------------------------ Page

export default function DashboardPage() {
  const dashboard = useDashboard();
  const can = useCan();
  const equipmentExport = useEquipmentExport();
  const data = dashboard.status === "ready" ? dashboard.data : undefined;
  // L'activité vient du journal d'audit (réservé aux rôles de contrôle) : sans ce droit, la carte n'est pas affichée ni demandée.
  const showActivity = can("audit:read");

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-h1 text-text">Tableau de bord</h1>
          {data && <p className="mt-1 text-body text-text-muted">Données du {formatDate(data.updatedAt)}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {can("equipment:export") && (
            <Button
              variant="secondary"
              leadingIcon={<Download className="size-4" aria-hidden="true" />}
              loading={equipmentExport.pending}
              onClick={() =>
                void equipmentExport.exportEquipments({}, { count: data?.equipments.total ?? 0, filtered: false, mockTitle: "Export du parc lancé (simulation)" })
              }
            >
              Exporter le parc
            </Button>
          )}
          {can("equipment:write") && (
            <Link to="/equipements/nouveau" className={buttonClasses("primary", "md")}>
              <Plus className="size-4" aria-hidden="true" />
              Ajouter un équipement
            </Link>
          )}
        </div>
      </header>

      {dashboard.status === "loading" && <DashboardSkeleton />}

      {dashboard.status === "error" && (
        <Card padded={false}>
          <ErrorState title="Le tableau de bord n'a pas pu être chargé" onRetry={dashboard.reload} />
        </Card>
      )}

      {dashboard.status === "empty" && (
        <Card padded={false}>
          <EmptyState
            title="Aucun équipement dans le parc"
            description="Ajoutez le premier équipement, ou importez un fichier, pour voir ici sa répartition et son activité."
            action={
              can("equipment:write") ? (
                <Link to="/equipements/nouveau" className={buttonClasses("primary", "md")}>
                  <Plus className="size-4" aria-hidden="true" />
                  Ajouter un équipement
                </Link>
              ) : undefined
            }
          />
        </Card>
      )}

      {data && (
        <div className="flex flex-col gap-6">
          <KeyFigures data={data} />
          <div className="grid gap-6 lg:grid-cols-2 2xl:grid-cols-3">
            <SituationCard data={data} />
            <ValueCard data={data} />
            <div className="lg:col-span-2 2xl:col-span-1">
              <TopDepartmentsCard data={data} />
            </div>
          </div>
          {data.inventories.ghostEquipments !== undefined && <GhostsCard count={data.inventories.ghostEquipments} />}
          <div className="grid gap-6 xl:grid-cols-3">
            <div className={`flex min-w-0 flex-col gap-6 ${showActivity ? "xl:col-span-2" : "xl:col-span-3"}`}>
              <div className="grid gap-6 md:grid-cols-2">
                <StatusCard data={data} />
                <CategoryCard data={data} />
              </div>
              <AssignmentsCard data={data} />
            </div>
            {showActivity && <ActivityCard />}
          </div>
        </div>
      )}
    </div>
  );
}
