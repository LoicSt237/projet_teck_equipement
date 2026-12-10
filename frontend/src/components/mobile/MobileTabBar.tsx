import type { MouseEvent } from "react";
import { Ellipsis, ScanLine } from "lucide-react";
import type { NavItem } from "../../app/nav";
import { cn } from "../ui/cn";
import { isTabActive, layoutMobileBar } from "./mobileBar";

export interface MobileTabBarProps {
  /** Destinations visibles pour le rôle courant (droits et mode déjà appliqués). */
  items: readonly NavItem[];
  /** Adresse courante (pour l'entrée active). */
  pathname: string;
  /** Navigation : l'application appelle `navigate`, la galerie ne fait rien. */
  onSelect: (to: string) => void;
  /** « Plus » : ouvre le tiroir des autres destinations. */
  onMore: () => void;
  className?: string;
}

const tabClass = "flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 px-0.5 text-[0.75rem] font-medium transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring";

/**
 * Barre basse mobile : Accueil, Parc, Scanner (action centrale, surélevée), Inventaires, Plus. Chaque entrée a une icône ET un
 * libellé ; la zone sûre du bas (indicateur de geste) est réservée. Composant présentationnel : il ne connaît pas le routeur.
 */
export function MobileTabBar({ items, pathname, onSelect, onMore, className }: MobileTabBarProps) {
  const { left, center, right } = layoutMobileBar(items);
  const go = (to: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    // Clic simple : navigation sans rechargement ; clic modifié (nouvel onglet) : comportement natif.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    onSelect(to);
  };
  const entry = ({ to, label, shortLabel, barLabel, icon: Icon }: NavItem) => {
    const active = isTabActive(to, pathname);
    return (
      <li key={to} className="min-w-0">
        <a href={to} onClick={go(to)} aria-current={active ? "page" : undefined} className={cn(tabClass, "w-full", active ? "text-primary-text" : "text-text-muted")}>
          <Icon className="size-5" aria-hidden="true" />
          <span lang="fr" className="max-w-full text-center leading-tight [hyphens:auto]">
            {barLabel ?? shortLabel ?? label}
          </span>
        </a>
      </li>
    );
  };

  return (
    <nav aria-label="Navigation principale" className={cn("relative z-10 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]", className)}>
      <ul className="grid items-end" style={{ gridTemplateColumns: `repeat(${left.length}, minmax(0, 1fr)) ${center ? "minmax(0, 1.15fr)" : ""} ${right ? "minmax(0, 1fr)" : ""} minmax(0, 1fr)` }}>
        {left.map(entry)}
        {center && (
          <li className="min-w-0">
            <a
              href={center.to}
              onClick={go(center.to)}
              aria-current={isTabActive(center.to, pathname) ? "page" : undefined}
              className={cn(tabClass, "-mt-5 w-full gap-1 text-primary-text focus-visible:ring-offset-2")}
            >
              <span className={cn("flex size-14 items-center justify-center rounded-full bg-primary text-on-primary shadow-lg ring-4 ring-surface transition-transform duration-fast active:scale-95", isTabActive(center.to, pathname) && "ring-primary-soft/40")}>
                <ScanLine className="size-7" aria-hidden="true" />
              </span>
              <span className="leading-tight">{center.shortLabel ?? center.label}</span>
            </a>
          </li>
        )}
        {right && entry(right)}
        <li className="min-w-0">
          <button type="button" onClick={onMore} className={cn(tabClass, "w-full text-text-muted")}>
            <Ellipsis className="size-5" aria-hidden="true" />
            Plus
          </button>
        </li>
      </ul>
    </nav>
  );
}
