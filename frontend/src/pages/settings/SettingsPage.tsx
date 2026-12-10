import { useId, useState, type ReactNode } from "react";
import { Check, Minus, Monitor, Moon, Sun } from "lucide-react";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Card, CardHeader } from "../../components/ui/Card";
import { PasswordInput } from "../../components/ui/PasswordInput";
import { RadioGroup } from "../../components/ui/RadioGroup";
import { DataTable, type Column } from "../../components/ui/Table";
import { Tabs } from "../../components/ui/Tabs";
import { useToast } from "../../components/ui/Toast";
import { ROLE_LABELS } from "../../data/labels";
import { PERMISSION_ROWS, type PermissionRow } from "../../data/permissions";
import type { Role } from "../../data/types";
import { ApiError } from "../../api/http";
import { useSimulated } from "../../api/useSimulated";
import { apiErrorToSubmitResult } from "../../lib/apiForm";
import { useForm, type SubmitResult } from "../../lib/useForm";
import { useApi, useOptionalSession } from "../../session/SessionProvider";
import { useTheme } from "../../theme/ThemeProvider";
import type { ThemeMode } from "../../theme/theme";
import { PASSWORD_FIELDS, validatePasswordChange, type PasswordField } from "./securityValidation";

const THEME_OPTIONS = [
  { value: "light" as const, label: "Clair", hint: "Fond clair, idéal en pleine lumière.", icon: <Sun className="size-4" aria-hidden="true" /> },
  { value: "dark" as const, label: "Sombre", hint: "Fond sombre, reposant en basse lumière.", icon: <Moon className="size-4" aria-hidden="true" /> },
  { value: "system" as const, label: "Système", hint: "Suit le réglage de votre appareil.", icon: <Monitor className="size-4" aria-hidden="true" /> },
];

function Preferences() {
  const { mode, resolved, setMode } = useTheme();
  return (
    <Card>
      <CardHeader title="Apparence" subtitle="Votre choix est mémorisé sur cet appareil." />
      <RadioGroup<ThemeMode> legend="Thème de l'interface" value={mode} onValueChange={setMode} options={THEME_OPTIONS} />
      <p role="status" className="mt-3 text-caption text-text-muted">
        Thème appliqué : {resolved === "dark" ? "sombre" : "clair"}
        {mode === "system" ? " (suit votre appareil)" : ""}.
      </p>
    </Card>
  );
}

function PasswordForm() {
  const { notify } = useToast();
  const sim = useSimulated();
  const formId = useId();
  // Après un changement réussi, le formulaire est recréé (champs vides) : la clé change.
  const [round, setRound] = useState(0);
  return <PasswordFormBody key={round} formId={formId} onChanged={() => {
    setRound((r) => r + 1);
    notify({ tone: "success", title: sim("Mot de passe modifié") });
  }} />;
}

