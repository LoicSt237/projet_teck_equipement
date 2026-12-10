import { useState } from "react";
import { ApiError } from "../../api/http";
import { useMutation } from "../../api/useMutation";
import { useSimulated } from "../../api/useSimulated";
import { FileDropZone, ImportFailure } from "../../components/FileImportDialogParts";
import { Button } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Overlay";
import { useToast } from "../../components/ui/Toast";
import { invalidateResources } from "../../data/providers";
import { pluralize } from "../../lib/format";
import { parseImportErrors, type CategoryImportResult, type ImportRowError } from "../../lib/importMapping";
import { useApi } from "../../session/SessionProvider";

const MOCK_RESULT: CategoryImportResult = { created: 3, existing: 1, duplicatesInFile: 0, createdNames: ["Casques audio", "Imprimantes", "Vidéoprojecteurs"] };

/**
 * Import de catégories : fichier CSV/Excel de deux colonnes (nom, description). Une ligne invalide refuse l'import entier ;
 * les catégories déjà existantes sont laissées inchangées et comptées dans le rapport.
 */
export function ImportCategoriesDialog({ onClose }: { onClose: () => void }) {
  const api = useApi();
  const sim = useSimulated();
  const { notify } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<CategoryImportResult | null>(null);
  const [failure, setFailure] = useState<{ title: string; message?: string; errors: ImportRowError[] } | null>(null);

  const run = useMutation(async (input: File) => {
    if (!api) return MOCK_RESULT;
    const form = new FormData();
    form.append("file", input);
    const { data } = await api.post<CategoryImportResult>("/categories/import", form);
    invalidateResources("categories");
    return data;
  });

  async function submit() {
    if (!file) return;
    setFailure(null);
    const outcome = await run.run(file);
    if (outcome.ok) {
      setResult(outcome.data);
      notify({ tone: "success", title: sim(`${pluralize(outcome.data.created, "catégorie")} ${outcome.data.created > 1 ? "créées" : "créée"}`) });
      return;
    }
    const cause = outcome.cause;
    if (cause instanceof ApiError) {
      const errors = parseImportErrors(cause.details);
      if (cause.status === 403) setFailure({ title: "Action non autorisée", message: "Seul un administrateur peut importer des catégories.", errors: [] });
      else setFailure({ title: errors.length > 0 ? "Import refusé : rien n'a été enregistré" : "Import impossible", message: cause.message, errors });
    } else {
      setFailure({ title: "Serveur injoignable", message: "Vérifiez votre connexion puis réessayez. Votre fichier est conservé.", errors: [] });
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Importer des catégories"
      description="Fichier CSV ou Excel avec une colonne « Nom » et, si vous voulez, une colonne « Description ». Les catégories qui existent déjà ne sont pas modifiées."
      footer={
        result ? (
          <Button data-autofocus onClick={onClose}>
            Fermer
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Annuler
            </Button>
            <Button disabled={!file} loading={run.pending} onClick={() => void submit()}>
              Importer
            </Button>
          </>
        )
      }
    >
      {failure && (
        <div className="mb-4">
          <ImportFailure {...failure} />
        </div>
      )}
      {result ? (
        <div className="flex flex-col gap-3" role="status">
          <p className="text-body text-text">
            <strong className="tabular-nums">{pluralize(result.created, "catégorie")}</strong> {result.created > 1 ? "ont été créées" : "a été créée"}
            {!api && " (simulation)"}.
          </p>
          <p className="text-body text-text-muted">
            {pluralize(result.existing, "catégorie")} existai{result.existing > 1 ? "ent" : "t"} déjà (laissée{result.existing > 1 ? "s" : ""} inchangée{result.existing > 1 ? "s" : ""})
            {result.duplicatesInFile > 0 && <>, {pluralize(result.duplicatesInFile, "doublon")} dans le fichier ignoré{result.duplicatesInFile > 1 ? "s" : ""}</>}.
          </p>
          {result.createdNames.length > 0 && (
            <ul className="max-h-40 list-disc space-y-1 overflow-y-auto pl-5 text-body text-text [overflow-wrap:anywhere]" aria-label="Catégories créées">
              {result.createdNames.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <FileDropZone file={file} onFile={(f) => { setFile(f); setFailure(null); }} disabled={run.pending} />
      )}
    </Modal>
  );
}
