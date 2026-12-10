/**
 * Levée pendant le rendu quand l'API répond 403 au chargement d'un écran : la page entière affiche alors « introuvable »
 * (même page qu'une adresse inconnue, pour ne pas révéler l'existence d'un écran réservé). Attrapée par `ScreenBoundary`.
 */
export class ScreenForbiddenError extends Error {
  constructor() {
    super("Écran interdit au rôle de l'utilisateur");
    this.name = "ScreenForbiddenError";
  }
}
