import { useRef, useState, type FormEvent } from "react";
import { ScanLine } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { ApiError } from "../../api/http";
import { useSimulated } from "../../api/useSimulated";
import { CampaignChecklist } from "../../components/mobile/CampaignChecklist";
import { ScanHud } from "../../components/mobile/ScanHud";
import { ScanResultSheet, type ScanOutcome, type ScanSummary } from "../../components/mobile/ScanResultSheet";
import { QrScanner } from "../../components/scanner/QrScanner";
import { Alert } from "../../components/ui/Alert";
import { StatusBadge } from "../../components/ui/Badge";
import { Button, buttonClasses } from "../../components/ui/Button";
import { Card, CardHeader } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { ASSIGNEE_TYPE_SINGULAR, EQUIPMENT_CONDITION_LABELS, toBadgeStatus } from "../../data/labels";
import { invalidateResources, useActiveAssignmentFor, useInventories, useOptionalInventory } from "../../data/providers";
import type { Equipment } from "../../data/types";
import { signal, type FeedbackKind } from "../../lib/feedback";
import { formatDate } from "../../lib/format";
import { useMediaQuery } from "../../lib/useMediaQuery";
import { parseScanned } from "../../lib/qr";
import { useApi } from "../../session/SessionProvider";
import { useCan } from "../../session/useCan";
import { useEquipmentLookup } from "./useEquipmentLookup";

type Tone = "success" | "warning" | "danger" | "info";
interface Entry {
  id: number;
  at: Date;
  tone: Tone;
  text: string;
}

/** Dernier résultat, montré dans la feuille du bas sur téléphone. */
interface ScanResult {
  outcome: ScanOutcome;
  equipment?: Equipment;
  message?: string;
}

const KIND_OF: Record<Tone, FeedbackKind> = { success: "success", info: "warning", warning: "warning", danger: "error" };
const MAX_ENTRIES = 8;

/** Résumé de l'équipement scanné : ce qu'il faut savoir sur place, avec l'accès à la fiche complète. */
function Summary({ equipment }: { equipment: Equipment }) {
  const holder = useActiveAssignmentFor(equipment.status === "ASSIGNED" ? equipment.id : null);
  return (
    <Card>
      <CardHeader title={equipment.name} subtitle={equipment.inventoryNumber} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <StatusBadge status={toBadgeStatus(equipment.status)} />
        <span className="text-body text-text-muted">{EQUIPMENT_CONDITION_LABELS[equipment.condition]}</span>
      </div>
      <dl className="divide-y divide-border text-body">
        <div className="flex justify-between gap-4 py-2">
          <dt className="text-text-muted">Détenteur</dt>
          <dd className="text-right text-text [overflow-wrap:anywhere]">
            {equipment.status !== "ASSIGNED" ? "Personne (non affecté)" : holder.data ? `${holder.data.assigneeName ?? "—"} (${ASSIGNEE_TYPE_SINGULAR[holder.data.assigneeType].toLowerCase()})` : "…"}
          </dd>
        </div>
        <div className="flex justify-between gap-4 py-2">
          <dt className="text-text-muted">Localisation</dt>
          <dd className="text-right text-text [overflow-wrap:anywhere]">{equipment.location ?? "Non renseignée"}</dd>
        </div>
        <div className="flex justify-between gap-4 py-2">
          <dt className="text-text-muted">Numéro de série</dt>
          <dd className="font-mono text-label-mono text-text [overflow-wrap:anywhere]">{equipment.serialNumber}</dd>
        </div>
      </dl>
      <div className="mt-4">
        <Link to={`/equipements/${equipment.id}`} className={buttonClasses("primary", "md")}>
          Ouvrir la fiche complète
        </Link>
      </div>
    </Card>
  );
}

