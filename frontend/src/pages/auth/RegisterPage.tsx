import { Link, useNavigate } from "react-router-dom";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { PasswordInput } from "../../components/ui/PasswordInput";
import { useToast } from "../../components/ui/Toast";
import { AuthLayout } from "./AuthLayout";
import { useAuthForm } from "./useAuthForm";
import { validateRegister, type RegisterField } from "./validation";

const FIELDS: readonly RegisterField[] = ["firstName", "lastName", "email", "password"];

/** Adresse déjà « inscrite » dans les données fictives : permet de voir l'erreur de champ renvoyée par le serveur. */
export const EXISTING_EMAIL = "admin@equipcore.example";

/** Inscription (maquette). L'API force le rôle « Employé » : l'écran le dit, car cela change ce que l'utilisateur pourra faire. */
export default function RegisterPage() {
  const navigate = useNavigate();
  const { notify } = useToast();

  const form = useAuthForm<RegisterField>({
    fields: FIELDS,
    initial: { firstName: "", lastName: "", email: "", password: "" },
    validate: validateRegister,
    submit: (values, { forcedError }) => {
      if (forcedError) {
        return {
          ok: false,
          formError: { title: "Création du compte impossible pour le moment.", detail: "Le serveur ne répond pas. Réessayez dans un instant." },
        };
      }
      if (values.email.trim().toLowerCase() === EXISTING_EMAIL) {
        return {
          ok: false,
          fieldErrors: { email: "Un compte existe déjà avec cette adresse e-mail. Connectez-vous ou utilisez une autre adresse." },
          focus: "email",
        };
      }
      return { ok: true };
    },
    onSuccess: (values) => {
      notify({ title: `Bienvenue, ${values.firstName.trim()}`, description: "Votre compte est créé.", tone: "success" });
      navigate("/");
    },
  });

  return (
    <AuthLayout
      title="Créer un compte"
      description="Votre compte aura le rôle Employé. Un administrateur peut le modifier ensuite."
      footer={
        <>
          Déjà un compte ?{" "}
          <Link to="/connexion" className="whitespace-nowrap font-medium text-primary-text underline-offset-4 hover:underline">
            Se connecter
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={form.handleSubmit} aria-busy={form.submitting || undefined} className="flex flex-col gap-5">
        {form.formError && (
          <Alert tone="danger" title={form.formError.title}>
            {form.formError.detail}
          </Alert>
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          <Input {...form.field("firstName")} label="Prénom" autoComplete="given-name" required />
          <Input {...form.field("lastName")} label="Nom" autoComplete="family-name" required />
        </div>
        <Input
          {...form.field("email")}
          label="Adresse e-mail"
          type="email"
          autoComplete="username"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="prenom.nom@entreprise.com"
          required
        />
        <PasswordInput {...form.field("password")} label="Mot de passe" hint="8 caractères minimum." autoComplete="new-password" required />
        <Button type="submit" size="lg" loading={form.submitting} className="w-full">
          Créer mon compte
        </Button>
      </form>
    </AuthLayout>
  );
}
