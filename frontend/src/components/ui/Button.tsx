import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "./cn";
import { Spinner } from "./Spinner";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Affiche un indicateur, ignore les clics et conserve la largeur du bouton. */
  loading?: boolean;
  leadingIcon?: ReactNode;
}

const variants: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-hover shadow-sm",
  secondary:
    "border border-border-strong bg-surface text-text hover:bg-surface-sunken active:bg-surface-sunken",
  ghost: "bg-transparent text-primary-text hover:bg-primary-soft/10 active:bg-primary-soft/20",
  danger: "bg-danger text-text-inverse hover:opacity-90 active:opacity-80",
};

// Cible de 44 px par défaut (toucher, y compris tablettes) ; la forme compacte est réservée aux pointeurs précis (souris, pavé tactile) dès 640 px.
const sizes: Record<ButtonSize, string> = {
  sm: "min-h-touch px-3 text-caption sm:fine:min-h-8",
  md: "min-h-touch px-4 text-body sm:fine:min-h-10",
  lg: "min-h-touch px-6 text-body-lg sm:fine:min-h-12",
};

/** Classes d'un bouton, pour un lien (<Link>) qui doit en avoir l'apparence et le comportement tactile. */
export const buttonClasses = (variant: ButtonVariant = "primary", size: ButtonSize = "md") =>
  cn(
    "relative inline-flex select-none items-center justify-center gap-2 rounded-md font-medium",
    "transition-[background-color,opacity,transform] duration-fast ease-standard",
    variants[variant],
    sizes[size],
  );

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading = false, leadingIcon, disabled, className, children, type = "button", onClick, ...rest },
  ref,
) {
  const inactive = disabled || loading;
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      // aria-disabled plutôt que disabled pendant le chargement : le focus et l'annonce restent possibles.
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      onClick={(event) => {
        if (inactive) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      className={cn(
        "relative inline-flex select-none items-center justify-center gap-2 rounded-md font-medium",
        "transition-[background-color,opacity,transform] duration-fast ease-standard",
        "active:scale-[0.98] motion-reduce:active:scale-100",
        "disabled:cursor-not-allowed disabled:opacity-50",
        loading && "cursor-progress",
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {/* Le contenu reste dans le flux (invisible pendant le chargement) pour que la largeur ne change pas. */}
      <span className={cn("inline-flex items-center gap-2", loading && "invisible")}>
        {leadingIcon}
        {children}
      </span>
      {loading && (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner />
          <span className="sr-only">Chargement…</span>
        </span>
      )}
    </button>
  );
});
