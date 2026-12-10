import { Package } from "lucide-react";
import type { Equipment } from "../../data/types";

/** Vignette d'un équipement : sa photo si elle existe, sinon une icône neutre (la plupart n'en ont pas). Décorative. */
export function EquipmentThumb({ equipment, size = "md" }: { equipment: Pick<Equipment, "imageUrl">; size?: "md" | "lg" }) {
  const box = size === "lg" ? "size-16" : "size-10";
  return equipment.imageUrl ? (
    <img src={equipment.imageUrl} alt="" loading="lazy" className={`${box} shrink-0 rounded-md border border-border object-cover`} />
  ) : (
    <span className={`${box} flex shrink-0 items-center justify-center rounded-md border border-border bg-surface-sunken text-text-subtle`}>
      <Package className={size === "lg" ? "size-7" : "size-5"} aria-hidden="true" />
    </span>
  );
}
