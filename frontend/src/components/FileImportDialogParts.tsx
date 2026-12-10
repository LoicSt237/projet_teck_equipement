import { useRef, useState, type DragEvent } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { Alert } from "./ui/Alert";
import { cn } from "./ui/cn";
import { IMPORT_EXTENSIONS, MAX_IMPORT_FILE_BYTES, validateImportFile, type ImportRowError } from "../lib/importMapping";

/**
 * Zone de choix du fichier : bouton accessible au clavier ET glisser-déposer. Le fichier est contrôlé (format, taille) avant
 * tout envoi ; un refus s'affiche sous la zone et le fichier précédent est conservé.
 */
export function FileDropZone({ file, onFile, disabled }: { file: File | null; onFile: (file: File | null) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function accept(candidate: File | undefined) {
    if (!candidate) return;
    const problem = validateImportFile(candidate);
    setError(problem);
    if (!problem) onFile(candidate);
  }
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    if (!disabled) accept(event.dataTransfer.files[0]);
  };

  return (
    <div className="flex flex-col gap-2">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          "flex flex-col items-center gap-3 rounded-lg border-2 border-dashed p-6 text-center transition-colors duration-fast",
          dragging ? "border-focus-ring bg-surface-sunken" : "border-border-strong",
        )}
      >
        {file ? <FileSpreadsheet className="size-8 text-text-muted" aria-hidden="true" /> : <Upload className="size-8 text-text-muted" aria-hidden="true" />}
        <p className="text-body text-text [overflow-wrap:anywhere]">{file ? file.name : "Glissez votre fichier ici ou choisissez-le"}</p>
        <p className="text-caption text-text-muted">
          Formats {IMPORT_EXTENSIONS.join(" ou ")}, {MAX_IMPORT_FILE_BYTES / (1024 * 1024)} Mo au plus.
        </p>
        <input
          ref={input}
          type="file"
          accept={IMPORT_EXTENSIONS.join(",")}
          aria-label="Fichier à importer"
          className="sr-only"
          tabIndex={-1}
          disabled={disabled}
          onChange={(e) => {
            accept(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => input.current?.click()}
          className="min-h-touch rounded-md border border-border-strong px-4 text-body font-medium text-text hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring disabled:cursor-not-allowed disabled:opacity-50 sm:fine:min-h-10"
        >
          {file ? "Choisir un autre fichier" : "Choisir un fichier"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Erreurs par ligne d'un fichier refusé : numéro de ligne et motif, sans jargon. */
export function RowErrorList({ errors, limit = 50 }: { errors: ImportRowError[]; limit?: number }) {
  const shown = errors.slice(0, limit);
  return (
    <div className="flex flex-col gap-2">
      <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-md border border-border text-body" aria-label="Lignes en erreur">
        {shown.map((e, i) => (
          <li key={`${e.row}-${i}`} className="flex gap-3 px-3 py-2">
            <span className="w-20 shrink-0 tabular-nums text-text-muted">{e.row > 0 ? `Ligne ${e.row}` : "Fichier"}</span>
            <span className="min-w-0 text-text [overflow-wrap:anywhere]">{e.message}</span>
          </li>
        ))}
      </ul>
      {errors.length > limit && <p className="text-caption text-text-muted">… et {errors.length - limit} autres lignes en erreur.</p>}
    </div>
  );
}

/** Bandeau de refus de l'import : message général, puis lignes fautives. */
export function ImportFailure({ title, message, errors }: { title: string; message?: string; errors: ImportRowError[] }) {
  return (
    <Alert tone="danger" title={title}>
      {message}
      {errors.length > 0 && (
        <div className="mt-2">
          <RowErrorList errors={errors} />
        </div>
      )}
    </Alert>
  );
}
