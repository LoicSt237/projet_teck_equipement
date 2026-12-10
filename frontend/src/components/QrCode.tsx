import { useEffect, useMemo, useState } from "react";

export interface QrMatrix {
  size: number;
  /** `true` pour un module sombre, ligne par ligne. */
  dark: boolean[];
}

/** Marge calme autour du code, en modules : en dessous, les lecteurs échouent (la norme en demande 4, 2 suffit à l'écran). */
const QUIET = 2;

/** Calcule la matrice d'un QR code (niveau de correction M). La bibliothèque est chargée à la demande, pas dans le bundle principal. */
export async function buildQrMatrix(text: string): Promise<QrMatrix> {
  const { create } = await import("qrcode");
  const qr = create(text, { errorCorrectionLevel: "M" });
  const size = qr.modules.size;
  return { size, dark: Array.from({ length: size * size }, (_, i) => qr.modules.data[i] === 1) };
}

/** Tracé SVG d'une matrice : un seul chemin, marge calme comprise. */
export function matrixPath(matrix: QrMatrix): { path: string; viewBox: number } {
  const viewBox = matrix.size + QUIET * 2;
  let path = "";
  for (let y = 0; y < matrix.size; y++) {
    let x = 0;
    while (x < matrix.size) {
      if (!matrix.dark[y * matrix.size + x]) {
        x++;
        continue;
      }
      let run = 1;
      while (x + run < matrix.size && matrix.dark[y * matrix.size + x + run]) run++;
      path += `M${x + QUIET} ${y + QUIET}h${run}v1h-${run}z`;
      x += run;
    }
  }
  return { path, viewBox };
}

/** Image PNG nette du QR (téléchargement) : modules entiers en pixels, sans lissage. */
export async function qrPngBlob(text: string, pixels = 600): Promise<Blob> {
  const matrix = await buildQrMatrix(text);
  const total = matrix.size + QUIET * 2;
  const scale = Math.max(1, Math.floor(pixels / total));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = total * scale;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas indisponible");
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "black";
  for (let y = 0; y < matrix.size; y++) {
    for (let x = 0; x < matrix.size; x++) {
      if (matrix.dark[y * matrix.size + x]) context.fillRect((x + QUIET) * scale, (y + QUIET) * scale, scale, scale);
    }
  }
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Image impossible"))), "image/png"));
}

export interface QrCodeProps {
  /** Texte encodé (l'adresse de la fiche : voir `equipmentQrUrl`). */
  value: string;
  /** Côté affiché, en pixels. */
  size?: number;
  /** Description lue par les lecteurs d'écran. */
  label: string;
  className?: string;
}

/**
 * QR code en SVG, généré dans le navigateur (aucune donnée envoyée à un tiers). Toujours noir sur blanc, quel que soit le thème :
 * un QR inversé n'est pas lu par tous les lecteurs.
 */
export function QrCode({ value, size = 160, label, className }: QrCodeProps) {
  const [matrix, setMatrix] = useState<QrMatrix | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    buildQrMatrix(value).then(
      (m) => active && (setMatrix(m), setFailed(false)),
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
  }, [value]);

  const drawn = useMemo(() => (matrix ? matrixPath(matrix) : null), [matrix]);

  if (failed) {
    return (
      <p role="alert" className="text-caption text-danger">
        Le QR code n'a pas pu être généré.
      </p>
    );
  }
  if (!drawn) return <div aria-hidden="true" className={className} style={{ width: size, height: size }} />;
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${drawn.viewBox} ${drawn.viewBox}`} width={size} height={size} shapeRendering="crispEdges" className={className}>
      <rect width={drawn.viewBox} height={drawn.viewBox} fill="white" />
      <path d={drawn.path} fill="black" />
    </svg>
  );
}
