/** Propose l'enregistrement d'un fichier reçu de l'API : lien temporaire cliqué par le code, puis libéré. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Libérer tout de suite pourrait interrompre le téléchargement dans certains navigateurs.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
