import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Checkbox } from "../../components/ui/Checkbox";
import { Input } from "../../components/ui/Input";
import { PasswordInput } from "../../components/ui/PasswordInput";
import { useToast } from "../../components/ui/Toast";
import { AuthLayout } from "./AuthLayout";
import { apiErrorToSubmitResult } from "../../lib/apiForm";
import { useForm } from "../../lib/useForm";
import { safeReturnPath } from "../../session/access";
import { useApi, useOptionalSession } from "../../session/SessionProvider";
import { validateLogin, type LoginField } from "./validation";

const FIELDS: readonly LoginField[] = ["email", "password"];

/**
 * Connexion (maquette). « Serveur » simulé : tout couple valide est accepté, sauf le mot de passe « incorrect »
 * (identifiants refusés, avec le même message quel que soit le compte, comme l'API). `?etat=erreur` simule un serveur injoignable.
 */
export default function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { notify } = useToast();
  const api = useApi();
  const session = useOptionalSession();
  const [remember, setRemember] = useState(false);

  const form = useForm<LoginField>({
    fields: FIELDS,
    initial: { email: "", password: "" },
    validate: validateLogin,
    submit: async (values, { forcedError }) => {
      // Mode api : vraie connexion. L'erreur « identifiants refusés » est la même quel que soit le compte (comme l'API).
      if (api && session) {
        try {
          await session.login(values.email.trim(), values.password, { remember });
          return { ok: true };
        } catch (error) {
          return apiErrorToSubmitResult<LoginField>(error, {
            fields: FIELDS,
            codes: {
              INVALID_CREDENTIALS: { title: "E-mail ou mot de passe incorrect.", detail: "Vérifiez votre saisie puis réessayez.", clear: ["password"], focus: "password" },
            },
          });
        }
      }
      if (forcedError) {
        return {
          ok: false,
          formError: { title: "Connexion impossible pour le moment.", detail: "Le serveur ne répond pas. Réessayez dans un instant." },
        };
      }
      if (values.password === "incorrect") {
        return {
          ok: false,
          formError: { title: "E-mail ou mot de passe incorrect.", detail: "Vérifiez votre saisie puis réessayez." },
          clear: ["password"],
          focus: "password",
        };
      }
      return { ok: true };
    },
    onSuccess: () => {
      notify({ title: "Connexion réussie", tone: "success" });
      // Retour à la page demandée avant la redirection vers la connexion (chemin interne uniquement).
      navigate(safeReturnPath(params.get("retour")), { replace: true });
    },
  });

  return (
    <AuthLayout
      title="Connexion"
      description="Accédez à votre parc d'équipements."
      footer={
        <>
          Pas encore de compte ?{" "}
          <Link to="/inscription" className="whitespace-nowrap font-medium text-primary-text underline-offset-4 hover:underline">
            Créer un compte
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
        <PasswordInput {...form.field("password")} label="Mot de passe" autoComplete="current-password" required />
        <Checkbox label="Rester connecté sur cet appareil" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        <Button type="submit" size="lg" loading={form.submitting} className="w-full">
          Se connecter
        </Button>
      </form>
    </AuthLayout>
  );
}
