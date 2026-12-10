import { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { LogOut, User } from "lucide-react";
import { NAV_ITEMS, type NavItem } from "../../app/nav";
import { visibleNavItems } from "../../session/access";
import { PwaPrompts } from "../../pwa/PwaPrompts";
import { ScreenBoundary, useDataMode } from "../../session/RouteGuards";
import { ROLE_LABELS } from "../../data/labels";
import { useOptionalSession } from "../../session/SessionProvider";
import { MobileTabBar } from "../mobile/MobileTabBar";
import { layoutMobileBar } from "../mobile/mobileBar";
import { Drawer } from "../ui/Overlay";
import { Menu } from "../ui/Menu";
import { cn } from "../ui/cn";
import { Brand } from "./Brand";
import { Footer } from "./Footer";
import { PreviewBanner } from "./PreviewBanner";
import { ThemeToggle } from "./ThemeToggle";

const linkClasses = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex min-h-touch items-center gap-3 rounded-md px-3 text-body font-medium transition-colors duration-fast ease-standard lg:min-h-10",
    isActive ? "bg-primary-soft/12 text-primary-text" : "text-text-muted hover:bg-surface-sunken hover:text-text",
  );

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map(({ to, label, icon: Icon }) => (
        <li key={to}>
          <NavLink to={to} end={to === "/"} className={linkClasses} onClick={onNavigate}>
            <Icon className="size-5 shrink-0" aria-hidden="true" />
            {label}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

/** Barre basse mobile : Accueil, Parc, Scanner au centre, une quatrième destination, puis « Plus » (tiroir avec le reste). */
function BottomNav({ items }: { items: NavItem[] }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { more } = layoutMobileBar(items);
  return (
    <>
      <MobileTabBar
        items={items}
        pathname={pathname}
        onSelect={(to) => navigate(to)}
        onMore={() => setMoreOpen(true)}
        className="fixed inset-x-0 bottom-0 z-30 lg:hidden print:hidden"
      />
      <Drawer open={moreOpen} onClose={() => setMoreOpen(false)} title="Navigation">
        <NavList items={more} onNavigate={() => setMoreOpen(false)} />
        <div className="mt-6 flex items-center justify-between">
          <span className="text-body text-text-muted">Thème</span>
          <ThemeToggle />
        </div>
      </Drawer>
    </>
  );
}

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  // En mode api, la navigation ne propose que les écrans que l'API fournit et que le rôle peut ouvrir.
  const mode = useDataMode();
  const session = useOptionalSession();
  const role = session?.role ?? null;
  const user = session?.user ?? null;
  const navItems = visibleNavItems(NAV_ITEMS, mode, role);
  return (
    <div className="min-h-screen bg-background">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-on-primary"
      >
        Aller au contenu
      </a>

      {/* Barre latérale bureau */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-border bg-surface p-4 lg:flex print:hidden">
        <div className="mb-6 px-2 pt-2">
          <Brand />
        </div>
        <nav aria-label="Navigation principale" className="flex-1 overflow-y-auto">
          <NavList items={navItems} />
        </nav>
      </aside>

      <div className="flex min-h-screen flex-col lg:pl-64 print:block print:min-h-0 print:pl-0">
        {/* Barre haute */}
        <header className="sticky top-0 z-20 print:hidden flex min-h-14 items-center justify-between gap-3 border-b border-border bg-surface/90 px-page backdrop-blur">
          <div className="lg:hidden">
            <Brand />
          </div>
          <div className="ml-auto flex items-center gap-3">
            <ThemeToggle className="hidden sm:inline-flex" />
            <Menu
              triggerLabel="Menu du compte"
              header={
                user && (
                  <div className="max-w-64">
                    <p className="truncate text-body font-medium text-text">
                      {user.firstName} {user.lastName}
                    </p>
                    <p className="truncate text-caption text-text-muted">{user.email}</p>
                    <p className="text-caption font-medium text-text-muted">{ROLE_LABELS[user.role]}</p>
                  </div>
                )
              }
              trigger={<User className="size-5" aria-hidden="true" />}
              items={[
                { label: "Mon profil", onSelect: () => {}, icon: <User className="size-4" aria-hidden="true" /> },
                {
                  label: "Se déconnecter",
                  // Déconnexion locale immédiate (jetons effacés) et retour à la connexion ; la révocation côté serveur suit.
                  onSelect: () => {
                    const done = session?.logout();
                    navigate("/connexion", { replace: true });
                    void done;
                  },
                  icon: <LogOut className="size-4" aria-hidden="true" />,
                  danger: true,
                },
              ]}
            />
          </div>
        </header>

        {/* key = chemin : le contenu rejoue le fondu à chaque changement de page. */}
        <main id="contenu" key={location.pathname} tabIndex={-1} className="page-enter page-container w-full flex-1 py-6 outline-none print:max-w-none print:p-0">
          <PwaPrompts />
          <PreviewBanner />
          <ScreenBoundary key={location.pathname}>
            <Outlet />
          </ScreenBoundary>
        </main>

        <div className="print:hidden">
          <Footer />
        </div>
      </div>

      <BottomNav items={navItems} />
    </div>
  );
}
