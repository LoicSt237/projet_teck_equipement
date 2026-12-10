import { cn } from "../ui/cn";

/** Version de l'application, lue dans package.json au moment de la compilation (voir vite.config.ts). */
declare const __APP_VERSION__: string;

/**
 * Pied de page de la coque : produit, mention de droits de l'année et version. Aucun lien vers une page qui n'existe pas.
 * Sur mobile, le bas de page réserve la hauteur de la barre de navigation fixe (sinon elle masquerait le texte).
 */
export function Footer({ className }: { className?: string }) {
  return (
    <footer className={cn("border-t border-border bg-surface", className)}>
      <div className="page-container flex flex-col gap-1 py-4 pb-24 text-caption text-text-muted sm:flex-row sm:items-center sm:justify-between lg:pb-4">
        <p>
          <span className="font-medium text-text">EquipCore</span> · Gestion du parc d'équipements
        </p>
        <p className="tabular-nums">
          © {new Date().getFullYear()} EquipCore · Version {__APP_VERSION__}
        </p>
      </div>
    </footer>
  );
}
