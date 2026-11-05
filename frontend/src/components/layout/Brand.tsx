import { Boxes } from "lucide-react";

/** Identité de l'application : pastille bleue + nom. */
export function Brand({ size = "md" }: { size?: "md" | "lg" }) {
  return (
    <div className="flex items-center gap-2">
      <span className={size === "lg" ? "flex size-10 items-center justify-center rounded-md bg-primary text-on-primary" : "flex size-8 items-center justify-center rounded-md bg-primary text-on-primary"}>
        <Boxes className={size === "lg" ? "size-6" : "size-5"} aria-hidden="true" />
      </span>
      <span className={size === "lg" ? "text-h2 text-text" : "text-h3 text-text"}>EquipCore</span>
    </div>
  );
}
