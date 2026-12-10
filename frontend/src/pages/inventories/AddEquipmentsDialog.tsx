import { useId, useState } from "react";
import { Search } from "lucide-react";
import { ApiError } from "../../api/http";
import { useMutation } from "../../api/useMutation";
import { useSimulated } from "../../api/useSimulated";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Checkbox } from "../../components/ui/Checkbox";
import { Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Overlay";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { invalidateResources, useEquipments } from "../../data/providers";
import { pluralize } from "../../lib/format";
import { useDebouncedValue } from "../../lib/useDebouncedValue";
import { useApi } from "../../session/SessionProvider";

const PAGE = 50;

/**
 * Ajoute des équipements à une campagne en cours (`POST /inventories/:id/items`). Recherche par nom ou numéro de série ; la
 * sélection est conservée d'une recherche à l'autre ; les équipements déjà dans la campagne ne sont pas sélectionnables.
 */
export function AddEquipmentsDialog({
  inventoryId,
  existingIds,
  onClose,
  onDone,
}: {
  inventoryId: string;
  existingIds: ReadonlySet<string>;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const api = useApi();
  const sim = useSimulated();
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [failure, setFailure] = useState<{ title: string; detail?: string } | null>(null);
  const debounced = useDebouncedValue(query.trim(), 250);
  const list = useEquipments({ q: debounced || undefined, sortBy: "name", sortOrder: "asc", limit: PAGE });
  const items = list.data?.items ?? [];
  const total = list.data?.meta.total ?? 0;

  const add = useMutation(async (ids: string[]) => {
    if (!api) return;
    await api.post(`/inventories/${encodeURIComponent(inventoryId)}/items`, { equipmentIds: ids });
    invalidateResources("inventor");
  });

  const toggle = (id: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function submit() {
    setFailure(null);
    const ids = [...picked];
    const result = await add.run(ids);
    if (result.ok) {
      onDone(sim(`${pluralize(ids.length, "équipement")} ${ids.length > 1 ? "ajoutés" : "ajouté"} à la campagne`));
      return;
    }
    const cause = result.cause instanceof ApiError ? result.cause : null;
    if (cause?.code === "INVENTORY_ITEM_ALREADY_EXISTS") setFailure({ title: "Certains équipements sont déjà dans la campagne", detail: "Décochez-les ou relancez la recherche, puis réessayez." });
    else if (cause?.code === "INVENTORY_CLOSED") setFailure({ title: "La campagne est clôturée", detail: "On ne peut plus y ajouter d'équipement." });
    else if (cause?.status === 403) setFailure({ title: "Action non autorisée", detail: "Votre rôle ne permet pas cette opération." });
    else if (result.error.code === "NETWORK_ERROR") setFailure({ title: "Serveur injoignable", detail: "Vérifiez votre connexion puis réessayez. Votre sélection est conservée." });
    else setFailure({ title: "L'ajout n'a pas pu être effectué", detail: "Réessayez dans un instant." });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Ajouter des équipements"
      description="Cochez les équipements à contrôler dans cette campagne."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button loading={add.pending} disabled={picked.size === 0} onClick={() => void submit()}>
            {picked.size === 0 ? "Ajouter" : `Ajouter ${pluralize(picked.size, "équipement")}`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {failure && (
          <Alert tone="danger" title={failure.title}>
            {failure.detail}
          </Alert>
        )}
        <Input
          id={searchId}
          label="Rechercher"
          type="search"
          autoComplete="off"
          placeholder="Nom ou numéro de série"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          trailing={<Search className="mr-3 size-5 text-text-subtle" aria-hidden="true" />}
        />

        {list.status === "loading" && !list.data && (
          <LoadingRegion label="Chargement des équipements">
            <div className="space-y-3">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-5 w-3/5" />
            </div>
          </LoadingRegion>
        )}
        {list.status === "error" && (
          <Alert tone="danger" title="Les équipements n'ont pas pu être chargés">
            <Button variant="secondary" size="sm" onClick={list.reload}>
              Réessayer
            </Button>
          </Alert>
        )}
        {list.data && items.length === 0 && <p className="text-body text-text-muted">Aucun équipement ne correspond à cette recherche.</p>}
        {items.length > 0 && (
          <>
            <ul aria-label="Équipements disponibles pour la campagne" className={`max-h-72 divide-y divide-border overflow-y-auto rounded-md border border-border ${list.stale ? "opacity-60" : ""}`}>
              {items.map((e) => {
                const already = existingIds.has(e.id);
                return (
                  <li key={e.id} className="px-3">
                    <Checkbox
                      label={`${e.name} (${e.serialNumber})${already ? " — déjà dans la campagne" : ""}`}
                      checked={already || picked.has(e.id)}
                      disabled={already}
                      onChange={() => toggle(e.id)}
                      className="w-full"
                    />
                  </li>
                );
              })}
            </ul>
            {total > items.length && (
              <p className="text-caption text-text-muted">
                {items.length} premiers résultats sur {total} : affinez la recherche pour trouver les autres.
              </p>
            )}
          </>
        )}
        {picked.size > 0 && (
          <p role="status" className="text-caption tabular-nums text-text-muted">
            {pluralize(picked.size, "équipement")} {picked.size > 1 ? "sélectionnés" : "sélectionné"}
          </p>
        )}
      </div>
    </Modal>
  );
}
