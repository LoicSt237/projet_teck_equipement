import { CheckCircle2, OctagonAlert } from "lucide-react";
import { contrast, formatRatio, themes, toCss, toHex, type ThemeName } from "../../design/tokens";
import { Badge } from "../../components/ui/Badge";
import { DataTable } from "../../components/ui/Table";

interface TokenDef {
  name: string;
  role: string;
  /** [premier plan, arrière-plan] : la paire dont on mesure le contraste. Absent = simple surface ou séparateur. */
  pair?: [string, string];
  /** Seuil WCAG : 4,5 pour le texte, 3 pour les éléments d'interface. */
  min?: number;
}

const TEXT = 4.5;
const UI = 3;

const TOKENS: TokenDef[] = [
  { name: "background", role: "Fond de page" },
  { name: "surface", role: "Cartes et panneaux" },
  { name: "surface-raised", role: "Modales et menus" },
  { name: "surface-sunken", role: "Champs et zones en creux" },
  { name: "border", role: "Séparateurs décoratifs" },
  { name: "border-strong", role: "Contour des champs et contrôles", pair: ["border-strong", "surface-sunken"], min: UI },
  { name: "text", role: "Texte principal", pair: ["text", "surface"], min: TEXT },
  { name: "text-muted", role: "Texte secondaire", pair: ["text-muted", "surface"], min: TEXT },
  { name: "text-subtle", role: "Aides et métadonnées", pair: ["text-subtle", "surface"], min: TEXT },
  { name: "primary", role: "Fond du bouton principal", pair: ["primary", "surface"], min: UI },
  { name: "on-primary", role: "Texte sur le bouton principal", pair: ["on-primary", "primary"], min: TEXT },
  { name: "primary-hover", role: "Bouton principal au survol (texte blanc)", pair: ["on-primary", "primary-hover"], min: TEXT },
  { name: "primary-text", role: "Liens et éléments actifs", pair: ["primary-text", "surface"], min: TEXT },
  { name: "accent", role: "Accent discret", pair: ["accent", "surface"], min: TEXT },
  { name: "success", role: "Statut positif", pair: ["success", "surface"], min: TEXT },
  { name: "warning", role: "Statut d'attention", pair: ["warning", "surface"], min: TEXT },
  { name: "danger", role: "Erreur et suppression", pair: ["danger", "surface"], min: TEXT },
  { name: "info", role: "Information", pair: ["info", "surface"], min: TEXT },
  { name: "focus-ring", role: "Anneau de focus clavier", pair: ["focus-ring", "background"], min: UI },
  ...[1, 2, 3, 4, 5].map((n) => ({
    name: `chart-${n}`,
    role: `Série de graphique ${n}`,
    pair: [`chart-${n}`, "surface"] as [string, string],
    min: UI,
  })),
];

function ThemeCell({ token, theme }: { token: TokenDef; theme: ThemeName }) {
  const palette = themes[theme];
  const color = palette[token.name];
  const ratio = token.pair ? contrast(palette[token.pair[0]], palette[token.pair[1]]) : null;
  const ok = ratio !== null && token.min !== undefined && ratio >= token.min;
  return (
    <span className="flex flex-wrap items-center gap-2 max-sm:justify-end">
      <span
        aria-hidden="true"
        className="size-6 shrink-0 rounded-sm border border-border-strong"
        style={{ backgroundColor: toCss(color) }}
      />
      <span className="font-mono text-label-mono text-text">{toHex(color)}</span>
      {ratio !== null && (
        <Badge tone={ok ? "success" : "danger"} icon={ok ? CheckCircle2 : OctagonAlert}>
          {ok ? `${formatRatio(ratio)} · ${token.min === TEXT ? "AA" : "UI"}` : `${formatRatio(ratio)} · insuffisant`}
        </Badge>
      )}
    </span>
  );
}

/**
 * Tous les jetons de couleur, avec leur rôle, leur valeur et leur contraste mesuré, en clair ET en sombre.
 * Lit src/styles/tokens.css : un jeton modifié apparaît ici sans autre édition.
 */
export function TokenTable() {
  return (
    <DataTable
      caption="Jetons de couleur : valeurs et contrastes dans les thèmes clair et sombre"
      rows={TOKENS}
      rowKey={(t) => t.name}
      columns={[
        { key: "name", header: "Jeton", cell: (t) => <span className="font-mono text-label-mono">{t.name}</span> },
        { key: "role", header: "Rôle", cell: (t) => t.role },
        { key: "light", header: "Clair", cell: (t) => <ThemeCell token={t} theme="light" /> },
        { key: "dark", header: "Sombre", cell: (t) => <ThemeCell token={t} theme="dark" /> },
      ]}
    />
  );
}