function PasswordFormBody({ formId, onChanged }: { formId: string; onChanged: () => void }) {
  const api = useApi();
  const session = useOptionalSession();
  const form = useForm<PasswordField>({
    fields: PASSWORD_FIELDS,
    initial: { current: "", next: "", confirm: "" },
    validate: validatePasswordChange,
    submit: async (values, { forcedError }): Promise<SubmitResult<PasswordField>> => {
      // Mode api : la session en cours reste ouverte, les autres sont fermées par le serveur.
      if (api) {
        try {
          const refreshToken = session?.currentRefreshToken() ?? null;
          await api.patch("/auth/password", { currentPassword: values.current, newPassword: values.next, ...(refreshToken ? { refreshToken } : {}) });
          return { ok: true };
        } catch (error) {
          if (error instanceof ApiError && error.code === "INVALID_CURRENT_PASSWORD") {
            return { ok: false, fieldErrors: { current: "Le mot de passe actuel est incorrect." }, clear: ["current"], focus: "current" };
          }
          return apiErrorToSubmitResult<PasswordField>(error, { fields: PASSWORD_FIELDS, fieldNames: { currentPassword: "current", newPassword: "next" } });
        }
      }
      if (forcedError) return { ok: false, formError: { title: "Modification impossible", detail: "Le serveur ne répond pas. Réessayez dans un instant." } };
      if (values.current === "incorrect") {
        return { ok: false, fieldErrors: { current: "Le mot de passe actuel est incorrect." }, clear: ["current"], focus: "current" };
      }
      return { ok: true };
    },
    onSuccess: onChanged,
  });
  return (
    <form id={formId} onSubmit={form.handleSubmit} noValidate className="flex max-w-md flex-col gap-4">
      {form.formError && (
        <Alert tone="danger" title={form.formError.title}>
          {form.formError.detail}
        </Alert>
      )}
      <PasswordInput label="Mot de passe actuel" required autoComplete="current-password" {...form.field("current")} />
      <PasswordInput label="Nouveau mot de passe" required autoComplete="new-password" hint="8 caractères au minimum." {...form.field("next")} />
      <PasswordInput label="Confirmer le nouveau mot de passe" required autoComplete="new-password" {...form.field("confirm")} />
      <div>
        <Button type="submit" loading={form.submitting}>
          Changer le mot de passe
        </Button>
      </div>
    </form>
  );
}

function Security() {
  return (
    <Card>
      <CardHeader title="Mot de passe" subtitle="Choisissez un mot de passe que vous n'utilisez nulle part ailleurs." />
      <PasswordForm />
    </Card>
  );
}

const ROLES: Role[] = ["ADMIN", "RESPONSABLE", "AUDITEUR", "EMPLOYE"];

/** Oui / non en icône ET en texte lu par les lecteurs d'écran : jamais la couleur seule. */
function Allowed({ yes }: { yes: boolean }) {
  return yes ? (
    <span className="inline-flex items-center gap-1 text-success">
      <Check className="size-4" aria-hidden="true" />
      <span className="sr-only">Autorisé</span>
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-text-subtle">
      <Minus className="size-4" aria-hidden="true" />
      <span className="sr-only">Non autorisé</span>
    </span>
  );
}

const permissionColumns: Column<PermissionRow>[] = [
  { key: "module", header: "Module", cell: (r) => r.module, className: "sm:whitespace-nowrap" },
  { key: "action", header: "Action", cell: (r) => r.action, className: "sm:min-w-[14rem]" },
  ...ROLES.map((role) => ({ key: role, header: ROLE_LABELS[role], cell: (r: PermissionRow) => <Allowed yes={r.roles.includes(role)} />, align: "right" as const })),
];

function Roles() {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-body text-text-muted">Qui peut faire quoi. Ces droits sont fixés par la plateforme et appliqués par le serveur ; l'écran ne fait que les afficher.</p>
      <DataTable caption="Droits par rôle" columns={permissionColumns} rows={PERMISSION_ROWS} rowKey={(r) => `${r.module}-${r.action}`} />
    </div>
  );
}

const TABS = [
  { value: "preferences", label: "Préférences" },
  { value: "securite", label: "Sécurité" },
  { value: "roles", label: "Rôles et droits" },
];

export default function SettingsPage() {
  const [tab, setTab] = useState("preferences");
  const content: Record<string, ReactNode> = { preferences: <Preferences />, securite: <Security />, roles: <Roles /> };
  return (
    <div className="flex flex-col gap-6">
      <header className="min-w-0">
        <h1 className="text-h1 text-text">Paramètres</h1>
        <p className="mt-1 text-body text-text-muted">Apparence, sécurité du compte et droits des rôles.</p>
      </header>
      <Tabs label="Sections des paramètres" value={tab} onValueChange={setTab} items={TABS.map((t) => ({ ...t, content: t.value === tab ? content[t.value] : null }))} />
    </div>
  );
}
