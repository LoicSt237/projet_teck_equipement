import { TriangleAlert } from "lucide-react";

/** Affiché à la place de l'application quand les variables d'environnement sont incohérentes (voir `appConfig`). */
export function ConfigErrorScreen({ message }: { message: string }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 bg-background px-4 py-10 text-text">
      <TriangleAlert aria-hidden className="size-8 text-danger" />
      <h1 className="text-h2 font-semibold">Configuration de l'application invalide</h1>
      <p role="alert" className="text-body">{message}</p>
      <p className="text-body text-text-muted">
        Corrigez le fichier <span className="font-mono text-identifier">frontend/.env</span> (modèle : <span className="font-mono text-identifier">.env.example</span>)
        puis relancez le serveur de développement.
      </p>
    </main>
  );
}
