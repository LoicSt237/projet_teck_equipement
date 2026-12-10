import { Download, RefreshCw, Share, SquarePlus, WifiOff, X } from "lucide-react";
import { Button } from "../ui/Button";

const closeButton =
  "-m-1 flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-surface-sunken hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring";

/** Invitation à installer sur Chrome, Edge et Android : un bouton qui déclenche l'invite native du navigateur. */
export function InstallBanner({ onInstall, onDismiss }: { onInstall: () => void; onDismiss: () => void }) {
  return (
    <section aria-label="Installer l'application" className="flex items-start gap-3 rounded-lg border border-border bg-surface p-4 shadow-md">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-primary-subtle text-primary-text" aria-hidden="true">
        <Download className="size-6" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-body-lg font-semibold text-text">Installer EquipCore</h2>
        <p className="mt-0.5 text-body text-text-muted">Ouvrez le scanner d'un geste depuis l'écran d'accueil, en plein écran.</p>
        <Button className="mt-3" leadingIcon={<Download className="size-4" aria-hidden="true" />} onClick={onInstall}>
          Installer l'application
        </Button>
      </div>
      <button type="button" onClick={onDismiss} aria-label="Plus tard" className={closeButton}>
        <X className="size-5" aria-hidden="true" />
      </button>
    </section>
  );
}

/** Safari (iPhone, iPad) n'a pas d'invite native : on explique les deux gestes. */
export function IosInstallSteps({ onDismiss }: { onDismiss: () => void }) {
  return (
    <section aria-label="Installer l'application" className="rounded-lg border border-border bg-surface p-4 shadow-md">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-body-lg font-semibold text-text">Installer EquipCore sur l'iPhone</h2>
        <button type="button" onClick={onDismiss} aria-label="Plus tard" className={closeButton}>
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <ol className="mt-3 flex flex-col gap-3 text-body text-text">
        <li className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-surface-sunken text-primary-text" aria-hidden="true">
            <Share className="size-5" />
          </span>
          <span>
            1. Touchez <strong>Partager</strong> dans la barre de Safari.
          </span>
        </li>
        <li className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-surface-sunken text-primary-text" aria-hidden="true">
            <SquarePlus className="size-5" />
          </span>
          <span>
            2. Choisissez <strong>Sur l'écran d'accueil</strong>, puis <strong>Ajouter</strong>.
          </span>
        </li>
      </ol>
    </section>
  );
}

/** Écran affiché quand l'application est ouverte sans réseau : aucune donnée n'est servie depuis un cache. */
export function OfflineScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-surface-sunken text-text-muted" aria-hidden="true">
        <WifiOff className="size-8" />
      </span>
      <h1 className="text-h2 text-text">Connexion requise</h1>
      <p className="max-w-xs text-body text-text-muted">EquipCore a besoin du réseau pour afficher vos équipements à jour. Vérifiez votre connexion puis réessayez.</p>
      <Button size="lg" leadingIcon={<RefreshCw className="size-4" aria-hidden="true" />} onClick={onRetry}>
        Réessayer
      </Button>
    </main>
  );
}

/** Bandeau de mise à jour : propose le rechargement sans jamais l'imposer. */
export function UpdateBanner({ onReload, onDismiss }: { onReload: () => void; onDismiss: () => void }) {
  return (
    <div role="status" className="flex items-center gap-3 rounded-lg border border-info/40 bg-surface px-4 py-3 shadow-md">
      <RefreshCw className="size-5 shrink-0 text-info" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-body text-text">Nouvelle version disponible.</p>
      <Button size="sm" onClick={onReload}>
        Recharger
      </Button>
      <button type="button" onClick={onDismiss} aria-label="Plus tard" className={closeButton}>
        <X className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}
