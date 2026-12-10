import { useState, type ReactNode } from "react";
import { Archive, ArrowLeftRight, Ellipsis, FileDown, MapPin, Package, Pencil, Play, Rocket, ShoppingCart, Trash2, UserPlus, Undo2, Wrench } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Badge, StatusBadge } from "../../components/ui/Badge";
import { Breadcrumb } from "../../components/ui/Breadcrumb";
import { Button, buttonClasses } from "../../components/ui/Button";
import { Card, CardHeader } from "../../components/ui/Card";
import { Menu, type MenuItem } from "../../components/ui/Menu";
import { LoadingRegion, Skeleton } from "../../components/ui/Skeleton";
import { EmptyState, ErrorState } from "../../components/ui/States";
import { DataTable, type Column } from "../../components/ui/Table";
import { Tabs } from "../../components/ui/Tabs";
import { useToast } from "../../components/ui/Toast";
import { ASSIGNEE_TYPE_SINGULAR, ASSIGNMENT_STATUS_LABELS, EQUIPMENT_CONDITION_LABELS, RETURN_CONDITION_LABELS, toBadgeStatus } from "../../data/labels";
import { useAssignments, useEquipment, useNow } from "../../data/providers";
import type { Assignment, Equipment } from "../../data/types";
import { formatDate, formatFcfa, formatRelative, pluralize } from "../../lib/format";
import { useSimulated } from "../../api/useSimulated";
import { QrCode, qrPngBlob } from "../../components/QrCode";
import { saveBlob } from "../../lib/download";
import { equipmentQrUrl } from "../../lib/qr";
import { useCan } from "../../session/useCan";
import { useSheetPdf } from "./useSheetPdf";
import { EquipmentDeleteFlow } from "./EquipmentDeleteFlow";
import { useEquipmentActions } from "./equipmentActions";
import { EquipmentThumb } from "./EquipmentThumb";
import { buildLifecycle, warrantyInfo, type LifecycleKind } from "./lifecycle";

const EVENT_ICONS: Record<LifecycleKind, typeof Package> = {
  registered: Package,
  purchased: ShoppingCart,
  commissioned: Rocket,
  assigned: UserPlus,
  returned: Undo2,
  transferred: ArrowLeftRight,
  decommissioned: Archive,
};

const NOT_SET = <span className="text-text-subtle">Non renseigné</span>;

// ------------------------------------------------------------------------------------------------ Blocs de la fiche

