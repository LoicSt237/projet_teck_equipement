import { Link } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { EmptyState } from "../components/ui/States";
import { buttonClasses } from "../components/ui/Button";

/** Affichée quand le rôle de l'utilisateur ne permet pas d'ouvrir la page (réponse 403 de l'API). */
export default function ForbiddenPage() {
  return (
    <EmptyState
      headingLevel={1}
      icon={ShieldAlert}
      title="Accès refusé"
      description="Votre rôle ne vous permet pas d'ouvrir cette page. Si vous pensez que c'est une erreur, contactez un administrateur."
      action={
        <Link to="/" className={buttonClasses("primary", "md")}>
          Retour au tableau de bord
        </Link>
      }
    />
  );
}
