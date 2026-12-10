import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { Brand } from "../../components/layout/Brand";
import { ThemeToggle } from "../../components/layout/ThemeToggle";
import { StatusBadge } from "../../components/ui/Badge";
import { buttonClasses } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { ASSIGNEE_TYPE_LABELS, EQUIPMENT_CONDITION_LABELS, toBadgeStatus } from "../../data/labels";
import { usePublicSheet } from "../../data/providers";
import { formatDate } from "../../lib/format";
import { useApi, useOptionalSession } from "../../session/SessionProvider";
import { loginPathFor } from "../../session/access";

const NOT_SET = <span className="text-text-subtle">Non renseigné</span>;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5">
      <dt className="text-body text-text-muted">{label}</dt>
      <dd className="ml-auto min-w-0 text-right text-body text-text [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

const date = (iso: string | null) => (iso ? formatDate(iso) : NOT_SET);

/**
 * Fiche ouverte en scannant l'étiquette d'un équipement. Accessible SANS connexion : elle n'affiche que les champs de la fiche
 * publique de l'API (jamais prix, fournisseur, notes ni historique). Un utilisateur connecté trouve en plus le lien vers la fiche
 * complète. Un identifiant inconnu ou mal formé donne le même message : rien ne se devine.
 */
export default function PublicEquipmentPage() {
  const { id = "" } = useParams();
  const sheet = usePublicSheet(id);
  const api = useApi();
  const session = useOptionalSession();
  const connected = api === null || session?.status === "authenticated";
  const fullSheet = `/equipements/${id}`;

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="flex items-center justify-between gap-4 px-page py-4">
        <Brand />
        <ThemeToggle />
      </header>
      <main className="flex flex-1 items-start justify-center px-page pb-10 pt-2">
        <div className="page-enter w-full max-w-lg">
          {sheet.status === "loading" && (
            <LoadingRegion label="Chargement de la fiche">
              <Card>
                <Skeleton className="h-7 w-2/3" />
                <Skeleton className="mt-3 h-4 w-1/3" />
                <Skeleton className="mt-6 h-40 w-full" />
              </Card>
            </LoadingRegion>
          )}

          {sheet.status === "error" &&
            (sheet.error?.status === 404 || sheet.error?.status === 400 ? (
              <Card padded={false}>
                <EmptyState
                  headingLevel={1}
                  title="Fiche introuvable"
                  description="Cet équipement n'existe pas ou l'étiquette est périmée."
                  action={
                    <Link to="/" className={buttonClasses("secondary", "md")}>
                      Aller à l'accueil
                    </Link>
                  }
                />
              </Card>
            ) : (
              <Card padded={false}>
                <ErrorState title="La fiche n'a pas pu être chargée" onRetry={sheet.reload} />
              </Card>
            ))}

          {sheet.data && (
            <Card>
              <p className="font-mono text-label-mono text-text-muted">{sheet.data.inventoryNumber}</p>
              <h1 className="mt-1 text-h1 text-text [overflow-wrap:anywhere]">{sheet.data.name}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <StatusBadge status={toBadgeStatus(sheet.data.status)} />
                <span className="text-body text-text-muted">{sheet.data.category}</span>
              </div>
              {sheet.data.imageUrl && <img src={sheet.data.imageUrl} alt={`Photo de ${sheet.data.name}`} className="mt-4 max-h-56 w-full rounded-md object-contain" />}

              <dl className="mt-4 divide-y divide-border border-t border-border">
                <Row label="Détenteur actuel">
                  {sheet.data.assignee ? (
                    <>
                      {sheet.data.assignee.name ?? NOT_SET}
                      <span className="block text-caption text-text-muted">{ASSIGNEE_TYPE_LABELS[sheet.data.assignee.type]}</span>
                    </>
                  ) : (
                    "Personne (non affecté)"
                  )}
                </Row>
                <Row label="Localisation">{sheet.data.location ?? NOT_SET}</Row>
                <Row label="État">{EQUIPMENT_CONDITION_LABELS[sheet.data.condition]}</Row>
                <Row label="Marque">{sheet.data.brand ?? NOT_SET}</Row>
                <Row label="Modèle">{sheet.data.model ?? NOT_SET}</Row>
                <Row label="Numéro de série">
                  <span className="font-mono text-label-mono">{sheet.data.serialNumber}</span>
                </Row>
                <Row label="Code-barres">{sheet.data.barcode ?? NOT_SET}</Row>
                <Row label="Mise en service">{date(sheet.data.commissionedAt)}</Row>
                {sheet.data.decommissionedAt && <Row label="Mise hors service">{formatDate(sheet.data.decommissionedAt)}</Row>}
                <Row label="Fin de garantie">{date(sheet.data.warrantyEndDate)}</Row>
              </dl>

              <div className="mt-5 border-t border-border pt-4">
                {connected ? (
                  <Link to={fullSheet} className={buttonClasses("primary", "md")}>
                    Ouvrir la fiche complète
                  </Link>
                ) : (
                  <p className="text-body text-text-muted">
                    Les informations d'achat et l'historique sont réservés aux membres de l'organisation.{" "}
                    <Link to={loginPathFor({ pathname: fullSheet, search: "" })} className="font-medium text-primary-text underline underline-offset-2">
                      Se connecter
                    </Link>
                  </p>
                )}
              </div>
            </Card>
          )}
        </div>
      </main>
    </div>
  );
}
