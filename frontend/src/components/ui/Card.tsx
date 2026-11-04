import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Carte cliquable : ajoute les états survol et appui. */
  interactive?: boolean;
  padded?: boolean;
}

export function Card({ interactive, padded = true, className, ...rest }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-lg border border-border bg-surface shadow-sm",
        padded && "p-4 sm:p-6",
        interactive &&
          "cursor-pointer transition-[box-shadow,transform,border-color] duration-base ease-standard hover:border-border-strong hover:shadow-md active:scale-[0.995] motion-reduce:active:scale-100",
        className,
      )}
      {...rest}
    />
  );
}

export function CardHeader({ title, action, subtitle }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-h3 text-text">{title}</h2>
        {subtitle && <p className="text-caption text-text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
