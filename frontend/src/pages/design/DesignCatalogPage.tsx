import { useState, type ReactNode } from "react";
import { Ellipsis, Plus, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { CatalogGroup, CatalogNav, CatalogSection, CompareContext, type CatalogGroupDef, type CatalogSectionDef } from "./CatalogLayout";
import { TokenTable } from "./TokenTable";
import { BarList } from "../../components/charts/BarList";
import { DonutChart } from "../../components/charts/DonutChart";
import { TrendChart } from "../../components/charts/TrendChart";
import { ThemeToggle } from "../../components/layout/ThemeToggle";
import { Badge, StatusBadge, statusLabel, type EquipmentStatus } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Checkbox } from "../../components/ui/Checkbox";
import { Input } from "../../components/ui/Input";
import { Menu } from "../../components/ui/Menu";
import { Drawer, Modal } from "../../components/ui/Overlay";
import { Pagination } from "../../components/ui/Pagination";
import { Select } from "../../components/ui/Select";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { Switch } from "../../components/ui/Switch";
import { DataTable } from "../../components/ui/Table";
import { Tabs } from "../../components/ui/Tabs";
import { useToast } from "../../components/ui/Toast";
import { Tooltip } from "../../components/ui/Tooltip";

const TYPE_SCALE: Array<{ name: string; className: string; sample: string; usage: string }> = [
  { name: "display", className: "text-display", sample: "Parc informatique", usage: "Rare : titre d'accueil" },
  { name: "h1", className: "text-h1", sample: "Titre de page", usage: "Un par écran" },
  { name: "h2", className: "text-h2", sample: "Titre de section", usage: "Grandes parties d'un écran" },
  { name: "h3", className: "text-h3", sample: "Titre de carte", usage: "Cartes, sous-sections" },
  { name: "body-lg", className: "text-body-lg", sample: "Texte d'introduction un peu plus grand.", usage: "Chapeau, résumé" },
  { name: "body", className: "text-body", sample: "Texte courant de l'interface, lisible sur mobile.", usage: "Texte courant" },
  { name: "caption", className: "text-caption", sample: "Légende, aide et métadonnées", usage: "Aides, métadonnées, en-têtes de tableau" },
  { name: "identifier", className: "font-mono text-identifier", sample: "SN-2026-00418", usage: "Numéro de série, code d'inventaire" },
  {
    name: "identifier-lg",
    className: "font-mono text-identifier-lg",
    sample: "SN-2026-00418",
    usage: "L'identifiant comme titre d'une fiche",
  },
  { name: "label-mono", className: "font-mono text-label-mono", sample: "INV-0418", usage: "Étiquette technique courte" },
];

const RADII = { sm: "rounded-sm", md: "rounded-md", lg: "rounded-lg" } as const;
const SHADOWS = { sm: "shadow-sm", md: "shadow-md", lg: "shadow-lg" } as const;
const S = {
  couleurs: { id: "couleurs", title: "Couleurs", short: "Couleurs" },
  typographie: { id: "typographie", title: "Hiérarchie typographique", short: "Typographie" },
  espacement: { id: "espacement", title: "Espacement, rayons et élévations", short: "Espacement" },
  boutons: { id: "boutons", title: "Boutons", short: "Boutons" },
  champs: { id: "champs", title: "Champs de formulaire", short: "Champs" },
  badges: { id: "badges", title: "Badges de statut", short: "Badges" },
  tableau: { id: "tableau", title: "Tableau (cartes sur mobile) et pagination", short: "Tableau" },
  navigation: { id: "navigation", title: "Onglets, menu et infobulle", short: "Navigation" },
  retours: { id: "retours", title: "Modale, tiroir et notifications", short: "Retours" },
  etatsEcran: { id: "etats-ecran", title: "États d'écran : chargement, vide, erreur", short: "États d'écran" },
  graphiques: { id: "graphiques", title: "Graphiques", short: "Graphiques" },
} satisfies Record<string, CatalogSectionDef>;

/** Ordre de lecture du catalogue : d'abord les fondations (jetons), puis les composants qui les utilisent. */
export const CATALOG_GROUPS: CatalogGroupDef[] = [
  { id: "fondations", label: "Fondations", sections: [S.couleurs, S.typographie, S.espacement] },
  {
    id: "composants",
    label: "Composants",
    sections: [S.boutons, S.champs, S.badges, S.tableau, S.navigation, S.retours, S.etatsEcran, S.graphiques],
  },
];

