import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Boxes, Ellipsis, LogOut, User } from "lucide-react";
import { NAV_ITEMS, type NavItem } from "../../app/nav";
import { Drawer } from "../ui/Overlay";
import { Menu } from "../ui/Menu";
import { cn } from "../ui/cn";
import { ThemeToggle } from "./ThemeToggle";

function Brand() {
  return (
    <div className="flex items-center gap-2">
      <span className="flex size-8 items-center justify-center rounded-md bg-primary text-on-primary">
        <Boxes className="size-5" aria-hidden="true" />
      </span>
      <span className="text-h3 text-text">EquipCore</span>
    </div>
  );
}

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

/** Barre basse mobile : 4 destinations principales + « Plus » (tiroir avec le reste). */
function BottomNav() {
  const [moreOpen, setMoreOpen] = useState(false);
  const primary = NAV_ITEMS.filter((i) => i.primary);
  const secondary = NAV_ITEMS.filter((i) => !i.primary);
  return (
    <>
      <nav
        aria-label="Navigation principale"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="grid grid-cols-[repeat(4,minmax(0,1fr))_2.75rem]">
          {primary.map(({ to, label, shortLabel, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={to === "/"}
                className={({ isActive }) =>
                  cn(
                    "flex min-h-16 flex-col items-center justify-center gap-1 px-0.5 text-[0.75rem] font-medium transition-colors duration-fast",
                    isActive ? "text-primary-text" : "text-text-muted",
                  )
                }
              >
                <Icon className="size-5" aria-hidden="true" />
                <span lang="fr" className="max-w-full text-center leading-tight [hyphens:auto]">
                  {shortLabel ?? label}
                </span>
              </NavLink>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="flex min-h-16 w-full flex-col items-center justify-center gap-1 px-0.5 text-[0.75rem] font-medium text-text-muted"
            >
              <Ellipsis className="size-5" aria-hidden="true" />
              Plus
            </button>
          </li>
        </ul>
      </nav>
      <Drawer open={moreOpen} onClose={() => setMoreOpen(false)} title="Navigation">
        <NavList items={secondary} onNavigate={() => setMoreOpen(false)} />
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
  return (
    <div className="min-h-screen bg-background">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-on-primary"
      >
        Aller au contenu
      </a>

      {/* Barre latérale bureau */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-border bg-surface p-4 lg:flex">
        <div className="mb-6 px-2 pt-2">
          <Brand />
        </div>
        <nav aria-label="Navigation principale" className="flex-1 overflow-y-auto">
          <NavList items={NAV_ITEMS} />
        </nav>
      </aside>

      <div className="lg:pl-64">
        {/* Barre haute */}
        <header className="sticky top-0 z-20 flex min-h-14 items-center justify-between gap-3 border-b border-border bg-surface/90 px-page backdrop-blur">
          <div className="lg:hidden">
            <Brand />
          </div>
          <div className="ml-auto flex items-center gap-3">
            <ThemeToggle className="hidden sm:inline-flex" />
            <Menu
              triggerLabel="Menu du compte"
              trigger={<User className="size-5" aria-hidden="true" />}
              items={[
                { label: "Mon profil", onSelect: () => {}, icon: <User className="size-4" aria-hidden="true" /> },
                { label: "Se déconnecter", onSelect: () => {}, icon: <LogOut className="size-4" aria-hidden="true" />, danger: true },
              ]}
            />
          </div>
        </header>

        {/* key = chemin : le contenu rejoue le fondu à chaque changement de page. */}
        <main id="contenu" key={location.pathname} tabIndex={-1} className="page-enter page-container py-6 pb-24 outline-none lg:pb-10">
          <Outlet />
        </main>
      </div>

      <BottomNav />
    </div>
  );
}
