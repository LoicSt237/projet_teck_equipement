import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { useTheme } from "../../theme/ThemeProvider";
import type { ThemeMode } from "../../theme/theme";
import { cn } from "../ui/cn";

const OPTIONS: Array<{ mode: ThemeMode; label: string; icon: LucideIcon }> = [
  { mode: "light", label: "Thème clair", icon: Sun },
  { mode: "dark", label: "Thème sombre", icon: Moon },
  { mode: "system", label: "Thème du système", icon: Monitor },
];

/** Sélecteur de thème à trois états (clair / sombre / système). */
export function ThemeToggle({ className }: { className?: string }) {
  const { mode, setMode } = useTheme();
  return (
    <div
      role="group"
      aria-label="Thème d'affichage"
      className={cn("inline-flex rounded-md border border-border bg-surface-sunken p-0.5", className)}
    >
      {OPTIONS.map(({ mode: value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={mode === value}
          onClick={() => setMode(value)}
          className={cn(
            "flex min-h-9 min-w-9 items-center justify-center rounded-sm transition-colors duration-fast ease-standard coarse:min-h-touch coarse:min-w-touch",
            mode === value ? "bg-surface text-primary-text shadow-sm" : "text-text-muted hover:text-text",
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
