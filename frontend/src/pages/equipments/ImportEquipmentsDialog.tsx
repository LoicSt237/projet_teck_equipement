import { useMemo, useState } from "react";
import { ApiError } from "../../api/http";
import { useMutation } from "../../api/useMutation";
import { useSimulated } from "../../api/useSimulated";
import { FileDropZone, ImportFailure } from "../../components/FileImportDialogParts";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Overlay";
import { Select } from "../../components/ui/Select";
import { useToast } from "../../components/ui/Toast";
import { invalidateResources } from "../../data/providers";
import {
  IMPORT_FIELD_LABELS,
  findDuplicateFields,
  hasNameSource,
  initialMapping,
  parseImportErrors,
  readingNotes,
  toMappingPayload,
  type ColumnMapping,
  type ImportPreview,
  type ImportResult,
  type ImportRowError,
} from "../../lib/importMapping";
import { pluralize } from "../../lib/format";
import { useApi } from "../../session/SessionProvider";

type Step = "file" | "mapping" | "result";
const STEPS: Array<{ id: Step; label: string }> = [
  { id: "file", label: "Fichier" },
  { id: "mapping", label: "Colonnes" },
  { id: "result", label: "Résultat" },
];

const FIELD_OPTIONS = [{ value: "", label: "— Ne pas importer —" }, ...Object.entries(IMPORT_FIELD_LABELS).map(([value, label]) => ({ value, label }))];

/** Aperçu et résultat du mode `mock` : le fichier n'est lu par aucun serveur, on montre un exemple plausible. */
const MOCK_PREVIEW: ImportPreview = {
  headerRow: 1,
  headers: ["Désignation", "N° de série", "Catégorie", "Marque"],
  mapping: { name: "Désignation", serialNumber: "N° de série", category: "Catégorie", brand: "Marque" },
  unmappedHeaders: [],
  ignoredRowCount: 0,
  rowCount: 12,
  errors: [],
  willCreate: 12,
  willBeIncomplete: 1,
  sample: [
    { row: 2, name: "Portable Dell Latitude", serialNumber: "SN-DEMO-001", status: "AVAILABLE", category: "Ordinateurs portables", supplier: null, brand: "Dell", model: null, location: null },
    { row: 3, name: "Écran HP 24 pouces", serialNumber: "SN-DEMO-002", status: "AVAILABLE", category: "Écrans", supplier: null, brand: "HP", model: null, location: null },
  ],
};
const MOCK_RESULT: ImportResult = { created: 12, ignoredRows: 0, headerRow: 1, assigned: 0, unassigned: [] };

const buildForm = (file: File, mapping?: ColumnMapping) => {
  const form = new FormData();
  form.append("file", file);
  if (mapping) form.append("mapping", JSON.stringify(toMappingPayload(mapping)));
  return form;
};

function Steps({ step }: { step: Step }) {
  const index = STEPS.findIndex((s) => s.id === step);
  return (
    <ol className="mb-4 flex items-center gap-2 text-caption" aria-label="Étapes de l'import">
      {STEPS.map((s, i) => (
        <li key={s.id} aria-current={s.id === step ? "step" : undefined} className={s.id === step ? "font-semibold text-text" : i < index ? "text-text" : "text-text-muted"}>
          {i + 1}. {s.label}
          {i < STEPS.length - 1 && <span aria-hidden="true"> ›</span>}
        </li>
      ))}
    </ol>
  );
}

