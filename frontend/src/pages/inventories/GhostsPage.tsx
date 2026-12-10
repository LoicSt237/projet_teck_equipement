import { useState } from "react";
import { EyeOff } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "../../components/ui/Badge";
import { Breadcrumb } from "../../components/ui/Breadcrumb";
import { buttonClasses } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Select } from "../../components/ui/Select";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { DataTable, type Column } from "../../components/ui/Table";
import { useGhosts } from "../../data/providers";
import type { Ghost } from "../../data/types";
import { formatDate, pluralize } from "../../lib/format";

const MONTH_OPTIONS = [
  { value: "3", label: "3 mois" },
  { value: "6", label: "6 mois" },
  { value: "12", label: "12 mois" },
];
const REASON_OPTIONS = [
  { value: "", label: "Tous les motifs" },
  { value: "MISSING_TWICE", label: "Introuvables aux 2 derniers inventaires" },
  { value: "NOT_VERIFIED", label: "Non vérifiés depuis longtemps" },
];

const columns: Column<Ghost>[] = [
  {
    key: "equipment",
    header: "Équipement",
    className: "sm:min-w-[14rem]",
    cell: (g) => (
      <span className="flex min-w-0 flex-col">
        <Link to={`/equipements/${g.equipmentId}`} className="font-medium text-primary-text underline-offset-2 hover:underline [overflow-wrap:anywhere]">
          {g.name}
        </Link>
        <span className="font-mono text-caption font-normal text-text-muted">{g.inventoryNumber}</span>
      </span>
    ),
  },
  {
    key: "reason",
    header: "Motif",
    className: "sm:min-w-[14rem]",
    cell: (g) =>
      g.reason === "MISSING_TWICE" ? (
        <Badge tone="danger">{`Introuvable aux ${g.missedInventories} derniers inventaires`}</Badge>
      ) : (
        <Badge tone="warning">{`Non vérifié depuis ${g.monthsSinceVerified} mois`}</Badge>
      ),
  },
  { key: "last", header: "Dernière vérification", cell: (g) => (g.lastVerifiedAt ? formatDate(g.lastVerifiedAt) : "Jamais"), className: "sm:whitespace-nowrap", hideOnTablet: true },
  { key: "location", header: "Localisation", cell: (g) => g.location ?? "—", hideOnTablet: true },
];

/**
 * Équipements « fantômes » : introuvables aux deux derniers inventaires clôturés, ou affectés mais jamais vérifiés depuis plusieurs mois.
 * Calculés par l'API à chaque lecture ; l'écran ne fait que les filtrer par motif et régler le délai.
 */
export default function GhostsPage() {
  const [months, setMonths] = useState("6");
  const [reason, setReason] = useState("");
  const ghosts = useGhosts(Number(months));
  const all = ghosts.data ?? [];
  const items = reason ? all.filter((g) => g.reason === reason) : all;

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumb items={[{ label: "Inventaires", to: "/inventaires" }, { label: "Équipements à surveiller" }]} />
      <header className="min-w-0">
        <h1 className="text-h1 text-text">Équipements à surveiller</h1>
        <p className="mt-1 text-body text-text-muted">
          Équipements introuvables lors des deux derniers inventaires, ou affectés sans aucune vérification depuis le délai choisi. Un équipement retrouvé lors d'un pointage disparaît de la liste.
        </p>
      </header>

      <Card>
        <form role="search" aria-label="Filtrer les équipements à surveiller" onSubmit={(e) => e.preventDefault()} className="grid gap-4 md:grid-cols-2">
          <Select label="Motif" value={reason} onChange={(e) => setReason(e.target.value)} options={REASON_OPTIONS} />
          <Select label="Sans vérification depuis" value={months} onChange={(e) => setMonths(e.target.value)} options={MONTH_OPTIONS} hint="S'applique aux équipements affectés." />
        </form>
      </Card>

      {ghosts.status === "loading" && !ghosts.data && (
        <LoadingRegion label="Chargement de la liste">
          <Skeleton className="h-40 w-full" />
        </LoadingRegion>
      )}
      {ghosts.status === "error" && (
        <Card padded={false}>
          <ErrorState title="La liste n'a pas pu être chargée" onRetry={ghosts.reload} />
        </Card>
      )}
      {ghosts.data && items.length === 0 && (
        <Card padded={false}>
          <EmptyState
            icon={EyeOff}
            title={reason ? "Aucun équipement pour ce motif" : "Aucun équipement à surveiller"}
            description={reason ? "Changez de motif ou de délai pour voir les autres équipements." : "Tous les équipements ont été retrouvés ou vérifiés récemment."}
            action={
              <Link to="/inventaires" className={buttonClasses("secondary", "md")}>
                Aller aux inventaires
              </Link>
            }
          />
        </Card>
      )}
      {ghosts.data && items.length > 0 && (
        <div className="flex flex-col gap-3">
          <p className="text-body tabular-nums text-text-muted" role="status">
            {pluralize(items.length, "équipement")} à surveiller
          </p>
          <DataTable caption="Équipements à surveiller" columns={columns} rows={items} rowKey={(g) => g.equipmentId} />
        </div>
      )}
    </div>
  );
}
