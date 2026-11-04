import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import { cn } from "./cn";

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Identifiants techniques (série, code) : police à chasse fixe. */
  mono?: boolean;
  align?: "left" | "right";
  /** Colonne secondaire : masquée dans la variante carte (mobile), visible dès le tableau. */
  hideOnMobile?: boolean;
  /**
   * Colonne réservée au grand bureau : masquée en tableau compact (de 640 à 1279 px, la barre latérale dès 1024 px
   * réduit la largeur utile) mais visible dans les cartes mobiles, qui ont de la place en hauteur.
   */
  hideOnTablet?: boolean;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  caption: string;
  /**
   * Rend les lignes ouvrables. L'action clavier et lecteur d'écran est un vrai bouton placé dans la PREMIÈRE colonne
   * (Entrée et Espace) ; un clic n'importe où sur la ligne fait la même chose à la souris.
   */
  onRowClick?: (row: T) => void;
  /** Affiché à la place des lignes quand `rows` est vide (explication + action suivante). */
  emptyState?: ReactNode;
  className?: string;
}

/** Vrai quand le contenu dépasse la largeur du conteneur (le conteneur défile alors horizontalement). */
function useOverflowing(ref: RefObject<HTMLElement | null>, remeasureKey: unknown): boolean {
  const [overflowing, setOverflowing] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflowing(el.scrollWidth > el.clientWidth + 1);
    check();
    if (typeof ResizeObserver === "function") {
      const observer = new ResizeObserver(check);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, [ref, remeasureKey]);
  return overflowing;
}

const INTERACTIVE = "button, a, input, select, textarea, [role='menuitem'], [role='switch']";

/**
 * Tableau de données responsive à structure unique : sous 640 px chaque ligne devient une carte dont la première
 * colonne sert de titre et les autres de paires libellé/valeur ; au-delà c'est un tableau classique. Les rôles ARIA sont
 * explicites pour garder la sémantique de tableau quand le style change l'affichage.
 */
export function DataTable<T>({ columns, rows, rowKey, caption, onRowClick, emptyState, className }: DataTableProps<T>) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const overflowing = useOverflowing(scrollRef, rows.length);
  if (rows.length === 0 && emptyState) {
    return <div className={cn("rounded-lg border border-border bg-surface", className)}>{emptyState}</div>;
  }

  function onRowMouseClick(event: MouseEvent, row: T) {
    // Un clic sur un contrôle imbriqué (menu, case à cocher…) ne doit pas ouvrir la ligne.
    if ((event.target as HTMLElement).closest(INTERACTIVE)) return;
    onRowClick?.(row);
  }

  return (
    // overflow-x-auto : un contenu insécable très large défile dans le conteneur au lieu d'être rogné.
    <div
      ref={scrollRef}
      // Région défilante : atteignable au clavier et nommée, seulement quand elle défile vraiment.
      {...(overflowing ? { role: "region", "aria-label": caption, tabIndex: 0 } : {})}
      className={cn("overflow-x-auto overscroll-x-contain rounded-lg border border-border bg-surface", className)}
    >
      <table role="table" className="block w-full border-collapse text-left text-body sm:table">
        <caption className="sr-only">{caption}</caption>
        <thead role="rowgroup" className="sr-only sm:not-sr-only sm:table-header-group">
          <tr role="row" className="sm:table-row">
            {columns.map((c) => (
              <th
                key={c.key}
                role="columnheader"
                scope="col"
                className={cn(
                  "border-b border-border bg-surface-sunken px-4 py-3 text-caption font-semibold uppercase tracking-wide text-text-muted",
                  c.align === "right" && "text-right",
                  c.hideOnMobile && "max-sm:hidden",
                  c.hideOnTablet && "sm:max-xl:hidden",
                )}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="block divide-y divide-border sm:table-row-group">
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              role="row"
              onClick={onRowClick ? (e) => onRowMouseClick(e, row) : undefined}
              className={cn(
                "block px-4 py-3 sm:table-row sm:p-0",
                "transition-colors duration-fast ease-standard hover:bg-surface-sunken",
                onRowClick && "cursor-pointer",
              )}
            >
              {columns.map((c, index) => {
                const isTitle = index === 0;
                const content = c.cell(row);
                return (
                  <td
                    key={c.key}
                    role="cell"
                    data-label={c.header}
                    className={cn(
                      "flex items-center justify-between gap-4 py-1 sm:table-cell sm:px-4 sm:py-3",
                      // Variante carte : la première colonne est le titre, sans libellé répété ; les autres gardent le leur.
                      isTitle
                        ? "max-sm:justify-start max-sm:pb-2 max-sm:text-body-lg max-sm:font-semibold"
                        : "before:text-caption before:font-medium before:text-text-muted before:content-[attr(data-label)] sm:before:content-none",
                      c.mono && "font-mono text-identifier",
                      c.align === "right" && "tabular-nums sm:text-right",
                      c.hideOnMobile && "max-sm:hidden",
                  c.hideOnTablet && "sm:max-xl:hidden",
                    )}
                  >
                    {isTitle && onRowClick ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRowClick(row);
                        }}
                        // Décalage négatif : l'anneau de focus reste à l'intérieur du conteneur et n'est jamais rogné.
                        className="min-w-0 break-words rounded-sm text-left font-medium text-text hover:underline hover:underline-offset-4 focus-visible:outline-offset-[-2px] coarse:min-h-touch max-sm:text-body-lg max-sm:font-semibold"
                      >
                        {content}
                      </button>
                    ) : (
                      <span
                        className={cn(
                          "min-w-0 break-words",
                          isTitle ? "text-left" : "text-right sm:text-left",
                          c.align === "right" && "sm:text-right",
                        )}
                      >
                        {content}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
