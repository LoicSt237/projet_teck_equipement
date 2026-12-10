import { Link } from "react-router-dom";
import { SearchX } from "lucide-react";
import { EmptyState } from "../components/ui/States";

export default function NotFoundPage() {
  return (
    <EmptyState
      headingLevel={1}
      icon={SearchX}
      title="Page introuvable"
      description="L'adresse demandée n'existe pas ou a été déplacée."
      action={
        <Link
          to="/"
          className="inline-flex min-h-touch items-center rounded-md bg-primary px-4 font-medium text-on-primary transition-colors duration-fast hover:bg-primary-hover sm:fine:min-h-10"
        >
          Retour au tableau de bord
        </Link>
      }
    />
  );
}
