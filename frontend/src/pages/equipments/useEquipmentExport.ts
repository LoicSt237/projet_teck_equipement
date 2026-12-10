import { useMutation } from "../../api/useMutation";
import { useToast } from "../../components/ui/Toast";
import { pluralize } from "../../lib/format";
import { saveBlob } from "../../lib/download";
import { useApi } from "../../session/SessionProvider";

export interface ExportFilters {
  search?: string;
  status?: string;
  categoryId?: string;
  createdFrom?: string;
  createdTo?: string;
}

/**
 * Export CSV du parc, partagé par la liste et le tableau de bord. Mode `api` : le fichier est celui du serveur, avec les filtres
 * donnés (comme à l'écran) ; mode `mock` : simulation, rien n'est téléchargé.
 */
export function useEquipmentExport() {
  const api = useApi();
  const { notify } = useToast();
  const exporter = useMutation(async (filters: ExportFilters) => {
    if (!api) return null;
    const file = await api.download("/equipments/export", { query: { format: "csv", ...filters } });
    saveBlob(file.blob, file.filename ?? "equipements.csv");
    return file;
  });

  /**
   * @param options.count nombre d'équipements affichés, utilisé si le serveur n'indique pas le total.
   * @param options.filtered des filtres sont appliqués (mentionné dans le message).
   * @param options.mockTitle message de la simulation (mode `mock`).
   */
  async function exportEquipments(filters: ExportFilters, options: { count: number; filtered: boolean; mockTitle: string }) {
    if (!api) {
      notify({ title: options.mockTitle, tone: "info" });
      return;
    }
    const result = await exporter.run(filters);
    if (result.ok) {
      notify({ title: `Export téléchargé : ${pluralize(result.data?.count ?? options.count, "équipement")}${options.filtered ? " (filtres appliqués)" : ""}`, tone: "success" });
    } else {
      notify({
        title: "L'export n'a pas pu être téléchargé",
        description: result.error.status === 403 ? "Votre rôle ne permet pas l'export." : "Réessayez dans un instant.",
        tone: "danger",
      });
    }
  }

  return { exportEquipments, pending: exporter.pending };
}
