import { cn } from "./cn";

/** Barre d'avancement : valeur annoncée (role progressbar), jamais la couleur seule — le texte de l'appelant dit le détail. */
export function Progress({ value, max, label, tone = "primary", className }: { value: number; max: number; label: string; tone?: "primary" | "success"; className?: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-surface-sunken", className)}
    >
      <div className={cn("h-full rounded-full transition-[width] duration-base ease-standard", tone === "success" ? "bg-success" : "bg-primary")} style={{ width: `${pct}%` }} />
    </div>
  );
}
