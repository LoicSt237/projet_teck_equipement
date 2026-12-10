import { useMemo, useState, type ReactNode } from "react";
import { Moon, Sun } from "lucide-react";
import { Link } from "react-router-dom";
import { CameraProblemPanel } from "../../components/mobile/CameraProblemPanel";
import { CampaignChecklist, type ChecklistLine } from "../../components/mobile/CampaignChecklist";
import { MobileHomeSummary } from "../../components/mobile/MobileHomeSummary";
import { MobileTabBar } from "../../components/mobile/MobileTabBar";
import { InstallBanner, IosInstallSteps, OfflineScreen, UpdateBanner } from "../../components/mobile/PwaNotices";
import { ScanHud } from "../../components/mobile/ScanHud";
import { OUTCOMES, ScanResultSheet, type ScanOutcome, type ScanSummary } from "../../components/mobile/ScanResultSheet";
import type { CameraProblem } from "../../components/scanner/cameraErrors";
import { Input } from "../../components/ui/Input";
import { RadioGroup } from "../../components/ui/RadioGroup";
import { Select } from "../../components/ui/Select";
import { cn } from "../../components/ui/cn";
import { NAV_ITEMS } from "../../app/nav";
import { mockDb } from "../../data/mock";
import type { Role } from "../../data/types";
import { visibleNavItems } from "../../session/access";

/** Largeurs de référence des téléphones : petit Android, iPhone courant, grand téléphone. */
const WIDTHS = ["360", "390", "430"] as const;
type Width = (typeof WIDTHS)[number];
type Theme = "light" | "dark";

/** Cadre de téléphone : largeur réelle, thème propre (les jetons s'appliquent à tout élément `data-theme`), défilement interne. */
function PhoneFrame({ width, theme, label, children }: { width: Width; theme: Theme; label: string; children: ReactNode }) {
  return (
    <div
      data-theme={theme}
      className="relative flex h-[780px] shrink-0 flex-col overflow-hidden rounded-[2rem] border-[6px] border-border-strong bg-background text-text shadow-lg"
      style={{ width: Number(width) + 12 }}
    >
      <div aria-hidden="true" className="flex h-7 shrink-0 items-center justify-between px-6 text-caption font-medium tabular-nums text-text">
        <span>9:41</span>
        <span>5G ▮▮▮</span>
      </div>
      <div role="region" aria-label={label} tabIndex={0} className="relative flex min-h-0 flex-1 flex-col overflow-y-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring">
        {children}
      </div>
    </div>
  );
}

/** Flux de caméra fictif : la vraie caméra ne tourne pas dans la galerie. Cadre de visée et coins comme le composant réel. */
function ViewfinderMock({ children }: { children?: ReactNode }) {
  return (
    <div className="relative mx-4 min-h-[200px] flex-1 overflow-hidden rounded-lg border border-border bg-surface-sunken">
      <div aria-hidden="true" className="absolute inset-[16%] rounded-lg border-2 border-primary" />
      <p className="absolute inset-x-0 bottom-3 text-center text-caption text-text-muted">Centrez le QR code dans le cadre</p>
      {children}
    </div>
  );
}

const DEMO_ROLES: Array<{ value: Role; label: string }> = [
  { value: "RESPONSABLE", label: "Responsable" },
  { value: "EMPLOYE", label: "Employé" },
];

function summaryOf(index: number): ScanSummary {
  const e = mockDb.equipments[index]!;
  const holder = mockDb.assignments.find((a) => a.equipmentId === e.id && a.status === "ACTIVE");
  return { name: e.name, inventoryNumber: e.inventoryNumber, status: e.status, condition: e.condition, holder: holder?.assigneeName ?? null, location: e.location };
}

const OUTCOME_MESSAGES: Partial<Record<ScanOutcome, string>> = {
  already: "Cet équipement a déjà été vérifié dans cette campagne.",
  outside: "Cet équipement ne fait pas partie de la campagne en cours : il n'a pas été ajouté.",
  closed: "La campagne a été clôturée : le pointage n'est plus possible.",
  unknown: "Aucun équipement ne correspond à ce code. L'étiquette est peut-être périmée.",
  error: "Vérifiez votre connexion puis scannez de nouveau.",
};

const CAMERA_PROBLEMS: Array<{ problem: CameraProblem; installed: boolean; title: string }> = [
  { problem: "denied", installed: true, title: "Caméra refusée (application installée)" },
  { problem: "missing", installed: false, title: "Aucune caméra" },
  { problem: "busy", installed: false, title: "Caméra utilisée ailleurs" },
  { problem: "insecure", installed: false, title: "Page non sécurisée (HTTP)" },
];

