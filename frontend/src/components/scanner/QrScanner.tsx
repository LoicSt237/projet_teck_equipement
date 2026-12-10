import { useCallback, useEffect, useRef, useState } from "react";
import { useBusy } from "../../pwa/busy";
import { Flashlight, FlashlightOff } from "lucide-react";
import { isStandalone } from "../../pwa/useInstallPrompt";
import { CameraProblemPanel } from "../mobile/CameraProblemPanel";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { cameraAvailability, classifyCameraError, type CameraProblem } from "./cameraErrors";
import { createFrameDecoder, type FrameDecoder } from "./decodeFrame";
import { createScanGate } from "./scanGate";

export interface QrScannerProps {
  /** Appelée une seule fois par code présenté (voir `createScanGate`). */
  onScan: (text: string) => void;
  /** Suspend la lecture (la caméra reste allumée) : traitement d'un scan en cours, boîte de dialogue ouverte. */
  paused?: boolean;
  /** Prévient l'écran que la caméra est inutilisable, pour qu'il mette la saisie manuelle en avant. */
  onUnavailable?: (problem: CameraProblem) => void;
  /** Décodeur de remplacement (tests). Par défaut : `BarcodeDetector` si disponible, sinon jsQR. */
  decoder?: FrameDecoder;
  /** Cadence d'analyse en millisecondes. */
  intervalMs?: number;
}


/** Délai sans aucune lecture au bout duquel on donne un conseil (reflets, distance). */
const HINT_AFTER_MS = 10_000;

/**
 * Lecteur de QR code par la caméra (webcam d'un PC ou caméra d'un téléphone). Composant isolé : il ne connaît ni l'API ni le
 * routeur, il émet seulement le texte lu. La caméra est arrêtée au démontage, à la pause et au changement de caméra.
 */
export function QrScanner({ onScan, paused = false, onUnavailable, decoder, intervalMs = 150 }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onScanRef = useRef(onScan);
  const pausedRef = useRef(paused);
  const onUnavailableRef = useRef(onUnavailable);
  useEffect(() => {
    onScanRef.current = onScan;
    pausedRef.current = paused;
    onUnavailableRef.current = onUnavailable;
  });

  const [problem, setProblem] = useState<CameraProblem | null>(() =>
    cameraAvailability({ isSecureContext: window.isSecureContext, hasMediaDevices: Boolean(navigator.mediaDevices?.getUserMedia) }),
  );
  const [running, setRunning] = useState(false);
  // Un scan en cours retarde la proposition de rechargement après une mise à jour.
  useBusy(running);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string>("");
  const [torch, setTorch] = useState<{ available: boolean; on: boolean }>({ available: false, on: false });
  const [hint, setHint] = useState(false);
  // La lampe torche n'est pas dans les types standard : seuls certains téléphones l'exposent.
  const trackRef = useRef<MediaStreamTrack | null>(null);

  const blocked = problem === "insecure" || problem === "unsupported";

  // Prévenir l'écran quand la caméra est inutilisable dès le départ (page non sécurisée, API absente).
  useEffect(() => {
    if (problem) onUnavailableRef.current?.(problem);
  }, [problem]);

  // Démarrage de la caméra, relancé quand l'utilisateur en choisit une autre.
  useEffect(() => {
    if (blocked) return;
    const video = videoRef.current;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let hintTimer: number | undefined;
    let busy = false;
    const gate = createScanGate();
    const decode = decoder ?? createFrameDecoder();

    async function start() {
      try {
        const constraints: MediaStreamConstraints = {
          video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: 1280 } } : { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
          audio: false,
        };
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => undefined);

        const track = stream.getVideoTracks()[0];
        trackRef.current = track ?? null;
        setTorch({ available: Boolean((track?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch), on: false });
        // Les noms des caméras ne sont fournis qu'une fois la permission accordée.
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (!cancelled) setCameras(devices.filter((d) => d.kind === "videoinput"));
        setProblem(null);
        setRunning(true);

        hintTimer = window.setTimeout(() => setHint(true), HINT_AFTER_MS);
        timer = window.setInterval(async () => {
          if (busy || pausedRef.current || cancelled) return;
          busy = true;
          try {
            const text = await decode(video);
            if (text && gate.accept(text, Date.now())) {
              setHint(false);
              window.clearTimeout(hintTimer);
              onScanRef.current(text);
            }
          } finally {
            busy = false;
          }
        }, intervalMs);
      } catch (error) {
        if (cancelled) return;
        const found = classifyCameraError(error);
        setProblem(found);
        setRunning(false);
        onUnavailableRef.current?.(found);
      }
    }
    void start();

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.clearTimeout(hintTimer);
      stream?.getTracks().forEach((t) => t.stop());
      trackRef.current = null;
      if (video) video.srcObject = null;
      setRunning(false);
      setHint(false);
    };
  }, [deviceId, decoder, intervalMs, blocked]);

  const toggleTorch = useCallback(async () => {
    const track = trackRef.current;
    if (!track) return;
    const next = !torch.on;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorch({ available: true, on: next });
    } catch {
      setTorch({ available: false, on: false });
    }
  }, [torch.on]);

  if (problem) {
    // Explication, marche à suivre numérotée et nouvel essai quand il peut aider (la saisie manuelle de la page reste à côté).
    return <CameraProblemPanel problem={problem} installed={isStandalone()} onRetry={() => setProblem(null)} />;
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="relative overflow-hidden rounded-lg border border-border bg-surface-sunken" style={{ aspectRatio: "4 / 3" }}>
        <video ref={videoRef} playsInline muted aria-label="Flux de la caméra" className="size-full object-cover" />
        {!running && (
          <p role="status" className="absolute inset-0 flex items-center justify-center text-body text-text-muted">
            Démarrage de la caméra…
          </p>
        )}
        <div aria-hidden="true" className="pointer-events-none absolute inset-[18%] rounded-lg border-2 border-primary opacity-80" />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {cameras.length > 1 && (
          <div className="min-w-0 flex-1">
            <Select
              label="Caméra"
              value={deviceId || cameras[0]?.deviceId || ""}
              onChange={(e) => setDeviceId(e.target.value)}
              options={cameras.map((c, i) => ({ value: c.deviceId, label: c.label || `Caméra ${i + 1}` }))}
            />
          </div>
        )}
        {torch.available && (
          <Button variant="secondary" aria-pressed={torch.on} leadingIcon={torch.on ? <FlashlightOff className="size-4" aria-hidden="true" /> : <Flashlight className="size-4" aria-hidden="true" />} onClick={() => void toggleTorch()}>
            {torch.on ? "Éteindre la lampe" : "Allumer la lampe"}
          </Button>
        )}
      </div>
      {hint && (
        <p role="status" className="text-caption text-text-muted">
          Rien n'est lu pour l'instant : éloignez ou rapprochez le code, évitez les reflets, ou saisissez le numéro ci-dessous.
        </p>
      )}
    </div>
  );
}
