/** Raisons pour lesquelles la caméra est inutilisable, chacune avec le message à montrer et la marche à suivre. */
export type CameraProblem = "insecure" | "unsupported" | "denied" | "missing" | "busy" | "unknown";

export const CAMERA_MESSAGES: Record<CameraProblem, { title: string; detail: string }> = {
  insecure: {
    title: "La caméra exige une connexion sécurisée (HTTPS)",
    detail: "Ouvrez l'application en HTTPS (ou sur localhost), ou saisissez le numéro d'inventaire ci-dessous.",
  },
  unsupported: {
    title: "Ce navigateur ne permet pas d'utiliser la caméra",
    detail: "Essayez un navigateur récent (Chrome, Edge, Firefox, Safari), ou saisissez le numéro d'inventaire ci-dessous.",
  },
  denied: {
    title: "L'accès à la caméra est refusé",
    detail: "Autorisez la caméra pour ce site dans les réglages du navigateur (icône à gauche de l'adresse), puis rechargez la page. Vous pouvez aussi saisir le numéro ci-dessous.",
  },
  missing: {
    title: "Aucune caméra n'a été trouvée",
    detail: "Branchez une caméra, ou saisissez le numéro d'inventaire ci-dessous.",
  },
  busy: {
    title: "La caméra est déjà utilisée",
    detail: "Fermez l'autre application ou l'autre onglet qui l'utilise, puis réessayez.",
  },
  unknown: {
    title: "La caméra n'a pas pu démarrer",
    detail: "Réessayez, ou saisissez le numéro d'inventaire ci-dessous.",
  },
};

/** Problème décelable AVANT de demander la caméra : page non sécurisée ou API absente. */
export function cameraAvailability(env: { isSecureContext: boolean; hasMediaDevices: boolean }): CameraProblem | null {
  if (!env.isSecureContext) return "insecure";
  if (!env.hasMediaDevices) return "unsupported";
  return null;
}

/** Traduit l'erreur de `getUserMedia` (noms normalisés par la spécification) en problème compréhensible. */
export function classifyCameraError(error: unknown): CameraProblem {
  const name = typeof error === "object" && error !== null && "name" in error ? String((error as { name: unknown }).name) : "";
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return "denied";
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return "missing";
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return "busy";
    default:
      return "unknown";
  }
}

/** Marche à suivre par problème. Dans l'application installée, la permission se règle dans les réglages du téléphone, pas dans le navigateur. */
export function cameraSteps(problem: CameraProblem, installed: boolean): string[] {
  switch (problem) {
    case "denied":
      return installed
        ? ["Ouvrez les réglages du téléphone, rubrique Applications.", "Choisissez EquipCore, puis Autorisations.", "Autorisez la caméra, puis revenez ici et touchez « Réessayer »."]
        : ["Touchez l'icône à gauche de l'adresse du site.", "Autorisez la caméra pour ce site.", "Touchez « Réessayer »."];
    case "busy":
      return ["Fermez l'autre application ou l'autre onglet qui utilise la caméra.", "Revenez ici et touchez « Réessayer »."];
    case "missing":
      return ["Vérifiez qu'une caméra est branchée et activée.", "Sinon, saisissez le numéro d'inventaire ci-dessous."];
    case "insecure":
      return ["Ouvrez l'application par son adresse sécurisée (https://).", "Sinon, saisissez le numéro d'inventaire ci-dessous."];
    case "unsupported":
      return ["Utilisez un navigateur récent (Chrome, Edge, Firefox ou Safari).", "Sinon, saisissez le numéro d'inventaire ci-dessous."];
    default:
      return ["Touchez « Réessayer ».", "Sinon, saisissez le numéro d'inventaire ci-dessous."];
  }
}
