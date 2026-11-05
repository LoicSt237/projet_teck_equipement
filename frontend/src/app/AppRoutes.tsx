import { Route, Routes } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import LoginPage from "../pages/auth/LoginPage";
import DashboardPage from "../pages/dashboard/DashboardPage";
import RegisterPage from "../pages/auth/RegisterPage";
import NotFoundPage from "../pages/NotFoundPage";
import DesignCatalogPage from "../pages/design/DesignCatalogPage";
import PlaceholderPage from "../pages/PlaceholderPage";
import { NAV_ITEMS } from "./nav";

/**
 * Table des routes. Chaque écran refait remplace son entrée provisoire (PlaceholderPage) au fil des tâches.
 */
export function AppRoutes() {
  return (
    <Routes>
      {/* Pages d'accès : sans la coque de l'application. */}
      <Route path="/connexion" element={<LoginPage />} />
      <Route path="/inscription" element={<RegisterPage />} />
      <Route element={<AppShell />}>
        {NAV_ITEMS.map((item) => (
          <Route
            key={item.to}
            index={item.to === "/"}
            path={item.to === "/" ? undefined : item.to}
            element={item.to === "/" ? <DashboardPage /> : <PlaceholderPage title={item.label} />}
          />
        ))}
        <Route path="/design" element={<DesignCatalogPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
