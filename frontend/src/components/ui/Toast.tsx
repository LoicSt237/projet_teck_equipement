import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { toneIcons, type BadgeTone } from "./Badge";
import { cn } from "./cn";

export interface ToastOptions {
  title: string;
  description?: string;
  tone?: BadgeTone;
  /** Durée d'affichage en millisecondes ; 0 = reste jusqu'à fermeture manuelle. */
  duration?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
}

const ToastContext = createContext<{ notify: (options: ToastOptions) => void } | null>(null);

const toneClasses: Record<BadgeTone, string> = {
  neutral: "text-text-muted",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  info: "text-info",
};

/** Durée par défaut : plus longue quand il y a un détail à lire. */
const defaultDuration = (t: ToastOptions) => (t.description ? 8000 : 5000);

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false);
  const tone = toast.tone ?? "neutral";
  const Icon = toneIcons[tone];
  const duration = toast.duration ?? defaultDuration(toast);

  // Le minuteur s'arrête tant que le pointeur ou le focus est sur la notification (WCAG 2.2.1), puis repart.
  useEffect(() => {
    if (duration <= 0 || paused) return;
    const timer = window.setTimeout(() => onDismiss(toast.id), duration);
    return () => window.clearTimeout(timer);
  }, [duration, paused, onDismiss, toast.id]);

  return (
    <div
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="pointer-events-auto flex w-full max-w-sm animate-slide-up items-start gap-3 rounded-md border border-border bg-surface-raised p-3 shadow-md"
    >
      <Icon className={cn("mt-0.5 size-5 shrink-0", toneClasses[tone])} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-body font-medium text-text">{toast.title}</p>
        {toast.description && <p className="text-caption text-text-muted">{toast.description}</p>}
      </div>
      <button
        type="button"
        aria-label="Fermer la notification"
        onClick={() => onDismiss(toast.id)}
        className="-m-1 flex min-h-touch min-w-touch items-center justify-center rounded-md text-text-muted hover:bg-surface-sunken hover:text-text sm:fine:min-h-8 sm:fine:min-w-8"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);
  const notify = useCallback((options: ToastOptions) => {
    const id = ++counter.current;
    setToasts((list) => [...list.slice(-3), { ...options, id }]);
  }, []);

  const value = useMemo(() => ({ notify }), [notify]);
  const urgent = toasts.filter((t) => t.tone === "danger");
  const routine = toasts.filter((t) => t.tone !== "danger");

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/*
        Deux régions persistantes : les erreurs sont annoncées tout de suite (« alert »), le reste poliment (« status »),
        sans voler le focus. Au-dessus de la barre basse tant qu'elle est affichée (jusqu'à 1023 px), puis en bas à droite.
      */}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-4 sm:items-end lg:bottom-6 lg:right-6">
        <div role="alert" className="flex w-full flex-col items-center gap-2 sm:items-end">
          {urgent.map((t) => (
            <ToastCard key={t.id} toast={t} onDismiss={dismiss} />
          ))}
        </div>
        <div role="status" aria-live="polite" className="flex w-full flex-col items-center gap-2 sm:items-end">
          {routine.map((t) => (
            <ToastCard key={t.id} toast={t} onDismiss={dismiss} />
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast doit être utilisé dans un <ToastProvider>.");
  return ctx;
}