/** Feuille de résultat (téléphone) : même contenu que le résumé de bureau, avec le détenteur déjà résolu. */
function ResultSheet({ result, onDismiss }: { result: ScanResult; onDismiss: () => void }) {
  const navigate = useNavigate();
  const { equipment } = result;
  const holder = useActiveAssignmentFor(equipment?.status === "ASSIGNED" ? equipment.id : null);
  const summary: ScanSummary | undefined = equipment && {
    name: equipment.name,
    inventoryNumber: equipment.inventoryNumber,
    status: equipment.status,
    condition: equipment.condition,
    holder: equipment.status !== "ASSIGNED" ? null : holder.data ? `${holder.data.assigneeName ?? "—"} (${ASSIGNEE_TYPE_SINGULAR[holder.data.assigneeType].toLowerCase()})` : "…",
    location: equipment.location ?? null,
  };
  const href = equipment ? `/equipements/${equipment.id}` : undefined;
  return <ScanResultSheet outcome={result.outcome} equipment={summary} message={result.message} openHref={href} onOpen={href ? () => navigate(href) : undefined} onDismiss={onDismiss} />;
}

const TONE_TEXT: Record<Tone, string> = { success: "text-success", warning: "text-warning", danger: "text-danger", info: "text-text-muted" };

/**
 * Scanner : lecture d'un QR code par la caméra (PC ou téléphone) ou saisie du numéro d'inventaire (lecteur USB / Bluetooth compris).
 * Scan simple : résumé de l'équipement. Mode inventaire : chaque scan pointe l'équipement trouvé dans la campagne choisie.
 */
