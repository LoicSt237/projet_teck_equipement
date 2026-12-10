import { useState } from "react";
import { Wrench } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Modal } from "../../components/ui/Overlay";
import { Pagination } from "../../components/ui/Pagination";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { DataTable, type Column } from "../../components/ui/Table";
import { useToast } from "../../components/ui/Toast";
import { useEquipments, useMockData } from "../../data/providers";
import type { Equipment } from "../../data/types";
import { formatNumber, formatRelative, pluralize } from "../../lib/format";
import { EquipmentThumb } from "../equipments/EquipmentThumb";

const PAGE_SIZE = 20;

/**
 * Maintenance : l'API ne gère pas de tickets d'intervention (priorité, technicien, planification). Seul le statut « En maintenance »
 * d'un équipement existe : cet écran liste donc les équipements indisponibles pour cette raison et permet de les remettre en service.
 */
export default function MaintenancePage() {
  const navigate = useNavigate();
  const { notify } = useToast();
  const { now } = useMockData();
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<Equipment | null>(null);
  const list = useEquipments({ status: "IN_MAINTENANCE", sortBy: "createdAt", sortOrder: "desc", page, limit: PAGE_SIZE });
  const all = useEquipments({ limit: 1 });

  const items = list.data?.items ?? [];
  const meta = list.data?.meta;
  const empty = (list.status === "empty" || (list.data && items.length === 0)) && list.status !== "error";
  const share = meta && all.data && all.data.meta.total > 0 ? Math.round((meta.total / all.data.meta.total) * 100) : null;

  const columns: Column<Equipment>[] = [
    {
      key: "equipment",
      header: "Équipement",
      className: "sm:min-w-[15rem]",
      cell: (e) => (
        <span className="flex items-center gap-3">
          <EquipmentThumb equipment={e} />
          <span className="flex min-w-0 flex-col">
            <span>{e.name}</span>
            <span className="font-mono text-caption font-normal text-text-muted">{e.serialNumber}</span>
          </span>
        </span>
      ),
    },
    { key: "category", header: "Catégorie", cell: (e) => e.category.name },
    { key: "location", header: "Emplacement", cell: (e) => e.location ?? "—", hideOnTablet: true },
    { key: "since", header: "Mis à jour", cell: (e) => formatRelative(e.updatedAt, now), className: "sm:whitespace-nowrap" },
    {
      key: "actions",
      header: "Action",
      align: "right",
      cell: (e) => (
        <Button size="sm" variant="secondary" aria-label={`Remettre en service : ${e.name}`} onClick={() => setTarget(e)}>
          Remettre en service
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header className="min-w-0">
        <h1 className="text-h1 text-text">Maintenance</h1>
        <p className="mt-1 text-body text-text-muted">Équipements actuellement indisponibles pour cause de maintenance ou de réparation.</p>
      </header>

      <section aria-label="Indicateurs" className="grid gap-4 sm:grid-cols-2">
        <Card>
          <p className="text-label text-text-muted">En maintenance</p>
          <p className="mt-1 text-h1 tabular-nums text-text">{meta ? formatNumber(meta.total) : "—"}</p>
          <p className="text-caption text-text-muted">{meta ? pluralize(meta.total, "équipement indisponible", "équipements indisponibles") : "chargement…"}</p>
        </Card>
        <Card>
          <p className="text-label text-text-muted">Part du parc</p>
          <p className="mt-1 text-h1 tabular-nums text-text">{share === null ? "—" : `${share} %`}</p>
          <p className="text-caption text-text-muted">des équipements enregistrés</p>
        </Card>
      </section>

      {list.status === "loading" && !list.data && (
        <LoadingRegion label="Chargement des équipements en maintenance">
          <Card padded={false}>
            <ul className="divide-y divide-border">
              {Array.from({ length: 4 }, (_, i) => (
                <li key={i} className="flex items-center gap-4 p-4">
                  <Skeleton className="size-10 shrink-0" />
                  <Skeleton className="h-4 w-1/2" />
                </li>
              ))}
            </ul>
          </Card>
        </LoadingRegion>
      )}
      {list.status === "error" && (
        <Card padded={false}>
          <ErrorState title="La liste n'a pas pu être chargée" onRetry={list.reload} />
        </Card>
      )}
      {empty && (
        <Card padded={false}>
          <EmptyState title="Aucun équipement en maintenance" description="Tout le parc est opérationnel. Un équipement passe en maintenance depuis sa fiche." icon={Wrench} />
        </Card>
      )}
      {list.data && items.length > 0 && list.status !== "error" && (
        <div className="flex flex-col gap-4">
          <DataTable caption="Équipements en maintenance" columns={columns} rows={items} rowKey={(e) => e.id} onRowClick={(e) => navigate(`/equipements/${e.id}`)} />
          {meta && <Pagination page={meta.page} pageCount={meta.totalPages} onPageChange={setPage} />}
        </div>
      )}

      <Modal
        open={target !== null}
        onClose={() => setTarget(null)}
        title="Remettre en service ?"
        description={target ? `« ${target.name} » redeviendra disponible et pourra être affecté.` : undefined}
        footer={
          <>
            <Button variant="secondary" data-autofocus onClick={() => setTarget(null)}>
              Annuler
            </Button>
            <Button
              onClick={() => {
                notify({ tone: "success", title: `${target?.name ?? "Équipement"} remis en service (simulation)` });
                setTarget(null);
              }}
            >
              Remettre en service
            </Button>
          </>
        }
      />
    </div>
  );
}
