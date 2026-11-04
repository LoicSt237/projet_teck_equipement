import { Hammer } from "lucide-react";
import { EmptyState } from "../components/ui/States";

/** Écran provisoire, remplacé au fur et à mesure que les maquettes sont refaites. */
export default function PlaceholderPage({ title }: { title: string }) {
  return (
    <div>
      <h1 className="mb-6 text-h1 text-text">{title}</h1>
      <EmptyState icon={Hammer} title="Écran en cours de refonte" description="Cette maquette sera disponible prochainement." />
    </div>
  );
}
