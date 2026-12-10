import jsQR from "jsqr";

/** Lit un QR code dans l'image courante d'une vidéo. Renvoie le texte, ou null s'il n'y en a pas. */
export type FrameDecoder = (video: HTMLVideoElement) => Promise<string | null>;

interface DetectorLike {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue: string }>>;
}
type DetectorCtor = new (options: { formats: string[] }) => DetectorLike;

/** Largeur maximale analysée : au-delà, la précision gagnée ne vaut pas le temps de calcul sur un téléphone. */
const MAX_WIDTH = 720;

/**
 * Décodeur par défaut. `BarcodeDetector` (natif, rapide) est utilisé quand le navigateur l'offre ; sinon jsQR, qui marche partout
 * (Firefox, Safari, iPhone). Le natif n'est qu'un accélérateur : un échec retombe sur jsQR.
 */
export function createFrameDecoder(): FrameDecoder {
  const Native = (globalThis as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  const native = Native ? new Native({ formats: ["qr_code"] }) : null;
  const canvas = document.createElement("canvas");

  return async (video) => {
    if (video.videoWidth === 0 || video.videoHeight === 0) return null;
    if (native) {
      try {
        const [found] = await native.detect(video);
        if (found?.rawValue) return found.rawValue;
      } catch {
        // Détecteur natif en échec : on essaie jsQR.
      }
    }
    const scale = Math.min(1, MAX_WIDTH / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" })?.data ?? null;
  };
}
