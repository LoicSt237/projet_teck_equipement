import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "../../components/ui/Toast";
import { useMockData } from "../../data/providers";
import type { Assignment, Equipment } from "../../data/types";
import { saveBlob } from "../../lib/download";
import { buildSheetsPdf, sheetFilename, type SheetData } from "../../lib/pdf/sheetPdf";
import { useApi, useOptionalSession } from "../../session/SessionProvider";

/** Au plus 100 fiches par fichier : au-delà, le calcul dure trop longtemps dans un navigateur. */
export const MAX_SHEETS = 100;

export interface SheetPdf {
  pending: boolean;
  progress: { done: number; total: number } | null;
  /** Produit et enregistre le PDF des équipements donnés (une fiche complète chacun). */
  run: (equipments: Equipment[]) => Promise<void>;
  cancel: () => void;
}

/**
 * Génération de PDF de fiches : lit l'historique de chaque équipement (API ou données fictives), compose le document dans le navigateur
 * et propose son enregistrement. Un seul travail à la fois ; annulable, sans fichier produit si on annule.
 */
export function useSheetPdf(): SheetPdf {
  const api = useApi();
  const { db } = useMockData();
  const session = useOptionalSession();
  const { notify } = useToast();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const controller = useRef<AbortController | null>(null);

  // Quitter l'écran en cours de génération l'interrompt.
  useEffect(() => () => controller.current?.abort(), []);

  const cancel = useCallback(() => controller.current?.abort(), []);

  const run = useCallback(
    async (equipments: Equipment[]) => {
      if (controller.current || equipments.length === 0) return;
      if (equipments.length > MAX_SHEETS) {
        notify({ tone: "danger", title: `Trop de fiches : ${MAX_SHEETS} au plus par fichier`, description: `${equipments.length} équipements sont sélectionnés. Réduisez la sélection.` });
        return;
      }
      const abort = new AbortController();
      controller.current = abort;
      setProgress({ done: 0, total: equipments.length });
      try {
        const items: SheetData[] = [];
        for (const equipment of equipments) {
          if (abort.signal.aborted) throw new DOMException("Génération annulée", "AbortError");
          const history: Assignment[] = api
            ? (await api.get<Assignment[]>("/assignments", { query: { equipmentId: equipment.id, sortBy: "assignedAt", sortOrder: "desc", limit: 100 }, signal: abort.signal })).data
            : db.assignments.filter((a) => a.equipmentId === equipment.id).sort((a, b) => Date.parse(b.assignedAt) - Date.parse(a.assignedAt));
          items.push({ equipment, history });
        }
        const now = new Date();
        const user = session?.user;
        const blob = await buildSheetsPdf(items, {
          origin: window.location.origin,
          author: user ? `${user.firstName} ${user.lastName}`.trim() : "Utilisateur",
          now,
          signal: abort.signal,
          onProgress: (done, total) => setProgress({ done, total }),
        });
        saveBlob(blob, sheetFilename(items, now));
        notify({ tone: "success", title: items.length === 1 ? "Fiche PDF enregistrée" : `${items.length} fiches enregistrées dans un seul PDF` });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          notify({ tone: "info", title: "Génération annulée", description: "Aucun fichier n'a été produit." });
        } else {
          notify({ tone: "danger", title: "Le PDF n'a pas pu être produit", description: "Réessayez dans un instant." });
        }
      } finally {
        controller.current = null;
        setProgress(null);
      }
    },
    [api, db, notify, session],
  );

  return { pending: progress !== null, progress, run, cancel };
}
