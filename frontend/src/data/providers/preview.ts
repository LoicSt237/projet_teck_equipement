import { useSearchParams } from "react-router-dom";

/** États d'écran forçables par l'adresse : `?etat=vide`, `?etat=chargement`, `?etat=erreur`. */
export type PreviewState = "vide" | "chargement" | "erreur";

export const PREVIEW_PARAM = "etat";
export const PREVIEW_STATES: readonly PreviewState[] = ["vide", "chargement", "erreur"];

/** Valeur inconnue ou absente : aucun aperçu forcé (affichage nominal). */
export function parsePreviewState(value: string | null | undefined): PreviewState | null {
  return PREVIEW_STATES.includes(value as PreviewState) ? (value as PreviewState) : null;
}

export function usePreviewState(): PreviewState | null {
  const [params] = useSearchParams();
  return parsePreviewState(params.get(PREVIEW_PARAM));
}
