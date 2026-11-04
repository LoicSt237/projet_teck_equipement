import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { cn } from "../../components/ui/cn";

/** Structure du catalogue : source unique du sommaire ET des ancres (un test vérifie qu'elles concordent). */
export interface CatalogSectionDef {
  id: string;
  title: string;
  /** Libellé court du sommaire. */
  short: string;
}
export interface CatalogGroupDef {
  id: string;
  label: string;
  sections: CatalogSectionDef[];
}

/** Vue « clair et sombre côte à côte » : les sections qui le supportent s'affichent deux fois. */
export const CompareContext = createContext(false);

/** Section de la page : ancre, titre h3, et affichage double en mode comparaison. */
export function CatalogSection({
  def,
  compare,
  children,
}: {
  def: CatalogSectionDef;
  /** Cette section peut-elle s'afficher en deux thèmes ? (pas les modales ni menus, qui ouvrent un seul calque) */
  compare?: boolean;
  children: ReactNode;
}) {
  const comparing = useContext(CompareContext);
  return (
    <section
      id={def.id}
      aria-labelledby={`${def.id}-titre`}
      className="flex scroll-mt-32 flex-col gap-4 2xl:scroll-mt-20"
    >
      <h3 id={`${def.id}-titre`} className="text-h3 text-text">
        {def.title}
      </h3>
      {compare && comparing ? <ThemePair>{children}</ThemePair> : children}
    </section>
  );
}

/** Groupe de sections : titre h2 précédé d'un filet, qui marque le changement de registre dans la lecture. */
export function CatalogGroup({ def, children }: { def: CatalogGroupDef; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-12 border-t border-border pt-10 first:border-t-0 first:pt-0">
      <h2 id={`${def.id}-titre`} className="text-h2 text-text">
        {def.label}
      </h2>
      {children}
    </div>
  );
}

/** Même contenu en thème clair et en thème sombre, côte à côte dès 1024 px (empilés en dessous). */
export function ThemePair({ children }: { children: ReactNode }) {
  const pane = (theme: "light" | "dark", label: string) => (
    <div
      role="group"
      aria-label={label}
      data-theme={theme}
      className="min-w-0 rounded-lg border border-border bg-background p-4 text-text sm:p-6"
    >
      <p className="mb-4 text-caption font-semibold text-text-muted">{label}</p>
      {children}
    </div>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {pane("light", "Thème clair")}
      {pane("dark", "Thème sombre")}
    </div>
  );
}

/** Repère la section visible en haut de l'écran, pour marquer l'entrée correspondante du sommaire. */
function useActiveSection(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join("|");
  useEffect(() => {
    if (typeof IntersectionObserver !== "function") return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target.id);
          else visible.delete(e.target.id);
        }
        // La première section (dans l'ordre de la page) encore visible est la section « en cours ».
        const current = ids.find((id) => visible.has(id));
        if (current) setActive(current);
      },
      { rootMargin: "-15% 0px -70% 0px" },
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return active;
}

/**
 * Sommaire : colonne collante à gauche dès 1536 px, barre de pastilles défilante et collante en dessous. La barre
 * latérale de l'application (256 px) plus cette colonne (~248 px) ne laissent ~960 px de contenu qu'à partir de 1536 px ;
 * en dessous, la colonne écraserait le tableau (mesuré : ~712 px à 1280 px).
 */
export function CatalogNav({ groups }: { groups: CatalogGroupDef[] }) {
  const active = useActiveSection(groups.flatMap((g) => g.sections.map((s) => s.id)));
  return (
    <nav
      aria-label="Sections du catalogue"
      className="sticky top-14 z-10 -mx-page overflow-x-auto border-b border-border bg-background px-page py-2 2xl:top-20 2xl:mx-0 2xl:self-start 2xl:overflow-visible 2xl:border-b-0 2xl:px-0 2xl:py-0"
    >
      <ul className="flex gap-6 2xl:flex-col 2xl:gap-6">
        {groups.map((group) => (
          <li key={group.id} className="flex items-center gap-2 2xl:flex-col 2xl:items-stretch 2xl:gap-1">
            <span className="shrink-0 text-caption font-semibold text-text max-2xl:hidden">{group.label}</span>
            <ul className="flex gap-1 2xl:flex-col">
              {group.sections.map((s) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    aria-current={active === s.id ? "location" : undefined}
                    className={cn(
                      "flex min-h-touch items-center whitespace-nowrap rounded-md px-3 text-body transition-colors duration-fast ease-standard 2xl:min-h-9 2xl:px-2",
                      active === s.id
                        ? "bg-primary-soft/12 font-medium text-primary-text"
                        : "text-text-muted hover:bg-surface-sunken hover:text-text",
                    )}
                  >
                    {s.short}
                  </a>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </nav>
  );
}
