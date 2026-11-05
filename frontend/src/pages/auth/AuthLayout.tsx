import type { ReactNode } from "react";
import { Brand } from "../../components/layout/Brand";
import { ThemeToggle } from "../../components/layout/ThemeToggle";

/**
 * Coque des pages d'accès (connexion, inscription) : une carte centrée, le sélecteur de thème en haut à droite.
 * Sur mobile la carte occupe toute la largeur ; le contenu défile si le clavier virtuel réduit la hauteur.
 */
export function AuthLayout({ title, description, children, footer }: { title: string; description: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="flex items-center justify-between gap-4 px-page py-4">
        <Brand />
        <ThemeToggle />
      </header>
      <main className="flex flex-1 items-start justify-center px-page pb-10 pt-4 sm:items-center">
        <div className="page-enter w-full max-w-md rounded-lg border border-border bg-surface p-6 shadow-md sm:p-8">
          <h1 className="text-h1 text-text">{title}</h1>
          <p className="mt-1 text-body text-text-muted">{description}</p>
          <div className="mt-6">{children}</div>
          <p className="mt-6 border-t border-border pt-4 text-center text-body text-text-muted">{footer}</p>
        </div>
      </main>
    </div>
  );
}