const SPACING = [1, 2, 3, 4, 6, 8, 12, 16];
const STATUSES: EquipmentStatus[] = ["available", "assigned", "maintenance", "lost", "retired", "incomplete"];

/** Un composant dans ses états : nom de la variante, quand l'utiliser, puis la démonstration. */
function Variant({ label, usage, children }: { label: string; usage?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div>
        <span className="font-mono text-label-mono text-text">{label}</span>
        {usage && <p className="mt-1 text-caption text-text-muted">{usage}</p>}
      </div>
      {children}
    </div>
  );
}

/** Un état d'un composant : son nom en légende, puis le composant lui-même. */
function StateRow({ state, children }: { state: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="text-caption text-text-subtle">{state}</span>
      {children}
    </div>
  );
}

const BUTTON_VARIANTS = [
  { variant: "primary", label: "Ajouter", usage: "L'action attendue de l'écran, une seule à la fois (Ajouter, Affecter).", icon: Plus },
  {
    variant: "secondary",
    label: "Exporter",
    usage: "Une action courante qui n'est pas l'action principale (Exporter, Annuler).",
    icon: null,
  },
  { variant: "ghost", label: "Voir l'historique", usage: "Une action discrète, dans un tableau ou une barre d'outils.", icon: null },
  {
    variant: "danger",
    label: "Supprimer",
    usage: "Une action destructive. À faire précéder d'une confirmation qui nomme l'objet.",
    icon: Trash2,
  },
] as const;