function ManualEntry() {
  return (
    <form onSubmit={(e) => e.preventDefault()} className="flex flex-col gap-3" aria-label="Saisie manuelle">
      <Input label="Numéro d'inventaire" hint="Ex. INV-0042 ou 42." autoComplete="off" />
    </form>
  );
}

/**
 * Galerie des maquettes mobiles : les composants RÉELS de l'application, nourris de données fictives, dans un cadre de téléphone.
 * Aucun appel réseau ; relue aux trois largeurs et dans les deux thèmes.
 */
export default function MobileGalleryPage() {
  const [width, setWidth] = useState<Width>("390");
  const [theme, setTheme] = useState<Theme>("light");
  const [role, setRole] = useState<Role>("RESPONSABLE");
  const [outcome, setOutcome] = useState<ScanOutcome>("found");
  const [path, setPath] = useState("/scanner");

  const navItems = useMemo(() => visibleNavItems(NAV_ITEMS, "api", role), [role]);
  const detail = mockDb.inventoryDetails.find((i) => i.status === "IN_PROGRESS") ?? mockDb.inventoryDetails[0]!;
  const lines: ChecklistLine[] = detail.items.slice(0, 9).map((i) => ({ id: i.id, inventoryNumber: i.inventoryNumber ?? "INV-????", name: i.equipmentName ?? "Équipement", result: i.result, foundLocation: i.foundLocation }));
  const tabBar = (current: string) => (
    <MobileTabBar items={navItems} pathname={current} onSelect={setPath} onMore={() => undefined} className="mt-auto shrink-0" />
  );
  const holderless = outcome === "unknown" || outcome === "error" || outcome === "outside" || outcome === "closed";

  const screens: Array<{ id: string; title: string; note: string; body: ReactNode; controls?: ReactNode }> = [
    {
      id: "navigation",
      title: "Navigation",
      note: "Le scanner est au centre, surélevé. Changez le rôle : un employé n'a pas les inventaires, la barre garde ses cinq emplacements.",
      body: (
        <>
          <div className="flex-1 p-4">
            <p className="font-mono text-label-mono text-text-muted">{mockDb.equipments[2]!.inventoryNumber}</p>
            <h2 className="text-h2 text-text">{mockDb.equipments[2]!.name}</h2>
            <p className="mt-2 text-body text-text-muted">Fiche d'un équipement : le scanner reste à un geste.</p>
          </div>
          {tabBar(path === "/scanner" ? "/equipements/x" : path)}
        </>
      ),
    },
    {
      id: "scanner",
      title: "Scanner (scan simple)",
      note: "Flux plein largeur, cadre de visée, saisie de secours toujours accessible.",
      body: (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-3 pb-3 pt-3">
            <ViewfinderMock />
            <div className="px-4">
              <ManualEntry />
            </div>
          </div>
          {tabBar("/scanner")}
        </>
      ),
    },
    {
      id: "resultat",
      title: "Résultat de scan",
      note: "Feuille basse : le cadre de visée reste visible, le scanner est prêt pour le suivant.",
      controls: (
        <div className="max-w-xs">
          <Select
            label="Issue du scan"
            value={outcome}
            onChange={(e) => setOutcome(e.target.value as ScanOutcome)}
            options={(Object.keys(OUTCOMES) as ScanOutcome[]).map((o) => ({ value: o, label: OUTCOMES[o].title }))}
          />
        </div>
      ),
      body: (
        <>
          <div className="flex min-h-0 flex-1 flex-col pt-3 pb-3">
            <ViewfinderMock />
          </div>
          <ScanResultSheet
            outcome={outcome}
            equipment={holderless ? undefined : summaryOf(2)}
            message={OUTCOME_MESSAGES[outcome] ?? (outcome === "verified" ? "Pointé dans la campagne." : undefined)}
            openHref="/equipements/exemple"
            onOpen={() => undefined}
            onDismiss={() => undefined}
          />
          {tabBar("/scanner")}
        </>
      ),
    },
    {
      id: "pointage",
      title: "Pointage d'une campagne",
      note: "Avancement épinglé, ce qui reste à faire d'abord, état en texte et en icône.",
      body: (
        <>
          <div className="flex flex-1 flex-col gap-3 p-4">
            <ScanHud title={detail.title} verified={detail.totals.found} total={detail.totals.total} moved={detail.totals.otherLocation} />
            <CampaignChecklist lines={lines} />
          </div>
          {tabBar("/scanner")}
        </>
      ),
    },
    {
      id: "accueil",
      title: "Accueil réduit",
      note: "L'action du terrain d'abord, puis les chiffres qui décident de la journée.",
      body: (
        <>
          <MobileHomeSummary
            data={{
              firstName: "Awa",
              equipments: mockDb.dashboard.equipments.total,
              activeAssignments: mockDb.dashboard.assignments.active,
              campaignsInProgress: mockDb.dashboard.inventories.inProgress,
              ghostEquipments: role === "EMPLOYE" ? undefined : mockDb.dashboard.inventories.ghostEquipments,
            }}
            scanHref="/scanner"
            onScan={() => undefined}
          />
          <div className="mt-auto" />
          {tabBar("/")}
        </>
      ),
    },
    ...CAMERA_PROBLEMS.map(({ problem, installed, title }) => ({
      id: `camera-${problem}`,
      title: `Caméra : ${title}`,
      note: "Explication, marche à suivre, nouvel essai si utile, et saisie du numéro à la place.",
      body: (
        <>
          <div className="flex-1 p-4">
            <CameraProblemPanel problem={problem} installed={installed} onRetry={() => undefined}>
              <ManualEntry />
            </CameraProblemPanel>
          </div>
          {tabBar("/scanner")}
        </>
      ),
    })),
    {
      id: "installer-chrome",
      title: "Installer (Chrome, Android)",
      note: "Bouton qui ouvre l'invite native ; absent dans l'application installée ; écartable 30 jours.",
      body: (
        <>
          <div className="flex-1 p-4">
            <MobileHomeSummary data={{ firstName: "Awa", equipments: 684, activeAssignments: 17, campaignsInProgress: 2 }} scanHref="/scanner" onScan={() => undefined} />
          </div>
          <div className="px-4 pb-3">
            <InstallBanner onInstall={() => undefined} onDismiss={() => undefined} />
          </div>
          {tabBar("/")}
        </>
      ),
    },
    {
      id: "installer-safari",
      title: "Installer (Safari, iPhone)",
      note: "Safari n'a pas d'invite : on montre les deux gestes.",
      body: (
        <>
          <div className="flex-1 p-4">
            <IosInstallSteps onDismiss={() => undefined} />
          </div>
          {tabBar("/")}
        </>
      ),
    },
    {
      id: "hors-ligne",
      title: "Connexion requise",
      note: "Aucune donnée n'est servie depuis un cache : on le dit, avec un nouvel essai.",
      body: <OfflineScreen onRetry={() => undefined} />,
    },
    {
      id: "mise-a-jour",
      title: "Mise à jour disponible",
      note: "Proposée, jamais imposée : ne recharge pas pendant une saisie ou un scan.",
      body: (
        <>
          <div className="p-4">
            <UpdateBanner onReload={() => undefined} onDismiss={() => undefined} />
          </div>
          <MobileHomeSummary data={{ firstName: "Awa", equipments: 684, activeAssignments: 17, campaignsInProgress: 2 }} scanHref="/scanner" onScan={() => undefined} />
          <div className="mt-auto" />
          {tabBar("/")}
        </>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header className="min-w-0">
        <h1 className="text-h1 text-text">Maquettes mobiles</h1>
        <p className="mt-1 text-body text-text-muted">
          Les composants réels de l'application dans un cadre de téléphone, avec des données fictives. Changez la largeur, le thème et le rôle pour relire chaque écran.{" "}
          <Link to="/design" className="font-medium text-primary-text underline underline-offset-2">
            Retour au catalogue
          </Link>
        </p>
      </header>

      <form role="group" aria-label="Réglages de la galerie" onSubmit={(e) => e.preventDefault()} className="grid gap-4 rounded-lg border border-border bg-surface p-4 lg:grid-cols-3">
        <RadioGroup<Width> legend="Largeur du téléphone" value={width} onValueChange={setWidth} options={WIDTHS.map((w) => ({ value: w, label: `${w} px` }))} />
        <RadioGroup<Theme>
          legend="Thème"
          value={theme}
          onValueChange={setTheme}
          options={[
            { value: "light", label: "Clair", icon: <Sun className="size-4" aria-hidden="true" /> },
            { value: "dark", label: "Sombre", icon: <Moon className="size-4" aria-hidden="true" /> },
          ]}
        />
        <RadioGroup<Role> legend="Rôle (navigation)" value={role} onValueChange={setRole} options={DEMO_ROLES} />
      </form>

      <div className="flex flex-col gap-10">
        {screens.map((screen) => (
          <section key={screen.id} id={screen.id} aria-labelledby={`${screen.id}-titre`} className="flex flex-col gap-3">
            <div>
              <h2 id={`${screen.id}-titre`} className="text-h3 text-text">
                {screen.title}
              </h2>
              <p className="mt-0.5 max-w-prose text-body text-text-muted">{screen.note}</p>
            </div>
            {screen.controls}
            <div role="region" aria-label={`Aperçu : ${screen.title}`} tabIndex={0} className={cn("overflow-x-auto pb-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring")}>
              <PhoneFrame width={width} theme={theme} label={screen.title}>
                {screen.body}
              </PhoneFrame>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
