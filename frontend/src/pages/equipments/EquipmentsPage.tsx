import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Eye, FileDown, Pencil, Plus, Search, Trash, Trash2, Upload } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { PurgeListDialog } from "../../components/PurgeListDialog";
import { StatusBadge } from "../../components/ui/Badge";
import { Button, buttonClasses } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Checkbox } from "../../components/ui/Checkbox";
import { Input } from "../../components/ui/Input";
import { Pagination } from "../../components/ui/Pagination";
import { Select } from "../../components/ui/Select";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { DataTable, type Column } from "../../components/ui/Table";
import { Tooltip } from "../../components/ui/Tooltip";
import { useToast } from "../../components/ui/Toast";
import { STATUS_LABELS, toBadgeStatus } from "../../data/labels";
import { useCategories, useEquipments } from "../../data/providers";
import type { ApiEquipmentStatus, Equipment } from "../../data/types";
import { pluralize } from "../../lib/format";
import { useSimulated } from "../../api/useSimulated";
import { useCan } from "../../session/useCan";
import { EquipmentDeleteFlow } from "./EquipmentDeleteFlow";
import { ImportEquipmentsDialog } from "./ImportEquipmentsDialog";
import { useEquipmentExport } from "./useEquipmentExport";
import { useSheetPdf } from "./useSheetPdf";
import { EquipmentThumb } from "./EquipmentThumb";
import { SORT_OPTIONS, toQuery, useEquipmentFilters } from "./filters";

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 250;

const STATUS_OPTIONS = [
  { value: "", label: "Tous les statuts" },
  ...(["AVAILABLE", "ASSIGNED", "IN_MAINTENANCE", "A_COMPLETER", "RETIRED"] as ApiEquipmentStatus[]).map((s) => ({ value: s, label: STATUS_LABELS[s] })),
];

const baseColumns: Column<Equipment>[] = [
  {
    key: "name",
    header: "Équipement",
    // Largeur minimale : sans elle, la colonne s'écrase et chaque ligne passe sur trois lignes.
    className: "sm:min-w-[11rem] xl:min-w-[15rem]",
    cell: (e) => (
      <span className="flex items-center gap-3">
        <EquipmentThumb equipment={e} />
        <span className="flex min-w-0 flex-col">
          <span>{e.name}</span>
          {(e.brand || e.model) && <span className="text-caption font-normal text-text-muted">{[e.brand, e.model].filter(Boolean).join(" ")}</span>}
        </span>
      </span>
    ),
  },
  { key: "inventory", header: "N° inventaire", cell: (e) => e.inventoryNumber, mono: true, className: "sm:whitespace-nowrap" },
  { key: "serial", header: "Série", cell: (e) => e.serialNumber, mono: true, className: "sm:min-w-[9rem] xl:min-w-[9.5rem]" },
  { key: "category", header: "Catégorie", cell: (e) => e.category.name, hideOnTablet: true },
  { key: "status", header: "Statut", cell: (e) => <StatusBadge status={toBadgeStatus(e.status)} />, className: "sm:whitespace-nowrap" },
  { key: "location", header: "Emplacement", cell: (e) => e.location ?? "—", hideOnLaptop: true, className: "sm:min-w-[8.5rem]" },
];

const iconButton =
  "inline-flex size-11 items-center justify-center rounded-md text-text-muted transition-colors duration-fast ease-standard hover:bg-surface-sunken hover:text-text sm:size-10 sm:fine:size-9";

/** Actions d'une ligne : voir le détail, modifier, supprimer. Boutons à icône, nommés avec l'équipement et dotés d'une info-bulle. */
function RowActions({ equipment: e, onDelete }: { equipment: Equipment; onDelete: () => void }) {
  // Un rôle en lecture seule ne voit que « Voir le détail » : l'API refuserait de toute façon les deux autres actions.
  const canWrite = useCan()("equipment:write");
  return (
    <span className="flex items-center justify-end gap-0 xl:gap-1">
      <Tooltip content="Voir le détail">
        <Link to={`/equipements/${e.id}`} aria-label={`Voir le détail de ${e.name}`} className={iconButton}>
          <Eye className="size-5" aria-hidden="true" />
        </Link>
      </Tooltip>
      {canWrite && (
        <>
          <Tooltip content="Modifier">
            <Link to={`/equipements/${e.id}/modifier`} aria-label={`Modifier ${e.name}`} className={iconButton}>
              <Pencil className="size-5" aria-hidden="true" />
            </Link>
          </Tooltip>
          <Tooltip content="Supprimer">
            <button type="button" aria-label={`Supprimer ${e.name}`} onClick={onDelete} className={`${iconButton} hover:text-danger`}>
              <Trash2 className="size-5" aria-hidden="true" />
            </button>
          </Tooltip>
        </>
      )}
    </span>
  );
}

