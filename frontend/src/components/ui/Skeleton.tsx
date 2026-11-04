import type { ReactNode } from "react";
import { cn } from "./cn";

/** Zone de chargement : forme grise qui pulse doucement (désactivée si l'utilisateur réduit les animations). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-shimmer rounded-md bg-border", className)} />;
}

/** Bloc de chargement annoncé une seule fois aux lecteurs d'écran. */
export function LoadingRegion({ label = "Chargement en cours", children }: { label?: string; children: ReactNode }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
