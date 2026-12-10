import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight,
  Boxes,
  Building2,
  ChartColumn,
  ClipboardList,
  LayoutDashboard,
  ScanLine,
  ScrollText,
  Settings,
  Tags,
  Users,
  Wrench,
} from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Libellé de la barre basse, quand le libellé complet ne tient pas sur ~75 px. */
  shortLabel?: string;
  /** Libellé de la barre basse mobile à cinq emplacements (« Parc » pour les équipements) ; à défaut, `shortLabel` puis `label`. */
  barLabel?: string;
}

export const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Tableau de bord", shortLabel: "Accueil", icon: LayoutDashboard },
  { to: "/equipements", label: "Équipements", barLabel: "Parc", icon: Boxes },
  { to: "/affectations", label: "Affectations", icon: ArrowLeftRight },
  { to: "/inventaires", label: "Inventaires", icon: ClipboardList },
  { to: "/scanner", label: "Scanner", icon: ScanLine },
  { to: "/maintenance", label: "Maintenance", icon: Wrench },
  { to: "/rapports", label: "Rapports", icon: ChartColumn },
  { to: "/departements", label: "Départements", icon: Building2 },
  { to: "/categories", label: "Catégories", icon: Tags },
  { to: "/utilisateurs", label: "Utilisateurs", icon: Users },
  { to: "/audit", label: "Audit", icon: ScrollText },
  { to: "/parametres", label: "Paramètres", icon: Settings },
];
