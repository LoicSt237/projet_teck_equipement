import { cloneElement, useId, useState, type ReactElement } from "react";

interface TooltipProps {
  content: string;
  /** Un seul élément focalisable : il reçoit aria-describedby. */
  children: ReactElement<{ "aria-describedby"?: string }>;
}

/**
 * Infobulle : visible au survol ET au focus clavier, fermable avec Échap, reliée à l'élément par aria-describedby.
 * Elle reste survolable (WCAG 1.4.13) : l'espace entre le déclencheur et la bulle appartient à l'infobulle elle-même,
 * donc le pointeur peut passer de l'un à l'autre sans la faire disparaître.
 */
export function Tooltip({ content, children }: TooltipProps) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape") setVisible(false);
      }}
    >
      {cloneElement(children, { "aria-describedby": id })}
      <span
        id={id}
        role="tooltip"
        hidden={!visible}
        className="absolute bottom-full left-1/2 z-40 w-max max-w-64 -translate-x-1/2 animate-fade-in pb-2"
      >
        <span className="block rounded-sm bg-text px-2 py-1 text-caption text-text-inverse shadow-md">{content}</span>
      </span>
    </span>
  );
}
