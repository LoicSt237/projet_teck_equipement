import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight,
  Boxes,
  Building2,
  ChartColumn,
  ClipboardList,
  LayoutDashboard,
  ScrollText,
  Settings,
  Users,
  Wrench,
} from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Affichée dans la barre basse mobile (les autres vont dans le tiroir « Plus »). */
  primary?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Tableau de bord", icon: LayoutDashboard, primary: true },
  { to: "/equipements", label: "Équipements", icon: Boxes, primary: true },
  { to: "/affectations", label: "Affectations", icon: ArrowLeftRight, primary: true },
  { to: "/inventaires", label: "Inventaires", icon: ClipboardList, primary: true },
  { to: "/maintenance", label: "Maintenance", icon: Wrench },
  { to: "/rapports", label: "Rapports", icon: ChartColumn },
  { to: "/departements", label: "Départements", icon: Building2 },
  { to: "/utilisateurs", label: "Utilisateurs", icon: Users },
  { to: "/audit", label: "Audit", icon: ScrollText },
  { to: "/parametres", label: "Paramètres", icon: Settings },
];
