import type { LucideIcon } from "lucide-react";
import { Inbox, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./Button";

interface StateProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  action?: ReactNode;
}

function StateShell({ title, description, icon: Icon, action, tone }: StateProps & { tone: "muted" | "danger" }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center animate-fade-in">
      {Icon && (
        <span
          className={
            tone === "danger"
              ? "flex size-12 items-center justify-center rounded-full bg-danger/12 text-danger"
              : "flex size-12 items-center justify-center rounded-full bg-text-muted/12 text-text-muted"
          }
        >
          <Icon className="size-6" aria-hidden="true" />
        </span>
      )}
      <h3 className="text-h3 text-text">{title}</h3>
      {description && <p className="max-w-md text-body text-text-muted">{description}</p>}
      {action}
    </div>
  );
}

/** Aucune donnée : explique pourquoi et propose l'action suivante. */
export function EmptyState({ title, description, icon = Inbox, action }: StateProps) {
  return <StateShell title={title} description={description} icon={icon} action={action} tone="muted" />;
}

/** Échec de chargement : message clair et bouton « Réessayer ». */
export function ErrorState({
  title = "Chargement impossible",
  description = "Les données n'ont pas été récupérées. Réessayez ; si l'erreur persiste, prévenez un administrateur.",
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div role="alert">
      <StateShell
        title={title}
        description={description}
        icon={TriangleAlert}
        tone="danger"
        action={onRetry && <Button variant="secondary" onClick={onRetry}>Réessayer</Button>}
      />
    </div>
  );
}