/** Import d'équipements en trois étapes : fichier, correspondance des colonnes (avec aperçu de l'API), résultat. Tout ou rien côté API. */
export function ImportEquipmentsDialog({ onClose }: { onClose: () => void }) {
  const api = useApi();
  const sim = useSimulated();
  const { notify } = useToast();
  const [step, setStep] = useState<Step>("file");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [result, setResult] = useState<ImportResult | null>(null);
  const [failure, setFailure] = useState<{ title: string; message?: string; errors: ImportRowError[] } | null>(null);

  const analyse = useMutation(async (input: { file: File; mapping?: ColumnMapping }) => {
    if (!api) return MOCK_PREVIEW;
    const { data } = await api.post<ImportPreview>("/equipments/import/preview", buildForm(input.file, input.mapping));
    return data;
  });
  const run = useMutation(async (input: { file: File; mapping: ColumnMapping }) => {
    if (!api) return MOCK_RESULT;
    const { data } = await api.post<ImportResult>("/equipments/import", buildForm(input.file, input.mapping));
    for (const prefix of ["equipments", "equipment", "assignments", "inventories"]) invalidateResources(prefix);
    return data;
  });

  const describe = (cause: unknown): { title: string; message?: string; errors: ImportRowError[] } => {
    if (cause instanceof ApiError) {
      const errors = parseImportErrors(cause.details);
      if (cause.code === "IMPORT_REJECTED") return { title: "Import refusé : rien n'a été enregistré", message: "Corrigez les lignes ci-dessous dans votre fichier, puis recommencez.", errors };
      if (cause.status === 403) return { title: "Action non autorisée", message: "Votre rôle ne permet pas d'importer des équipements.", errors: [] };
      if (cause.status === 429) return { title: "Trop de tentatives", message: "Patientez un instant avant de réessayer.", errors: [] };
      return { title: "Import impossible", message: cause.message, errors };
    }
    return { title: "Serveur injoignable", message: "Vérifiez votre connexion puis réessayez. Votre fichier est conservé.", errors: [] };
  };

  async function analyseFile() {
    if (!file) return;
    setFailure(null);
    const outcome = await analyse.run({ file, mapping: preview ? mapping : undefined });
    if (!outcome.ok) return setFailure(describe(outcome.cause));
    setPreview(outcome.data);
    // Première analyse : les colonnes reconnues par l'API ; à la réanalyse, le choix de l'utilisateur est conservé.
    if (!preview) setMapping(initialMapping(outcome.data.headers, outcome.data.mapping));
    setStep("mapping");
  }

  async function runImport() {
    if (!file) return;
    setFailure(null);
    const outcome = await run.run({ file, mapping });
    if (!outcome.ok) return setFailure(describe(outcome.cause));
    setResult(outcome.data);
    setStep("result");
    notify({ tone: "success", title: sim(`${pluralize(outcome.data.created, "équipement")} ${outcome.data.created > 1 ? "importés" : "importé"}`) });
  }

  const duplicates = useMemo(() => findDuplicateFields(mapping), [mapping]);
  const duplicateCount = Object.keys(duplicates).length;
  const nameSource = hasNameSource(mapping);
  const previewErrors = preview?.errors ?? [];
  const blocking = duplicateCount > 0 || !nameSource || previewErrors.length > 0;
  const notes = preview ? readingNotes(preview) : [];

  const footer =
    step === "file" ? (
      <>
        <Button variant="secondary" onClick={onClose}>
          Annuler
        </Button>
        <Button disabled={!file} loading={analyse.pending} onClick={() => void analyseFile()}>
          Analyser le fichier
        </Button>
      </>
    ) : step === "mapping" ? (
      <>
        <Button variant="secondary" onClick={() => setStep("file")}>
          Changer de fichier
        </Button>
        <Button variant="secondary" loading={analyse.pending} onClick={() => void analyseFile()}>
          Actualiser l'aperçu
        </Button>
        <Button disabled={blocking} loading={run.pending} onClick={() => void runImport()}>
          {preview ? `Importer ${pluralize(preview.willCreate, "équipement")}` : "Importer"}
        </Button>
      </>
    ) : (
      <Button data-autofocus onClick={onClose}>
        Fermer
      </Button>
    );

  return (
    <Modal open onClose={onClose} title="Importer des équipements" description="Fichier CSV ou Excel : rien n'est enregistré tant que vous n'avez pas confirmé." footer={footer}>
      <Steps step={step} />
      {failure && (
        <div className="mb-4">
          <ImportFailure {...failure} />
        </div>
      )}

      {step === "file" && <FileDropZone file={file} onFile={(f) => { setFile(f); setPreview(null); setMapping({}); setFailure(null); }} disabled={analyse.pending} />}

      {step === "mapping" && preview && (
        <div className="flex flex-col gap-4">
          <p className="text-body text-text" role="status">
            <strong className="tabular-nums">{pluralize(preview.willCreate, "équipement")}</strong> à créer sur {pluralize(preview.rowCount, "ligne")}
            {preview.willBeIncomplete > 0 && <>, dont <span className="tabular-nums">{preview.willBeIncomplete}</span> à compléter (numéro de série manquant)</>}.
          </p>
          {notes.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-caption text-text-muted">
              {notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          {previewErrors.length > 0 && <ImportFailure title={`${pluralize(previewErrors.length, "ligne")} en erreur`} message="L'import sera refusé tant que ces lignes ne sont pas corrigées dans le fichier (ou la correspondance des colonnes)." errors={previewErrors} />}
          {!nameSource && (
            <Alert tone="warning" title="Aucune colonne ne permet de nommer les équipements">
              Associez une colonne à « Nom », « Marque », « Modèle » ou « Catégorie ».
            </Alert>
          )}

          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-label text-text">Correspondance des colonnes</legend>
            {preview.headers.map((header) => (
              <Select
                key={header}
                label={`Colonne « ${header} »`}
                value={mapping[header] ?? ""}
                onChange={(e) => setMapping((m) => ({ ...m, [header]: e.target.value }))}
                options={FIELD_OPTIONS}
                error={duplicates[header] ? `Déjà associé à la colonne « ${duplicates[header]} ».` : undefined}
              />
            ))}
          </fieldset>
          <p className="text-caption text-text-muted">Après avoir modifié une association, utilisez « Actualiser l'aperçu » pour revérifier le fichier.</p>

          {preview.sample.length > 0 && (
            <div>
              <h3 className="mb-2 text-label text-text">Aperçu des premières lignes</h3>
              <ul className="divide-y divide-border rounded-md border border-border text-body">
                {preview.sample.slice(0, 5).map((row) => (
                  <li key={row.row} className="flex flex-wrap gap-x-3 px-3 py-2">
                    <span className="text-text-muted tabular-nums">Ligne {row.row}</span>
                    <span className="min-w-0 font-medium text-text [overflow-wrap:anywhere]">{row.name}</span>
                    <span className="text-text-muted [overflow-wrap:anywhere]">{[row.serialNumber ?? "série à compléter", row.category].join(" · ")}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {step === "result" && result && (
        <div className="flex flex-col gap-4" role="status">
          <p className="text-body text-text">
            <strong className="tabular-nums">{pluralize(result.created, "équipement")}</strong> {result.created > 1 ? "ont été importés" : "a été importé"}
            {result.assigned > 0 && <>, dont <span className="tabular-nums">{result.assigned}</span> affecté{result.assigned > 1 ? "s" : ""} automatiquement</>}.
            {!api && " (simulation)"}
          </p>
          {result.unassigned.length > 0 && (
            <Alert tone="warning" title="Bénéficiaires non affectés">
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {result.unassigned.map((u) => (
                  <li key={`${u.row}-${u.assigneeName}`}>
                    Ligne {u.row} · {u.assigneeName} : {u.reason} ({pluralize(u.equipmentCount, "équipement")} non affecté{u.equipmentCount > 1 ? "s" : ""})
                  </li>
                ))}
              </ul>
            </Alert>
          )}
        </div>
      )}
    </Modal>
  );
}
