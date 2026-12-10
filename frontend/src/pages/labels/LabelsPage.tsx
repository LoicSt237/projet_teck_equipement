import { useMemo, useState } from "react";
import { Plus, Printer, Search, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { QrCode } from "../../components/QrCode";
import { Button, buttonClasses } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { useEquipments, useEquipmentsByIds } from "../../data/providers";
import type { Equipment } from "../../data/types";
import { useDebouncedValue } from "../../lib/useDebouncedValue";
import { pluralize } from "../../lib/format";
import { equipmentQrUrl } from "../../lib/qr";

/** Étiquettes par page A4 : 3 colonnes × 7 lignes. Une étiquette n'est JAMAIS coupée entre deux pages (pages fixes). */
export const LABELS_PER_PAGE = 21;
/** Plafond par impression : au-delà, le navigateur peine et la planche devient ingérable. */
export const MAX_LABELS = 100;

/** Répartit les étiquettes en pages complètes de `size`, la dernière pouvant être partielle. */
export function paginate<T>(items: readonly T[], size = LABELS_PER_PAGE): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += size) pages.push(items.slice(i, i + size));
  return pages;
}

const uniqueIds = (raw: string | null): string[] => [...new Set((raw ?? "").split(",").map((s) => s.trim()).filter(Boolean))].slice(0, MAX_LABELS);

function Label({ equipment }: { equipment: Equipment }) {
  return (
    <li className="label flex items-center gap-2 overflow-hidden rounded-sm border border-border p-2">
      <QrCode value={equipmentQrUrl(window.location.origin, equipment.id)} size={96} label={`QR code de ${equipment.inventoryNumber}`} className="shrink-0" />
      <div className="min-w-0">
        <p className="font-mono text-label-mono font-bold leading-tight">{equipment.inventoryNumber}</p>
        <p className="mt-0.5 line-clamp-2 text-caption font-medium leading-tight [overflow-wrap:anywhere]">{equipment.name}</p>
        {equipment.location && <p className="mt-0.5 line-clamp-1 text-caption leading-tight">{equipment.location}</p>}
      </div>
    </li>
  );
}

/**
 * Planche d'étiquettes imprimables : sélection d'équipements (depuis la liste, la fiche ou la recherche), aperçu identique à la
 * feuille imprimée, impression par le navigateur (« Enregistrer en PDF » compris).
 */
export default function LabelsPage() {
  const [params, setParams] = useSearchParams();
  const ids = useMemo(() => uniqueIds(params.get("ids")), [params]);
  const chosen = useEquipmentsByIds(ids);
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 250);
  const found = useEquipments({ q: q || undefined, limit: 10 });

  const equipments = useMemo(() => {
    const byId = new Map((chosen.data ?? []).map((e) => [e.id, e]));
    return ids.map((id) => byId.get(id)).filter((e): e is Equipment => Boolean(e));
  }, [chosen.data, ids]);
  const pages = useMemo(() => paginate(equipments), [equipments]);

  const setIds = (next: string[]) => {
    const copy = new URLSearchParams(params);
    if (next.length) copy.set("ids", next.join(","));
    else copy.delete("ids");
    setParams(copy, { replace: true });
  };
  const add = (id: string) => !ids.includes(id) && ids.length < MAX_LABELS && setIds([...ids, id]);
  const remove = (id: string) => setIds(ids.filter((x) => x !== id));
  const full = ids.length >= MAX_LABELS;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4 print:hidden">
        <div className="min-w-0">
          <h1 className="text-h1 text-text">Étiquettes</h1>
          <p className="mt-1 text-body text-text-muted">
            Choisissez des équipements, vérifiez l'aperçu puis imprimez la planche A4 ({LABELS_PER_PAGE} étiquettes par page). Le QR code ouvre la fiche de l'équipement.
          </p>
        </div>
        <Button leadingIcon={<Printer className="size-4" aria-hidden="true" />} disabled={equipments.length === 0} onClick={() => window.print()}>
          Imprimer{equipments.length > 0 ? ` (${pluralize(equipments.length, "étiquette")})` : ""}
        </Button>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] print:hidden">
        <Card>
          <form role="search" aria-label="Ajouter des équipements" onSubmit={(e) => e.preventDefault()} className="flex flex-col gap-3">
            <Input
              label="Rechercher un équipement"
              type="search"
              autoComplete="off"
              placeholder="Nom, série, n° d'inventaire…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              trailing={<Search className="mr-3 size-5 text-text-subtle" aria-hidden="true" />}
              disabled={full}
              hint={full ? `Maximum atteint : ${MAX_LABELS} étiquettes par impression.` : undefined}
            />
          </form>
          {found.status === "error" && <ErrorState title="La recherche a échoué" onRetry={found.reload} />}
          {found.data && (
            <ul className="mt-3 divide-y divide-border" aria-label="Résultats de la recherche">
              {found.data.items.map((e) => {
                const already = ids.includes(e.id);
                return (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 text-body">
                      <span className="block font-mono text-caption text-text-muted">{e.inventoryNumber}</span>
                      <span className="block text-text [overflow-wrap:anywhere]">{e.name}</span>
                    </span>
                    <Button size="sm" variant="secondary" disabled={already || full} leadingIcon={<Plus className="size-4" aria-hidden="true" />} aria-label={`${already ? "Ajouté" : "Ajouter"} ${e.name}`} onClick={() => add(e.id)}>
                      {already ? "Ajouté" : "Ajouter"}
                    </Button>
                  </li>
                );
              })}
              {found.data.items.length === 0 && <li className="py-3 text-body text-text-muted">Aucun équipement trouvé.</li>}
            </ul>
          )}
        </Card>

        <div className="min-w-0">
          {ids.length > 0 && chosen.status === "loading" && (
            <LoadingRegion label="Chargement des étiquettes">
              <Skeleton className="h-48 w-full" />
            </LoadingRegion>
          )}
          {chosen.status === "error" && (
            <Card padded={false}>
              <ErrorState title="Les étiquettes n'ont pas pu être chargées" onRetry={chosen.reload} />
            </Card>
          )}
          {ids.length === 0 && (
            <Card padded={false}>
              <EmptyState
                title="Aucune étiquette choisie"
                description="Recherchez un équipement à gauche, ou sélectionnez-en plusieurs dans la liste du parc."
                action={
                  <Link to="/equipements" className={buttonClasses("secondary", "md")}>
                    Aller à la liste du parc
                  </Link>
                }
              />
            </Card>
          )}
          {equipments.length > 0 && (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden" aria-label="Équipements choisis">
                {equipments.map((e) => (
                  <span key={e.id} className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-3 py-1 text-caption text-text">
                    {e.inventoryNumber}
                    <button type="button" aria-label={`Retirer ${e.name}`} className="rounded-full p-0.5 text-text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring" onClick={() => remove(e.id)}>
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Planche : visible à l'écran (aperçu) et seule visible à l'impression. */}
      {equipments.length > 0 && (
        <section aria-label="Planche d'étiquettes" tabIndex={0} className="label-sheet flex flex-col gap-4 print:gap-0">
          {pages.map((page, index) => (
            <div key={index} className="label-page" data-page={index + 1}>
              <ul className="label-grid">
                {page.map((e) => (
                  <Label key={e.id} equipment={e} />
                ))}
              </ul>
              <p className="mt-1 text-center text-caption text-text-muted print:hidden">
                Page {index + 1} sur {pages.length}
              </p>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
