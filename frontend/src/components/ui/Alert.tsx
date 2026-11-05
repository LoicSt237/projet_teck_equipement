import type { ReactNode } from "react";
import { toneIcons, type BadgeTone } from "./Badge";
import { cn } from "./cn";

const tones: Record<BadgeTone, string> = {
  neutral: "border-border bg-surface-sunken text-text",
  success: "border-success/40 bg-success/10 text-text",
  warning: "border-warning/40 bg-warning/10 text-text",
  danger: "border-danger/40 bg-danger/10 text-text",
  info: "border-info/40 bg-info/10 text-text",
};
const iconTones: Record<BadgeTone, string> = {
  neutral: "text-text-muted",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  info: "text-info",
};

export interface AlertProps {
  tone?: BadgeTone;
  title?: string;
  children?: ReactNode;
  className?: string;
}

/**
 * Message en ligne (erreur de formulaire, information). Les erreurs sont annoncées tout de suite (role="alert"),
 * les autres tons poliment (role="status"). Jamais la couleur seule : icône + texte.
 */
export function Alert({ tone = "info", title, children, className }: AlertProps) {
  const Icon = toneIcons[tone];
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("flex items-start gap-3 rounded-md border p-3", tones[tone], className)}>
      <Icon className={cn("mt-0.5 size-5 shrink-0", iconTones[tone])} aria-hidden="true" />
      <div className="min-w-0 text-body">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={cn(title && "mt-0.5 text-text-muted")}>{children}</div>}
      </div>
    </div>
  );
}