export default function ScannerPage() {
  const api = useApi();
  const sim = useSimulated();
  const can = useCan();
  const canPoint = can("inventory:write");
  const lookup = useEquipmentLookup();

  const campaigns = useInventories(canPoint ? { status: "IN_PROGRESS", limit: 100 } : { status: "IN_PROGRESS", limit: 1 });
  const [campaignId, setCampaignId] = useState("");
  const detail = useOptionalInventory(campaignId || null);
  const campaign = detail.data ?? undefined;

  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [last, setLast] = useState<Equipment | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const mobile = useMediaQuery("(max-width: 1023px)");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [manual, setManual] = useState("");
  const [seenLocation, setSeenLocation] = useState("");
  // Mode mock : le pointage n'écrit rien ; on mémorise ici les équipements « pointés » pour faire avancer le compteur.
  const [simulated, setSimulated] = useState<Set<string>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);

  const push = (tone: Tone, text: string, outcome?: ScanResult) => {
    if (outcome) setResult(outcome);
    setEntries((list) => [{ id: nextId.current++, at: new Date(), tone, text }, ...list].slice(0, MAX_ENTRIES));
    signal(KIND_OF[tone]);
  };

  async function pointInCampaign(equipment: Equipment) {
    if (!campaign) {
      push("warning", "La campagne est encore en cours de chargement : réessayez dans un instant.");
      return;
    }
    if (campaign.status === "COMPLETED") {
      push("danger", `La campagne « ${campaign.title} » est clôturée : le pointage n'est plus possible.`, { outcome: "closed", message: `La campagne « ${campaign.title} » est clôturée : le pointage n'est plus possible.` });
      return;
    }
    const item = campaign.items.find((i) => i.equipmentId === equipment.id);
    if (!item) {
      push("danger", `${equipment.inventoryNumber} (${equipment.name}) ne fait pas partie de cette campagne : refusé.`, { outcome: "outside", message: `${equipment.inventoryNumber} (${equipment.name}) ne fait pas partie de cette campagne : refusé.` });
      return;
    }
    if (item.found || simulated.has(equipment.id)) {
      push("info", `${equipment.inventoryNumber} : déjà vérifié${item.checkedAt ? ` le ${formatDate(item.checkedAt)}` : ""}.`, { outcome: "already", equipment, message: item.checkedAt ? `Vérifié le ${formatDate(item.checkedAt)}.` : undefined });
      return;
    }
    const where = seenLocation.trim();
    if (api) {
      try {
        await api.patch(`/inventories/${encodeURIComponent(campaign.id)}/items/${encodeURIComponent(item.id)}`, { found: true, ...(where ? { foundLocation: where } : {}) });
      } catch (error) {
        if (error instanceof ApiError && error.code === "INVENTORY_CLOSED") push("danger", "La campagne vient d'être clôturée : le pointage n'est plus possible.", { outcome: "closed", message: "La campagne vient d'être clôturée : le pointage n'est plus possible." });
        else if (error instanceof ApiError && error.status === 403) push("danger", "Votre rôle ne permet pas de pointer cette campagne.", { outcome: "error", message: "Votre rôle ne permet pas de pointer cette campagne." });
        else push("danger", `${equipment.inventoryNumber} : le pointage n'a pas pu être enregistré. Réessayez.`, { outcome: "error", message: `${equipment.inventoryNumber} : le pointage n'a pas pu être enregistré. Réessayez.` });
        return;
      }
      invalidateResources("inventor");
    } else {
      setSimulated((s) => new Set(s).add(equipment.id));
    }
    const moved = where && where.toLowerCase() !== (equipment.location ?? "").trim().toLowerCase();
    push("success", sim(`${equipment.inventoryNumber} vérifié : ${equipment.name}${moved ? ` (trouvé : ${where})` : ""}`), { outcome: "verified", equipment, message: moved ? `Trouvé ailleurs : ${where}.` : undefined });
  }

  async function handleText(raw: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const target = parseScanned(raw);
      if (!target) {
        push("danger", `Code non reconnu : « ${raw.trim().slice(0, 60)} ».`, { outcome: "unknown", message: `Code non reconnu : « ${raw.trim().slice(0, 60)} ».` });
        return;
      }
      let equipment: Equipment | null;
      try {
        equipment = await lookup(target);
      } catch {
        push("danger", "Le serveur ne répond pas : vérifiez votre connexion puis réessayez.", { outcome: "error", message: "Vérifiez votre connexion puis réessayez." });
        return;
      }
      if (!equipment) {
        push("danger", "Équipement introuvable : l'étiquette est peut-être périmée.", { outcome: "unknown", message: "L'étiquette est peut-être périmée." });
        return;
      }
      setLast(equipment);
      if (campaignId) await pointInCampaign(equipment);
      else push("success", `${equipment.inventoryNumber} : ${equipment.name}`, { outcome: "found", equipment });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function submitManual(event: FormEvent) {
    event.preventDefault();
    const text = manual;
    setManual("");
    if (text.trim()) void handleText(text);
    inputRef.current?.focus();
  }

  const totals = campaign?.totals;
  const verified = totals ? totals.found + (api ? 0 : simulated.size) : 0;
  const expected = totals?.total ?? 0;

  const scannerCard = (
    <Card>
      <QrScanner paused={busy} onScan={(text) => void handleText(text)} onUnavailable={() => inputRef.current?.focus()} />
    </Card>
  );

  const manualCard = (
    <Card>
      <form onSubmit={submitManual} className="flex flex-wrap items-end gap-3" aria-label="Saisie manuelle">
        <div className="min-w-0 flex-1">
          <Input
            ref={inputRef}
            label="Numéro d'inventaire"
            hint="Ex. INV-0042 ou 42. Un lecteur de code-barres USB ou Bluetooth s'utilise ici."
            autoComplete="off"
            inputMode="text"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
          />
        </div>
        <Button type="submit" leadingIcon={<ScanLine className="size-4" aria-hidden="true" />} loading={busy}>
          {campaignId ? "Pointer" : "Rechercher"}
        </Button>
      </form>
    </Card>
  );

  /** Choix de la campagne ; sur ordinateur, l'avancement s'affiche ici, sur téléphone dans le bandeau épinglé. */
  const campaignCard = canPoint && (
    <Card>
      <Select
        label="Mode inventaire"
        value={campaignId}
        onChange={(e) => {
          // Changer de campagne repart de zéro (compteur simulé du mode mock).
          setCampaignId(e.target.value);
          setSimulated(new Set());
          setResult(null);
        }}
        hint="Choisissez une campagne en cours : chaque scan pointe l'équipement comme trouvé."
        options={[{ value: "", label: "Aucune (simple consultation)" }, ...(campaigns.data?.items ?? []).map((c) => ({ value: c.id, label: c.title }))]}
      />
      {campaignId && (
        <div className="mt-4 flex flex-col gap-3">
          <Input label="Localisation constatée (facultatif)" hint="Renseignez-la si les équipements scannés ne sont pas à l'endroit enregistré." value={seenLocation} onChange={(e) => setSeenLocation(e.target.value)} autoComplete="off" />
          {detail.status === "error" && <Alert tone="danger" title="La campagne n'a pas pu être chargée">Réessayez en la sélectionnant de nouveau.</Alert>}
          {campaign && !mobile && (
            <div role="status" aria-live="polite">
              <p className="text-body font-medium text-text tabular-nums">
                {verified} / {expected} équipements vérifiés
              </p>
              <div role="progressbar" aria-label="Avancement du pointage" aria-valuemin={0} aria-valuemax={expected} aria-valuenow={verified} className="mt-2 h-2 overflow-hidden rounded-full bg-surface-sunken">
                <div className="h-full rounded-full bg-primary transition-[width] duration-base" style={{ width: expected ? `${Math.min(100, Math.round((verified / expected) * 100))}%` : "0%" }} />
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );

  const history = (
    <Card>
      <CardHeader title="Derniers scans" />
      {entries.length === 0 ? (
        <p className="text-body text-text-muted">Aucun scan pour l'instant.</p>
      ) : (
        <ul className="divide-y divide-border" aria-live="polite" aria-label="Derniers scans">
          {entries.map((e) => (
            <li key={e.id} className="flex gap-3 py-2 text-body">
              <time dateTime={e.at.toISOString()} className="shrink-0 tabular-nums text-text-muted">
                {e.at.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              </time>
              <span className={`min-w-0 [overflow-wrap:anywhere] ${TONE_TEXT[e.tone]}`}>{e.text}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );

  if (mobile) {
    // Téléphone : flux en une colonne, compteur épinglé en haut, résultat dans une feuille ancrée au-dessus de la barre basse.
    const lines =
      campaign?.items.map((item) => ({
        id: item.id,
        inventoryNumber: item.inventoryNumber ?? "—",
        name: item.equipmentName ?? "Équipement",
        result: !api && simulated.has(item.equipmentId) ? ("VERIFIED" as const) : item.result,
        foundLocation: item.foundLocation,
      })) ?? [];
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-h2 text-text">Scanner</h1>
        {campaign && (
          <div className="sticky top-14 z-10 -mx-1 bg-background px-1 py-1">
            <ScanHud title={campaign.title} verified={verified} total={expected} moved={campaign.items.filter((i) => i.result === "OTHER_LOCATION").length} />
          </div>
        )}
        {scannerCard}
        {manualCard}
        {campaignCard}
        {campaign && <CampaignChecklist lines={lines} label={`Équipements de « ${campaign.title} »`} />}
        {history}
        {result && (
          <>
            {/* Réserve la hauteur de la feuille pour que rien ne reste caché dessous. */}
            <div aria-hidden="true" className="h-72" />
            <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-lg px-2 print:hidden">
              <ResultSheet result={result} onDismiss={() => setResult(null)} />
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="min-w-0">
        <h1 className="text-h1 text-text">Scanner</h1>
        <p className="mt-1 text-body text-text-muted">Scannez le QR code d'un équipement avec la caméra, ou saisissez son numéro d'inventaire.</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          {scannerCard}
          {manualCard}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          {campaignCard}
          {last && <Summary equipment={last} />}
          {history}
        </div>
      </div>
    </div>
  );
}
