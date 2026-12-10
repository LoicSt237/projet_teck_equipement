import { Component, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import NotFoundPage from "../pages/NotFoundPage";
import { Spinner } from "../components/ui/Spinner";
import { accessFor, isScreenAvailable, loginPathFor } from "./access";
import { ScreenForbiddenError } from "./errors";
import { useApi, useOptionalSession } from "./SessionProvider";

/** Mode de données courant : `api` dès qu'un client existe (sinon `mock`, y compris sans fournisseur de session). */
export function useDataMode(): "mock" | "api" {
  return useApi() === null ? "mock" : "api";
}

/** Écran d'attente pendant la restauration de la session (rechargement de page avec un jeton mémorisé). */
function SessionLoading() {
  return (
    <div role="status" className="flex min-h-screen items-center justify-center gap-3 bg-background text-text-muted">
      <Spinner className="size-5" />
      <span>Chargement de votre session…</span>
    </div>
  );
}

/**
 * Exige une session en mode `api` : visiteur anonyme → connexion (adresse demandée mémorisée), restauration en cours →
 * attente. En mode `mock`, ou sans fournisseur de session, laisse passer.
 */
export function RequireSession({ children }: { children: ReactNode }) {
  const mode = useDataMode();
  const session = useOptionalSession();
  const location = useLocation();
  if (mode === "mock" || !session) return <>{children}</>;
  if (session.status === "loading") return <SessionLoading />;
  if (session.status === "anonymous") return <Navigate to={loginPathFor(location)} replace />;
  return <>{children}</>;
}

/**
 * Garde d'un écran : en mode `api`, un écran sans équivalent backend ou interdit au rôle affiche la page « introuvable »,
 * la même que pour une adresse inconnue (aucun indice sur l'existence de l'écran).
 */
export function RequireAccess({ path, children }: { path: string; children: ReactNode }) {
  const mode = useDataMode();
  const session = useOptionalSession();
  if (mode === "mock") return <>{children}</>;
  return isScreenAvailable(accessFor(path), mode, session?.role ?? null) ? <>{children}</> : <NotFoundPage />;
}

interface BoundaryState {
  error: unknown;
}

/**
 * Attrape l'interdiction levée au chargement d'un écran (403 de l'API) et affiche « introuvable ». Toute autre erreur
 * remonte au niveau supérieur. Réinitialisée à chaque changement de page par la `key` que lui passe son parent.
 */
export class ScreenBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { error: null };
  static getDerivedStateFromError(error: unknown): BoundaryState {
    return { error };
  }
  render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    if (error instanceof ScreenForbiddenError) return <NotFoundPage />;
    throw error;
  }
}