function Spec({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-border py-2.5 last:border-b-0">
      <dt className="shrink-0 text-body text-text-muted">{label}</dt>
      <dd className="ml-auto min-w-0 max-w-full text-right text-body text-text [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function Specifications({ equipment: e }: { equipment: Equipment }) {
  const date = (iso: string | null) => (iso ? formatDate(iso) : NOT_SET);
  return (
    <Card>
      <CardHeader title="Caractéristiques" />
      <dl>
        <Spec label="Numéro de série">
          <span className="font-mono text-identifier">{e.serialNumber}</span>
        </Spec>
        <Spec label="Marque">{e.brand ?? NOT_SET}</Spec>
        <Spec label="Modèle">{e.model ?? NOT_SET}</Spec>
        <Spec label="Code-barres">{e.barcode ? <span className="font-mono text-identifier">{e.barcode}</span> : NOT_SET}</Spec>
        <Spec label="Catégorie">{e.category.name}</Spec>
        <Spec label="Fournisseur">{e.supplier?.name ?? NOT_SET}</Spec>
        <Spec label="Emplacement">{e.location ?? NOT_SET}</Spec>
        <Spec label="État">{EQUIPMENT_CONDITION_LABELS[e.condition]}</Spec>
        <Spec label="Date d'achat">{date(e.purchaseDate)}</Spec>
        <Spec label="Prix d'achat">{e.purchasePrice !== null ? <span className="tabular-nums">{formatFcfa(e.purchasePrice)}</span> : NOT_SET}</Spec>
        <Spec label="Mise en service">{date(e.commissionedAt)}</Spec>
        {e.decommissionedAt && <Spec label="Mise hors service">{formatDate(e.decommissionedAt)}</Spec>}
      </dl>
    </Card>
  );
}

function PhotoAndLabel({ equipment }: { equipment: Equipment }) {
  const { notify } = useToast();
  const navigate = useNavigate();
  const canLabel = useCan()("equipment:write");
  const [downloading, setDownloading] = useState(false);
  // Le QR code encode l'adresse de la fiche publique (`/e/<id>`) : accessible sans connexion, c'est ce que mène à ouvrir l'étiquette collée sur l'équipement.
  const qrUrl = equipmentQrUrl(window.location.origin, equipment.id);
  async function downloadQr() {
    setDownloading(true);
    try {
      saveBlob(await qrPngBlob(qrUrl), `${equipment.inventoryNumber}.png`);
    } catch {
      notify({ title: "Le QR code n'a pas pu être enregistré", tone: "danger" });
    } finally {
      setDownloading(false);
    }
  }
  return (
    <Card>
      <div className="flex items-center gap-4">
        <EquipmentThumb equipment={equipment} size="lg" />
        <p className="text-body text-text-muted">{equipment.imageUrl ? "Photo de l'équipement" : "Aucune photo pour cet équipement."}</p>
      </div>
      <div className="mt-5 border-t border-border pt-4">
        <h3 className="text-h3 text-text">Étiquette et fiche publique</h3>
        <p className="mt-1 text-body text-text-muted">
          Quiconque scanne le QR code voit le nom, la catégorie, le numéro de série et le détenteur actuel, sans se connecter.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <div className="overflow-hidden rounded-md border border-border">
            <QrCode value={qrUrl} size={144} label={`QR code de ${equipment.inventoryNumber}`} />
          </div>
          <div className="min-w-0">
            <p className="font-mono text-label-mono text-text">{equipment.inventoryNumber}</p>
            <p className="mt-1 break-all font-mono text-caption text-text-muted">{qrUrl}</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-3">
          <Button variant="secondary" size="sm" loading={downloading} onClick={() => void downloadQr()}>
            Télécharger le QR (PNG)
          </Button>
          {canLabel && (
            <Button variant="secondary" size="sm" onClick={() => navigate(`/etiquettes?ids=${equipment.id}`)}>
              Imprimer l'étiquette
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void navigator.clipboard?.writeText(qrUrl)?.catch(() => undefined);
              notify({ title: "Lien de la fiche publique copié", tone: "success" });
            }}
          >
            Copier le lien
          </Button>
        </div>
      </div>
    </Card>
  );
}

function SituationCard({ equipment, active, now, loading }: { equipment: Equipment; active: Assignment | undefined; now: number; loading: boolean }) {
  const overdue = active?.expectedReturnAt ? Date.parse(active.expectedReturnAt) < now : false;
  let body: ReactNode;
  if (equipment.status === "ASSIGNED") {
    body = loading ? (
      <Skeleton className="h-5 w-2/3" />
    ) : active ? (
      <div className="flex flex-col gap-1">
        <p className="text-body-lg font-semibold text-text">
          {active.assigneeName ?? "Bénéficiaire supprimé"} <span className="text-body font-normal text-text-muted">({ASSIGNEE_TYPE_SINGULAR[active.assigneeType].toLowerCase()})</span>
        </p>
        <p className="text-body text-text-muted">
          Depuis le <time dateTime={active.assignedAt}>{formatDate(active.assignedAt)}</time>
          {active.expectedReturnAt ? (
            <>
              {" · "}retour prévu <time dateTime={active.expectedReturnAt}>{formatRelative(active.expectedReturnAt, now)}</time>
            </>
          ) : (
            " · aucun retour prévu"
          )}
        </p>
        {overdue && (
          <div>
            <Badge tone="danger">Retour en retard</Badge>
          </div>
        )}
      </div>
    ) : (
      <p className="text-body text-text-muted">Détenteur indisponible.</p>
    );
  } else if (equipment.status === "AVAILABLE") body = <p className="text-body text-text-muted">Disponible : cet équipement peut être affecté.</p>;
  else if (equipment.status === "IN_MAINTENANCE") body = <p className="text-body text-text-muted">En maintenance : indisponible pour une affectation.</p>;
  else if (equipment.status === "A_COMPLETER") body = <p className="text-body text-text-muted">Numéro de série provisoire : complétez la fiche avant de l'affecter.</p>;
  else body = <p className="text-body text-text-muted">Retiré du parc{equipment.decommissionedAt ? ` le ${formatDate(equipment.decommissionedAt)}` : ""}.</p>;

  return (
    <Card>
      <CardHeader title="Situation actuelle" />
      {body}
    </Card>
  );
}

function WarrantyCard({ equipment, now }: { equipment: Equipment; now: number }) {
  const w = warrantyInfo(equipment, now);
  const percent = w.elapsed === null ? null : Math.round(w.elapsed * 100);
  let message: ReactNode;
  if (w.state === "none") message = "Aucune garantie renseignée.";
  else if (w.state === "expired") message = `Garantie expirée depuis ${pluralize(Math.abs(w.daysLeft!), "jour")} (le ${formatDate(equipment.warrantyEndDate!)}).`;
  else message = `${w.state === "soon" ? "Expire bientôt : " : "Garantie en cours : "}jusqu'au ${formatDate(equipment.warrantyEndDate!)}, dans ${pluralize(w.daysLeft!, "jour")}.`;

  return (
    <Card>
      <CardHeader title="Garantie" />
      <div className="flex flex-col gap-3">
        <p className="flex flex-wrap items-center gap-2 text-body text-text">
          {w.state === "expired" && <Badge tone="danger">Expirée</Badge>}
          {w.state === "soon" && <Badge tone="warning">Bientôt</Badge>}
          {w.state === "active" && <Badge tone="success">En cours</Badge>}
          <span>{message}</span>
        </p>
        {percent !== null && (
          <div className="flex flex-col gap-1">
            <div
              role="meter"
              aria-label="Part de la garantie écoulée"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              aria-valuetext={`${percent} % de la garantie écoulée`}
              className="h-2 overflow-hidden rounded-full bg-surface-sunken"
            >
              <div className={`h-full rounded-full ${w.state === "expired" ? "bg-danger" : w.state === "soon" ? "bg-warning" : "bg-success"}`} style={{ width: `${percent}%` }} />
            </div>
            <p className="text-caption tabular-nums text-text-muted">{percent} % écoulé depuis l'achat</p>
          </div>
        )}
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------------------------------------ Historique

function Timeline({ equipment, assignments }: { equipment: Equipment; assignments: Assignment[] }) {
  const events = buildLifecycle(equipment, assignments);
  return (
    <ol className="relative flex flex-col gap-5 before:absolute before:bottom-2 before:left-[1.125rem] before:top-2 before:w-px before:bg-border">
      {events.map((event) => {
        const Icon = EVENT_ICONS[event.kind];
        return (
          <li key={event.id} className="relative flex gap-4">
            <span className="relative z-10 flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-text-muted">
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 pt-1">
              <p className="text-body font-medium text-text">{event.title}</p>
              <p className="text-caption text-text-muted">
                <time dateTime={event.at}>{formatDate(event.at)}</time>
              </p>
              {event.detail && <p className="mt-1 text-body text-text-muted">{event.detail}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const STATUS_TONE = { ACTIVE: "info", RETURNED: "neutral", TRANSFERRED: "neutral" } as const;

const assignmentColumns: Column<Assignment>[] = [
  {
    key: "who",
    header: "Bénéficiaire",
    cell: (a) => (
      <span className="flex flex-col">
        <span>{a.assigneeName ?? "Bénéficiaire supprimé"}</span>
        <span className="text-caption font-normal text-text-muted">{ASSIGNEE_TYPE_SINGULAR[a.assigneeType]}</span>
      </span>
    ),
  },
  { key: "from", header: "Début", cell: (a) => <time dateTime={a.assignedAt}>{formatDate(a.assignedAt)}</time> },
  { key: "to", header: "Fin", cell: (a) => (a.endedAt ? <time dateTime={a.endedAt}>{formatDate(a.endedAt)}</time> : "—") },
  { key: "status", header: "Statut", cell: (a) => <Badge tone={STATUS_TONE[a.status]}>{ASSIGNMENT_STATUS_LABELS[a.status]}</Badge> },
  {
    key: "return",
    header: "Retour",
    hideOnTablet: true,
    cell: (a) => (a.returnRecord ? [RETURN_CONDITION_LABELS[a.returnRecord.condition], a.returnRecord.notes].filter(Boolean).join(" · ") : "—"),
  },
];

// ------------------------------------------------------------------------------------------------ Squelette

function DetailSkeleton() {
  return (
    <LoadingRegion label="Chargement de la fiche de l'équipement">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-9 w-2/3" />
          <Skeleton className="h-6 w-40" />
        </div>
        <div className="grid gap-6 xl:grid-cols-3">
          <div className="flex flex-col gap-6 xl:col-span-2">
            {[0, 1, 2].map((i) => (
              <Card key={i}>
                <Skeleton className="mb-4 h-5 w-1/3" />
                <Skeleton className="h-4 w-full" />
              </Card>
            ))}
          </div>
          <Card>
            <Skeleton className="mb-4 h-5 w-1/2" />
            <div className="flex flex-col gap-3">
              {Array.from({ length: 7 }, (_, i) => (
                <Skeleton key={i} className="h-4 w-full" />
              ))}
            </div>
          </Card>
        </div>
      </div>
    </LoadingRegion>
  );
}

// ------------------------------------------------------------------------------------------------ Page

type Confirm = "delete" | null;

export default function EquipmentDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();
  const now = useNow();
  const sim = useSimulated();
  const actions = useEquipmentActions();
  const pdf = useSheetPdf();
  const can = useCan();
  const equipment = useEquipment(id);
  const assignments = useAssignments({ equipmentId: id, limit: 100 });
  const [tab, setTab] = useState("historique");
  const [confirm, setConfirm] = useState<Confirm>(null);

  if (equipment.status === "loading") return <DetailSkeleton />;

  if (equipment.status === "error") {
    // Introuvable : équipement absent (404) ou identifiant mal formé dans le lien (400).
    const notFound = equipment.error?.code === "EQUIPMENT_NOT_FOUND" || equipment.error?.status === 404 || equipment.error?.status === 400;
    return (
      <Card padded={false}>
        {notFound ? (
          <EmptyState
            title="Équipement introuvable"
            description="Cet équipement n'existe plus ou le lien est incorrect."
            action={
              <Link to="/equipements" className={buttonClasses("primary", "md")}>
                Retour à la liste des équipements
              </Link>
            }
          />
        ) : (
          <ErrorState title="La fiche n'a pas pu être chargée" onRetry={equipment.reload} />
        )}
      </Card>
    );
  }

  const e = equipment.data!;
  const history = assignments.data?.items ?? [];
  const active = history.find((a) => a.status === "ACTIVE");
  const hasHistory = history.length > 0;
  const canWrite = can("equipment:write");
  const canAssign = can("assignment:write");

  // Actions : celles que le statut permet, comme le backend (affecter seulement si disponible, retourner seulement si affecté…).
  const goAssignments = (state: object) => navigate("/affectations", { state });
  async function changeStatus(status: "IN_MAINTENANCE" | "AVAILABLE", label: string) {
    const result = await actions.changeStatus.run(e, status);
    if (result.ok) notify({ title: sim(`Statut modifié : ${label}`), tone: "info" });
    else if (result.error.code === "EQUIPMENT_ASSIGNED") notify({ title: "Statut inchangé", description: "Un équipement affecté change de statut par un retour ou un transfert.", tone: "danger" });
    else if (result.error.status === 403) notify({ title: "Action non autorisée", description: "Votre rôle ne permet pas cette opération.", tone: "danger" });
    else notify({ title: "Le statut n'a pas pu être modifié", description: "Réessayez dans un instant.", tone: "danger" });
  }
  const menu: MenuItem[] = [
    { label: "Modifier la fiche", icon: <Pencil className="size-4" aria-hidden="true" />, onSelect: () => navigate(`/equipements/${e.id}/modifier`) },
    ...(e.status === "AVAILABLE"
      ? [{ label: "Mettre en maintenance", icon: <Wrench className="size-4" aria-hidden="true" />, onSelect: () => void changeStatus("IN_MAINTENANCE", "En maintenance") }]
      : []),
    { label: e.status === "RETIRED" ? "Supprimer…" : hasHistory ? "Retirer du parc…" : "Supprimer…", icon: <Trash2 className="size-4" aria-hidden="true" />, danger: true, onSelect: () => setConfirm("delete") },
  ];


  return (
    <div className="flex flex-col gap-6">
      <Breadcrumb items={[{ label: "Équipements", to: "/equipements" }, { label: e.category.name, to: `/equipements?categorie=${e.categoryId}` }, { label: e.serialNumber }]} />

      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="font-mono text-label-mono text-text-muted">{e.inventoryNumber}</p>
          <p className="break-all font-mono text-identifier-lg text-text">{e.serialNumber}</p>
          <h1 className="text-h1 text-text">{e.name}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <StatusBadge status={toBadgeStatus(e.status)} />
            {e.condition === "NON_FONCTIONNEL" && <Badge tone="danger">Non fonctionnel</Badge>}
            {e.location && (
              <span className="inline-flex items-center gap-1.5 text-body text-text-muted">
                <MapPin className="size-4 shrink-0" aria-hidden="true" />
                {e.location}
              </span>
            )}
          </div>
        </div>
        {/* Lecture seule (auditeur, employé) : ni affectation ni modification, l'API les refuserait. */}
        <div className="flex flex-wrap items-center gap-3">
          {canAssign && e.status === "AVAILABLE" && <Button onClick={() => goAssignments({ equipmentIds: [e.id] })}>Affecter</Button>}
          {canAssign && e.status === "ASSIGNED" && (
            <>
              <Button onClick={() => goAssignments({ equipmentId: e.id, action: "return" })}>Retourner</Button>
              <Button variant="secondary" onClick={() => goAssignments({ equipmentId: e.id, action: "transfer" })}>
                Transférer
              </Button>
            </>
          )}
          {canWrite && e.status === "IN_MAINTENANCE" && (
            <Button leadingIcon={<Play className="size-4" aria-hidden="true" />} loading={actions.changeStatus.pending} onClick={() => void changeStatus("AVAILABLE", "Disponible")}>
              Remettre en service
            </Button>
          )}
          {canWrite && e.status === "A_COMPLETER" && (
            <Link to={`/equipements/${e.id}/modifier`} className={buttonClasses("primary", "md")}>
              Compléter la fiche
            </Link>
          )}
          <Button variant="secondary" leadingIcon={<FileDown className="size-4" aria-hidden="true" />} loading={pdf.pending} onClick={() => void pdf.run([e])}>
            Télécharger la fiche en PDF
          </Button>
          {canWrite && <Menu triggerLabel={`Autres actions pour ${e.name}`} trigger={<Ellipsis className="size-5" aria-hidden="true" />} items={menu} />}
        </div>
      </header>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 xl:col-span-2">
          <SituationCard equipment={e} active={active} now={now} loading={assignments.status === "loading"} />
          <WarrantyCard equipment={e} now={now} />
          {e.notes && (
            <Card>
              <CardHeader title="Notes" />
              <p className="max-w-prose whitespace-pre-line break-words text-body text-text-muted">{e.notes}</p>
            </Card>
          )}
          <Card>
            <Tabs
              label="Historique de l'équipement"
              value={tab}
              onValueChange={setTab}
              items={[
                {
                  value: "historique",
                  label: "Cycle de vie",
                  content:
                    assignments.status === "loading" ? (
                      <Skeleton className="h-24 w-full" />
                    ) : assignments.status === "error" ? (
                      <ErrorState title="L'historique n'a pas pu être chargé" onRetry={assignments.reload} />
                    ) : (
                      <Timeline equipment={e} assignments={history} />
                    ),
                },
                {
                  value: "affectations",
                  label: assignments.status === "ready" ? `Affectations (${history.length})` : "Affectations",
                  content:
                    assignments.status === "loading" ? (
                      <Skeleton className="h-24 w-full" />
                    ) : assignments.status === "error" ? (
                      <ErrorState title="Les affectations n'ont pas pu être chargées" onRetry={assignments.reload} />
                    ) : (
                      <DataTable
                        caption="Affectations de l'équipement"
                        columns={assignmentColumns}
                        rows={history}
                        rowKey={(a) => a.id}
                        emptyState={<EmptyState title="Aucune affectation" description="Cet équipement n'a encore jamais été affecté." />}
                      />
                    ),
                },
              ]}
            />
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <PhotoAndLabel equipment={e} />
          <Specifications equipment={e} />
        </div>
      </div>

      {confirm === "delete" && (
        <EquipmentDeleteFlow
          equipment={e}
          onClose={() => setConfirm(null)}
          onReturn={() => goAssignments({ equipmentId: e.id, action: "return" })}
          onDone={(outcome) => {
            setConfirm(null);
            if (outcome === "retired") notify({ title: sim(`« ${e.name} » retiré du parc`), tone: "info" });
            else {
              notify({ title: sim(`« ${e.name} » supprimé`), tone: "danger" });
              navigate("/equipements");
            }
          }}
        />
      )}
    </div>
  );
}
