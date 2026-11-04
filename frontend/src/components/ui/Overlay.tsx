import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "./cn";
import { useFocusTrap } from "./useFocusTrap";

interface OverlayProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** Corps facultatif : inutile quand le titre et la description disent déjà tout. */
  children?: ReactNode;
  footer?: ReactNode;
}

interface ShellProps extends OverlayProps {
  /** « modal » : centrée ; « drawer » : panneau latéral (feuille basse sur mobile pour la modale). */
  variant: "modal" | "drawer";
}

function Shell({ open, onClose, title, description, children, footer, variant }: ShellProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  useFocusTrap(ref, open, onClose);
  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex" role="presentation">
      {/* Fond : un clic ferme. Non focalisable (le clavier utilise Échap ou le bouton de fermeture). */}
      <div className="absolute inset-0 animate-fade-in bg-scrim/60" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cn(
          "relative flex max-h-full flex-col bg-surface-raised shadow-lg outline-none",
          variant === "modal" &&
            "m-auto w-full max-w-lg animate-scale-in rounded-t-lg sm:rounded-lg max-sm:mb-0 max-sm:mt-auto max-sm:animate-slide-up",
          variant === "drawer" && "ml-auto h-full w-full max-w-md animate-slide-in-right",
        )}
      >
        <header className="flex items-start justify-between gap-4 border-b border-border p-4 sm:p-6">
          <div className="min-w-0">
            <h2 id={titleId} className="text-h2 text-text">
              {title}
            </h2>
            {description && (
              <p id={descId} className="mt-1 text-body text-text-muted">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="-m-2 flex min-h-touch min-w-touch items-center justify-center rounded-md text-text-muted transition-colors duration-fast hover:bg-surface-sunken hover:text-text"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </header>
        {children != null && <div className="overflow-y-auto p-4 sm:p-6">{children}</div>}
        {footer && <footer className="flex flex-wrap justify-end gap-3 border-t border-border p-4 sm:p-6">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function Modal(props: OverlayProps) {
  return <Shell {...props} variant="modal" />;
}

export function Drawer(props: OverlayProps) {
  return <Shell {...props} variant="drawer" />;
}
