import { Eye } from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { PREVIEW_PARAM, usePreviewState } from "../../data/providers";

const LABELS = { vide: "vide", chargement: "de chargement", erreur: "d'erreur" } as const;

/** Bandeau visible uniquement quand un état d'écran est forcé par l'adresse (?etat=…) : on sait que ce n'est pas réel. */
export function PreviewBanner() {
  const preview = usePreviewState();
  const location = useLocation();
  const [params] = useSearchParams();
  if (!preview) return null;

  const rest = new URLSearchParams(params);
  rest.delete(PREVIEW_PARAM);
  const query = rest.toString();

  return (
    <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface-sunken px-4 py-3">
      <p className="flex items-center gap-2 text-body text-text">
        <Eye className="size-4 shrink-0 text-info" aria-hidden="true" />
        Aperçu : état {LABELS[preview]} simulé.
      </p>
      <Link
        to={{ pathname: location.pathname, search: query ? `?${query}` : "" }}
        className="inline-flex items-center text-body font-medium text-primary-text underline-offset-4 hover:underline coarse:min-h-touch"
      >
        Quitter l'aperçu
      </Link>
    </div>
  );
}