export default function DesignCatalogPage() {
  const { notify } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tab, setTab] = useState("general");
  const [page, setPage] = useState(2);
  const [on, setOn] = useState(true);
  const [compare, setCompare] = useState(false);

  return (
    <CompareContext.Provider value={compare}>
      <div className="flex flex-col gap-8">
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <div className="min-w-0">
            <h1 className="text-h1 text-text">Catalogue de design</h1>
            <p className="mt-1 max-w-prose text-body text-text-muted">
              Jetons, composants et états d'EquipCore, à vérifier en clair et en sombre.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {/* Le sélecteur de thème de la barre haute est masqué sous 640 px : on le répète ici seulement pour le mobile. */}
            <ThemeToggle className="sm:hidden" />
            <Switch label="Clair et sombre côte à côte" checked={compare} onCheckedChange={setCompare} />
          </div>
        </header>

        <div className="2xl:grid 2xl:grid-cols-[13rem_minmax(0,1fr)] 2xl:gap-10">
          <CatalogNav groups={CATALOG_GROUPS} />
          <div className="flex min-w-0 flex-col gap-16 pt-8 2xl:pt-0">
            <CatalogGroup def={CATALOG_GROUPS[0]}>
              <CatalogSection def={S.couleurs}>
                <p className="max-w-prose text-body text-text-muted">
                  Valeurs lues dans tokens.css, avec le contraste mesuré de chaque paire texte/fond dans les deux thèmes.
                </p>
                <TokenTable />
              </CatalogSection>

              <CatalogSection def={S.typographie}>
                <p className="max-w-prose text-body text-text-muted">
                  Inter pour le texte, JetBrains Mono uniquement pour les identifiants du parc et le code. Les titres se distinguent par la
                  taille et par le poids (600).
                </p>
                <div className="flex flex-col gap-4">
                  {TYPE_SCALE.map((r) => (
                    <div key={r.name} className="flex flex-col gap-1 border-b border-border pb-4 sm:flex-row sm:items-baseline sm:gap-6">
                      <div className="shrink-0 sm:w-44">
                        <span className="font-mono text-label-mono text-text">{r.name}</span>
                        <p className="text-caption text-text-subtle">{r.usage}</p>
                      </div>
                      <span className={`${r.className} min-w-0 break-words text-text`}>{r.sample}</span>
                    </div>
                  ))}
                </div>
                <Card>
                  <h4 className="mb-4 text-h3 text-text">En situation : l'identifiant comme signature</h4>
                  <div className="flex flex-col gap-1">
                    <p className="font-mono text-identifier-lg text-text">SN-2026-00418</p>
                    <p className="text-h2 text-text">Portable Dell Latitude</p>
                    <p className="text-body text-text-muted">Informatique · affecté à Awa Diallo depuis le 12 mars 2026</p>
                  </div>
                </Card>
              </CatalogSection>

              <CatalogSection def={S.espacement}>
                <div className="grid gap-6 lg:grid-cols-3">
                  <Card>
                    <h4 className="mb-3 text-h3 text-text">Échelle de 4 px</h4>
                    <ul className="flex flex-col gap-2">
                      {SPACING.map((n) => (
                        <li key={n} className="flex items-center gap-3">
                          <span className="w-16 font-mono text-label-mono text-text-muted">{n * 4} px</span>
                          <span className="h-3 rounded-sm bg-primary" style={{ width: `${n * 4}px` }} />
                        </li>
                      ))}
                    </ul>
                  </Card>
                  <Card>
                    <h4 className="mb-3 text-h3 text-text">Rayons</h4>
                    <div className="flex gap-3">
                      {(["sm", "md", "lg"] as const).map((r) => (
                        <div key={r} className="flex flex-col items-center gap-2">
                          <span className={`size-14 border border-border-strong bg-surface-sunken ${RADII[r]}`} />
                          <span className="font-mono text-label-mono text-text-muted">{r}</span>
                        </div>
                      ))}
                    </div>
                  </Card>
                  <Card>
                    <h4 className="mb-3 text-h3 text-text">Élévations</h4>
                    <div className="flex gap-3">
                      {(["sm", "md", "lg"] as const).map((s) => (
                        <div key={s} className="flex flex-col items-center gap-2">
                          <span className={`size-14 rounded-md border border-border bg-surface-raised ${SHADOWS[s]}`} />
                          <span className="font-mono text-label-mono text-text-muted">{s}</span>
                        </div>
                      ))}
                    </div>
                  </Card>
                </div>
              </CatalogSection>
            </CatalogGroup>
            <CatalogGroup def={CATALOG_GROUPS[1]}>
              <CatalogSection def={S.boutons} compare>
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                  {BUTTON_VARIANTS.map(({ variant, label, usage, icon: Icon }) => {
                    const icon = Icon ? <Icon className="size-4" aria-hidden="true" /> : undefined;
                    return (
                      <Variant key={variant} label={variant} usage={usage}>
                        <div className="flex flex-col gap-4">
                          <StateRow state="Repos">
                            <Button variant={variant} leadingIcon={icon}>
                              {label}
                            </Button>
                          </StateRow>
                          <StateRow state="Désactivé">
                            <Button variant={variant} leadingIcon={icon} disabled>
                              {label}
                            </Button>
                          </StateRow>
                          <StateRow state="Chargement">
                            <Button variant={variant} leadingIcon={icon} loading>
                              {label}
                            </Button>
                          </StateRow>
                          <StateRow state="Compact">
                            <Button variant={variant} leadingIcon={icon} size="sm">
                              {label}
                            </Button>
                          </StateRow>
                        </div>
                      </Variant>
                    );
                  })}
                </div>
                <p className="max-w-prose text-caption text-text-muted">
                  Pour voir le survol, l'appui et le focus clavier, utilisez la souris puis la touche Tab. Sur écran tactile, il n'y a pas
                  de survol.
                </p>
              </CatalogSection>

              <CatalogSection def={S.champs} compare>
                <div className="grid gap-6 md:grid-cols-2">
                  <Input
                    label="Nom de l'équipement"
                    placeholder="Ex. Portable Dell Latitude"
                    hint="Visible dans le parc et sur l'étiquette."
                  />
                  <Input label="Numéro de série" required error="Saisissez le numéro de série inscrit sur l'équipement." />
                  <Input label="Code d'inventaire" disabled defaultValue="INV-2026-0418" hint="Généré automatiquement, non modifiable." />
                  <Select
                    label="Catégorie"
                    placeholder="Choisir une catégorie"
                    options={[
                      { value: "it", label: "Informatique" },
                      { value: "furniture", label: "Mobilier" },
                    ]}
                  />
                  <div className="flex flex-col gap-2">
                    <Checkbox label="Recevoir les alertes de maintenance" defaultChecked />
                    <Checkbox label="Recevoir les alertes par SMS (indisponible)" disabled />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Switch label="Affichage compact des tableaux" checked={on} onCheckedChange={setOn} />
                    <Switch label="Synchronisation automatique (indisponible)" checked={false} onCheckedChange={() => {}} disabled />
                  </div>
                </div>
              </CatalogSection>

              <CatalogSection def={S.badges} compare>
                <div className="flex flex-wrap gap-3">
                  {STATUSES.map((s) => (
                    <StatusBadge key={s} status={s} />
                  ))}
                  <Badge mono tone="neutral">
                    SN-0418
                  </Badge>
                </div>
              </CatalogSection>

              <CatalogSection def={S.tableau}>
                <p className="text-caption text-text-muted">
                  Le nom ouvre la fiche : au clavier, Tab puis Entrée ou Espace. Le département n'apparaît dans le tableau qu'à partir de
                  1280 px ; les cartes mobiles l'affichent toujours.
                </p>
                <DataTable
                  caption="Exemple d'équipements"
                  rowKey={(r) => r.serial}
                  onRowClick={(r) => notify({ title: `Fiche ouverte : ${r.name}` })}
                  rows={[
                    {
                      name: "Portable Dell Latitude",
                      serial: "SN-0418",
                      status: "available" as EquipmentStatus,
                      dept: "Informatique",
                      value: "850 000 FCFA",
                    },
                    {
                      name: "Écran HP 27 pouces",
                      serial: "SN-0419",
                      status: "assigned" as EquipmentStatus,
                      dept: "Comptabilité",
                      value: "210 000 FCFA",
                    },
                    {
                      name: "Serveur de stockage réseau en rack 19 pouces avec double alimentation redondante, salle technique du deuxième étage, bâtiment annexe",
                      serial: "SN-2026-00418-LONGUE-REFERENCE-INTERNE",
                      status: "maintenance" as EquipmentStatus,
                      dept: "Direction des systèmes d'information",
                      value: "12 400 000 FCFA",
                    },
                  ]}
                  columns={[
                    { key: "name", header: "Nom", cell: (r) => r.name },
                    { key: "serial", header: "Série", cell: (r) => r.serial, mono: true },
                    { key: "status", header: "Statut", cell: (r) => <StatusBadge status={r.status} /> },
                    { key: "dept", header: "Département", cell: (r) => r.dept, hideOnTablet: true },
                    { key: "value", header: "Valeur", cell: (r) => r.value, align: "right" },
                  ]}
                />
                <DataTable
                  caption="Exemple de tableau vide"
                  rowKey={(r: { serial: string }) => r.serial}
                  rows={[]}
                  columns={[{ key: "name", header: "Nom", cell: () => null }]}
                  emptyState={
                    <EmptyState
                      title="Aucun équipement dans le parc"
                      description="Ajoutez le premier équipement pour commencer le suivi."
                      action={<Button leadingIcon={<Plus className="size-4" aria-hidden="true" />}>Ajouter un équipement</Button>}
                    />
                  }
                />
                <Pagination page={page} pageCount={5} onPageChange={setPage} />
              </CatalogSection>

              <CatalogSection def={S.navigation}>
                <Tabs
                  label="Exemple d'onglets"
                  value={tab}
                  onValueChange={setTab}
                  items={[
                    {
                      value: "general",
                      label: "Général",
                      content: <p className="text-body text-text-muted">Nom, numéro de série, catégorie et département de l'équipement.</p>,
                    },
                    {
                      value: "histo",
                      label: "Historique",
                      content: <p className="text-body text-text-muted">Affectations passées, avec leurs dates de début et de retour.</p>,
                    },
                  ]}
                />
                <div className="flex items-center gap-4">
                  <Menu
                    triggerLabel="Actions pour Portable Dell Latitude"
                    trigger={<Ellipsis className="size-5" aria-hidden="true" />}
                    items={[
                      { label: "Modifier la fiche", onSelect: () => notify({ title: "Modification ouverte (simulation)" }) },
                      {
                        label: "Supprimer l'équipement",
                        onSelect: () => notify({ title: "Équipement supprimé (simulation)", tone: "danger" }),
                        danger: true,
                      },
                    ]}
                  />
                  <Tooltip content="Inscrit sur l'étiquette de l'équipement. Il est unique dans le parc.">
                    <Button variant="secondary" size="sm">
                      Numéro de série
                    </Button>
                  </Tooltip>
                  <p className="text-caption text-text-muted">L'infobulle s'affiche au survol, et au focus au clavier ou au toucher.</p>
                </div>
              </CatalogSection>

              <CatalogSection def={S.retours}>
                <div className="flex flex-wrap gap-3">
                  <Button variant="secondary" onClick={() => setModalOpen(true)}>
                    Ouvrir la modale de suppression
                  </Button>
                  <Button variant="secondary" onClick={() => setDrawerOpen(true)}>
                    Ouvrir le tiroir de filtres
                  </Button>
                  <Button variant="secondary" onClick={() => notify({ title: "Fiche enregistrée", tone: "success" })}>
                    Voir une notification de succès
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      notify({
                        title: "Enregistrement impossible",
                        description: "La fiche n'a pas été modifiée. Réessayez dans un instant.",
                        tone: "danger",
                        duration: 0,
                      })
                    }
                  >
                    Voir une notification d'erreur
                  </Button>
                </div>
                <Modal
                  open={modalOpen}
                  onClose={() => setModalOpen(false)}
                  title="Supprimer « Portable Dell Latitude » (SN-0418) ?"
                  description="La fiche est supprimée définitivement. L'historique des affectations reste consultable dans le journal d'audit."
                  footer={
                    <>
                      <Button variant="secondary" data-autofocus onClick={() => setModalOpen(false)}>
                        Annuler
                      </Button>
                      <Button variant="danger" onClick={() => setModalOpen(false)}>
                        Supprimer l'équipement
                      </Button>
                    </>
                  }
                />
                <Drawer
                  open={drawerOpen}
                  onClose={() => setDrawerOpen(false)}
                  title="Filtrer les équipements"
                  footer={
                    <>
                      <Button variant="ghost" onClick={() => setDrawerOpen(false)}>
                        Effacer les filtres
                      </Button>
                      <Button onClick={() => setDrawerOpen(false)}>Appliquer les filtres</Button>
                    </>
                  }
                >
                  <Select
                    label="Statut"
                    placeholder="Tous les statuts"
                    options={STATUSES.map((s) => ({ value: s, label: statusLabel(s) }))}
                  />
                </Drawer>
              </CatalogSection>

              <CatalogSection def={S.etatsEcran} compare>
        <p className="max-w-prose text-body text-text-muted">
          Chaque écran peut afficher un état forcé en ajoutant <span className="font-mono text-label-mono text-text">?etat=</span> à son
          adresse. Essayez-le sur la liste des équipements :{" "}
          <Link className="font-medium text-primary-text underline-offset-4 hover:underline" to="/equipements?etat=vide">
            vide
          </Link>
          ,{" "}
          <Link className="font-medium text-primary-text underline-offset-4 hover:underline" to="/equipements?etat=chargement">
            chargement
          </Link>{" "}
          ou{" "}
          <Link className="font-medium text-primary-text underline-offset-4 hover:underline" to="/equipements?etat=erreur">
            erreur
          </Link>
          .
        </p>
                <div className="grid gap-6 md:grid-cols-2">
                  <Card>
                    <LoadingRegion label="Chargement des équipements">
                      <div className="flex flex-col gap-3">
                        <Skeleton className="h-5 w-2/3" />
                        <Skeleton className="h-4 w-full" />
                        <Skeleton className="h-4 w-5/6" />
                      </div>
                    </LoadingRegion>
                  </Card>
                  <Card padded={false}>
                    <EmptyState
                      title="Aucun équipement dans le parc"
                      description="Ajoutez le premier équipement pour commencer le suivi."
                      action={<Button leadingIcon={<Plus className="size-4" aria-hidden="true" />}>Ajouter un équipement</Button>}
                    />
                  </Card>
                  <Card padded={false}>
                    <EmptyState
                      title="Aucun résultat"
                      description="Aucun équipement ne correspond à « portable ». Modifiez la recherche ou effacez les filtres."
                      action={<Button variant="secondary">Effacer les filtres</Button>}
                    />
                  </Card>
                  <Card padded={false}>
                    <ErrorState onRetry={() => notify({ title: "Nouvelle tentative…" })} />
                  </Card>
                </div>
              </CatalogSection>

              <CatalogSection def={S.graphiques} compare>
                <div className="grid gap-6 lg:grid-cols-3">
                  <Card>
                    <h4 className="mb-4 text-h3 text-text">Par catégorie</h4>
                    <BarList
                      data={[
                        { label: "Informatique", value: 128 },
                        { label: "Mobilier", value: 64 },
                        { label: "Réseau", value: 37 },
                      ]}
                    />
                  </Card>
                  <Card>
                    <h4 className="mb-4 text-h3 text-text">Par statut</h4>
                    <DonutChart
                      centerLabel="équipements"
                      data={[
                        { label: "Disponible", value: 120 },
                        { label: "Affecté", value: 85 },
                        { label: "En maintenance", value: 24 },
                      ]}
                    />
                  </Card>
                  <Card>
                    <h4 className="mb-4 text-h3 text-text">Affectations par mois</h4>
                    <TrendChart
                      title="Affectations par mois"
                      data={[
                        { label: "Jan", value: 12 },
                        { label: "Fév", value: 19 },
                        { label: "Mar", value: 15 },
                        { label: "Avr", value: 27 },
                        { label: "Mai", value: 22 },
                      ]}
                    />
                  </Card>
                </div>
              </CatalogSection>
            </CatalogGroup>
          </div>
        </div>
      </div>
    </CompareContext.Provider>
  );
}