/**
 * Champ de recherche : le texte tapé s'affiche tout de suite, l'adresse (donc la requête) suit après une courte pause.
 * Son état de saisie vit ici, pas dans la page : une frappe ne refait le rendu que de ce champ, pas de toute la liste.
 */
function SearchField({ value, onCommit }: { value: string; onCommit: (q: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const onChange = (next: string) => {
    setDraft(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      onCommit(next.trim());
      setDraft(null);
    }, SEARCH_DEBOUNCE_MS);
  };
  return (
    <Input
      label="Rechercher"
      type="search"
      enterKeyHint="search"
      autoComplete="off"
      placeholder="Nom, série, n° d'inventaire…"
      value={draft ?? value}
      onChange={(e) => onChange(e.target.value)}
      trailing={<Search className="mr-3 size-5 text-text-subtle" aria-hidden="true" />}
    />
  );
}

function ListSkeleton() {
  return (
    <LoadingRegion label="Chargement des équipements">
      <Card padded={false}>
        <ul className="divide-y divide-border">
          {Array.from({ length: 8 }, (_, i) => (
            <li key={i} className="flex items-center gap-4 p-4">
              <Skeleton className="size-10 shrink-0" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3.5 w-1/3" />
              </div>
              <Skeleton className="hidden h-6 w-24 sm:block" />
            </li>
          ))}
        </ul>
      </Card>
    </LoadingRegion>
  );
}

export default function EquipmentsPage() {
  const navigate = useNavigate();
  const can = useCan();
  const { notify } = useToast();
  const { filters, update, reset, active } = useEquipmentFilters();
  const query = useMemo(() => toQuery(filters, PAGE_SIZE), [filters]);
  const equipments = useEquipments(query);
  const categories = useCategories();
  const sim = useSimulated();
  const equipmentExport = useEquipmentExport();
  const sheetPdf = useSheetPdf();
  const [deleting, setDeleting] = useState<Equipment | null>(null);
  const [importing, setImporting] = useState(false);
  const [purging, setPurging] = useState(false);
  // Période en cours de saisie : tant qu'elle est incohérente (fin avant début), elle reste ici et n'atteint pas l'adresse.
  const [draftPeriod, setDraftPeriod] = useState<{ from: string; to: string } | null>(null);
  const period = draftPeriod ?? { from: filters.from, to: filters.to };
  const periodError = period.from !== "" && period.to !== "" && period.to < period.from ? "La date de fin doit être le même jour ou après la date de début." : undefined;
  const onPeriod = (patch: Partial<{ from: string; to: string }>) => {
    const next = { ...period, ...patch };
    if (next.from !== "" && next.to !== "" && next.to < next.from) {
      setDraftPeriod(next);
      return;
    }
    setDraftPeriod(null);
    update(next);
  };
  const columns: Column<Equipment>[] = [
    ...baseColumns,
    { key: "actions", header: "Actions", align: "right", className: "sm:!px-2", cell: (e) => <RowActions equipment={e} onDelete={() => setDeleting(e)} /> },
  ];

  // Remonter le champ de recherche (changer sa clé) efface une saisie en cours quand on réinitialise les filtres.
  const [searchKey, setSearchKey] = useState(0);

  // Sélection : propre à l'affichage courant (filtres + page). Changer de liste la vide, sans effet ni état résiduel.
  const resultKey = JSON.stringify(query);
  const [picked, setPicked] = useState<{ key: string; ids: ReadonlySet<string> }>({ key: resultKey, ids: new Set() });
  const selected = picked.key === resultKey ? picked.ids : new Set<string>();
  const setSelected = (ids: Set<string>) => setPicked({ key: resultKey, ids });

  const page = equipments.data;
  const rows = page?.items ?? [];
  const total = page?.meta.total ?? 0;
  const selectedRows = rows.filter((e) => selected.has(e.id));
  const unavailable = selectedRows.filter((e) => e.status !== "AVAILABLE").length;
  const allSelected = rows.length > 0 && selectedRows.length === rows.length;

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const exportList = () =>
    equipmentExport.exportEquipments(
      { search: query.q, status: query.status, categoryId: query.categoryId, createdFrom: query.createdFrom, createdTo: query.createdTo },
      { count: total, filtered: active, mockTitle: `Export CSV lancé : ${pluralize(total, "équipement")}${active ? " (filtres appliqués)" : ""} (simulation)` },
    );

  const subtitle = page ? (active ? `${pluralize(total, "résultat")}` : pluralize(total, "équipement")) : undefined;
  const firstLoad = equipments.status === "loading" && !page;
  const showTable = page && rows.length > 0 && equipments.status !== "error";
  const emptyResult = (equipments.status === "empty" || (page && rows.length === 0)) && equipments.status !== "error";

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-h1 text-text">Équipements</h1>
          {subtitle && (
            // Pendant une mise à jour, le total affiché est celui de la requête précédente : il est atténué comme la liste.
            <p className={`mt-1 text-body tabular-nums text-text-muted transition-opacity duration-base ${equipments.stale ? "opacity-60" : ""}`}>{subtitle}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {can("equipment:import") && (
            <Button variant="secondary" leadingIcon={<Upload className="size-4" aria-hidden="true" />} onClick={() => setImporting(true)}>
              Importer
            </Button>
          )}
          {can("equipment:export") && (
            <Button
              variant="secondary"
              leadingIcon={<Download className="size-4" aria-hidden="true" />}
              loading={equipmentExport.pending}
              onClick={() => void exportList()}
            >
              Exporter
            </Button>
          )}
          {can("list:purge") && (
            <Button variant="secondary" leadingIcon={<Trash className="size-4" aria-hidden="true" />} onClick={() => setPurging(true)}>
              Vider la liste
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

      <Card>
        <form role="search" aria-label="Filtrer les équipements" onSubmit={(e) => e.preventDefault()} className="flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(0,1.1fr)]">
            <SearchField key={searchKey} value={filters.q} onCommit={(q) => update({ q })} />
            <Select label="Statut" value={filters.status} onChange={(e) => update({ status: e.target.value as ApiEquipmentStatus | "" })} options={STATUS_OPTIONS} />
            <Select
              label="Catégorie"
              value={filters.categoryId}
              onChange={(e) => update({ categoryId: e.target.value })}
              options={[{ value: "", label: "Toutes les catégories" }, ...(categories.data ?? []).map((c) => ({ value: c.id, label: c.name }))]}
            />
            <Select label="Trier par" value={filters.sort} onChange={(e) => update({ sort: e.target.value as typeof filters.sort })} options={SORT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(0,1.1fr)]">
            <Input label="Ajouté du" type="date" value={period.from} max={period.to || undefined} onChange={(e) => onPeriod({ from: e.target.value })} />
            <Input label="Ajouté au" type="date" value={period.to} min={period.from || undefined} error={periodError} onChange={(e) => onPeriod({ to: e.target.value })} />
          </div>
          {active && (
            <div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchKey((k) => k + 1);
                  setDraftPeriod(null);
                  reset();
                }}
              >
                Effacer les filtres
              </Button>
            </div>
          )}
        </form>
      </Card>

      {firstLoad && <ListSkeleton />}

      {equipments.status === "error" && (
        <Card padded={false}>
          <ErrorState title="La liste des équipements n'a pas pu être chargée" onRetry={equipments.reload} />
        </Card>
      )}

      {emptyResult && (
        <Card padded={false}>
          {active ? (
            <EmptyState
              title="Aucun résultat"
              description="Aucun équipement ne correspond à ces critères. Modifiez la recherche ou effacez les filtres."
              action={
                <Button variant="secondary" onClick={reset}>
                  Effacer les filtres
                </Button>
              }
            />
          ) : (
            <EmptyState
              title="Aucun équipement dans le parc"
              description="Ajoutez le premier équipement pour commencer le suivi."
              action={
                can("equipment:write") ? (
                  <Link to="/equipements/nouveau" className={buttonClasses("primary", "md")}>
                    <Plus className="size-4" aria-hidden="true" />
                    Ajouter un équipement
                  </Link>
                ) : undefined
              }
            />
          )}
        </Card>
      )}

      {showTable && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Checkbox
              label="Tout sélectionner sur cette page"
              checked={allSelected}
              indeterminate={selectedRows.length > 0 && !allSelected}
              onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((e) => e.id)))}
            />
            <div role="status" aria-live="polite" className="flex flex-wrap items-center gap-3">
              {selectedRows.length > 0 && (
                <>
                  <span className="text-body font-medium text-text">{pluralize(selectedRows.length, "sélectionné")}</span>
                  <Button
                    size="sm"
                    disabled={unavailable > 0}
                    onClick={() => navigate("/affectations", { state: { equipmentIds: selectedRows.map((e) => e.id) } })}
                  >
                    Affecter la sélection
                  </Button>
                  {can("equipment:write") && (
                    <Button variant="secondary" size="sm" onClick={() => navigate(`/etiquettes?ids=${selectedRows.map((e) => e.id).join(",")}`)}>
                      Imprimer les étiquettes
                    </Button>
                  )}
                  {sheetPdf.progress ? (
                    <>
                      <span className="text-body tabular-nums text-text-muted">
                        Génération du PDF : {sheetPdf.progress.done} / {sheetPdf.progress.total}
                      </span>
                      <Button variant="secondary" size="sm" onClick={sheetPdf.cancel}>
                        Annuler
                      </Button>
                    </>
                  ) : (
                    <Button variant="secondary" size="sm" leadingIcon={<FileDown className="size-4" aria-hidden="true" />} onClick={() => void sheetPdf.run(selectedRows)}>
                      Fiches PDF
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                    Tout désélectionner
                  </Button>
                  {unavailable > 0 && (
                    <span className="text-caption text-text-muted">
                      Seuls les équipements disponibles peuvent être affectés : {unavailable === 1 ? "1 équipement sélectionné ne l'est pas" : `${unavailable} équipements sélectionnés ne le sont pas`}.
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          <div aria-busy={equipments.stale || undefined} className={equipments.stale ? "opacity-60 transition-opacity duration-base" : "transition-opacity duration-base"}>
            <DataTable
              caption="Liste des équipements"
              columns={columns}
              rows={rows}
              rowKey={(e) => e.id}
              onRowClick={(e) => navigate(`/equipements/${e.id}`)}
              selection={{ selected, onToggle: toggle, label: (e) => `Sélectionner ${e.name}` }}
            />
          </div>
          <p className="sr-only" role="status">
            {equipments.stale ? "Mise à jour de la liste…" : ""}
          </p>

          {page && (
            <div className="flex flex-col gap-3">
              <p className="text-caption tabular-nums text-text-muted">
                Affichage de {(page.meta.page - 1) * page.meta.limit + 1} à {(page.meta.page - 1) * page.meta.limit + rows.length} sur {pluralize(page.meta.total, "équipement")}
              </p>
              <Pagination page={page.meta.page} pageCount={page.meta.totalPages} onPageChange={(p) => update({ page: p }, { replace: false })} />
            </div>
          )}
        </div>
      )}

      {importing && <ImportEquipmentsDialog onClose={() => setImporting(false)} />}
      {purging && (
        <PurgeListDialog
          list="equipments"
          noun="équipement"
          title="Vider la liste des équipements"
          description="Tous les équipements sont supprimés, avec leurs affectations, retours, transferts et lignes d'inventaire. Les catégories et les fournisseurs sont conservés."
          invalidate={["equipments", "equipment", "assignments", "inventories"]}
          onClose={() => setPurging(false)}
        />
      )}

      {deleting && (
        <EquipmentDeleteFlow
          equipment={deleting}
          onClose={() => setDeleting(null)}
          onReturn={() => navigate("/affectations", { state: { equipmentId: deleting.id, action: "return" } })}
          onDone={(outcome) => {
            notify(outcome === "retired" ? { title: sim(`« ${deleting.name} » retiré du parc`), tone: "info" } : { title: sim(`« ${deleting.name} » supprimé`), tone: "danger" });
            setDeleting(null);
          }}
        />
      )}
    </div>
  );
}
