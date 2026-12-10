import type { ReactNode } from "react";
import { CameraOff, Lock, MonitorOff, ShieldAlert, VideoOff, type LucideIcon } from "lucide-react";
import { Button } from "../ui/Button";
import { CAMERA_MESSAGES, cameraSteps, type CameraProblem } from "../scanner/cameraErrors";

const ICONS: Record<CameraProblem, LucideIcon> = {
  insecure: Lock,
  unsupported: MonitorOff,
  denied: ShieldAlert,
  missing: VideoOff,
  busy: CameraOff,
  unknown: CameraOff,
};

/** Les problèmes qu'un nouvel essai peut résoudre (les deux autres exigent un autre contexte : adresse sécurisée, navigateur). */
const RETRYABLE: ReadonlySet<CameraProblem> = new Set(["denied", "missing", "busy", "unknown"]);

export interface CameraProblemPanelProps {
  problem: CameraProblem;
  /** Application installée : la permission se règle dans les réglages du téléphone. */
  installed?: boolean;
  onRetry?: () => void;
  /** Saisie du numéro d'inventaire, proposée à la place de la caméra. */
  children?: ReactNode;
}

/**
 * État d'échec de la caméra sur mobile : une phrase d'explication, la marche à suivre numérotée, un nouvel essai quand il peut
 * aider et la saisie manuelle en dessous. Le reste de l'application reste utilisable (barre basse comprise).
 */
export function CameraProblemPanel({ problem, installed = false, onRetry, children }: CameraProblemPanelProps) {
  const Icon = ICONS[problem];
  const message = CAMERA_MESSAGES[problem];
  const steps = cameraSteps(problem, installed);
  return (
    <section aria-label="Caméra indisponible" className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4">
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-warning/12 text-warning" aria-hidden="true">
          <Icon className="size-6" />
        </span>
        <div className="min-w-0">
          <h2 className="text-h3 text-text">{message.title}</h2>
          <p className="mt-1 text-body text-text-muted">{problem === "denied" && installed ? "Sur un téléphone, la permission de la caméra se règle dans les réglages de l'application. Vous pouvez aussi saisir le numéro ci-dessous." : message.detail}</p>
        </div>
      </div>
      <ol className="flex flex-col gap-2 text-body text-text">
        {steps.map((step, i) => (
          <li key={step} className="flex gap-3">
            <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-caption font-semibold tabular-nums text-text-muted">
              {i + 1}
            </span>
            <span className="min-w-0 [overflow-wrap:anywhere]">{step}</span>
          </li>
        ))}
      </ol>
      {onRetry && RETRYABLE.has(problem) && (
        <Button variant="secondary" onClick={onRetry} className="w-full">
          Réessayer la caméra
        </Button>
      )}
      {children}
    </section>
  );
}
