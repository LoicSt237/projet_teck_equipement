import type { ReactElement } from "react";
import { Route, Routes } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import LoginPage from "../pages/auth/LoginPage";
import AssignmentsPage from "../pages/assignments/AssignmentsPage";
import InventoriesPage from "../pages/inventories/InventoriesPage";
import InventoryDetailPage from "../pages/inventories/InventoryDetailPage";
import MaintenancePage from "../pages/maintenance/MaintenancePage";
import CategoriesPage from "../pages/categories/CategoriesPage";
import LabelsPage from "../pages/labels/LabelsPage";
import GhostsPage from "../pages/inventories/GhostsPage";
import ScannerPage from "../pages/scanner/ScannerPage";
import PublicEquipmentPage from "../pages/public/PublicEquipmentPage";
import DepartmentsPage from "../pages/departments/DepartmentsPage";
import UsersPage from "../pages/users/UsersPage";
import AuditPage from "../pages/audit/AuditPage";
import SettingsPage from "../pages/settings/SettingsPage";
import DashboardPage from "../pages/dashboard/DashboardPage";
import EquipmentDetailPage from "../pages/equipments/EquipmentDetailPage";
import { EditEquipmentPage, NewEquipmentPage } from "../pages/equipments/EquipmentFormPage";
import EquipmentsPage from "../pages/equipments/EquipmentsPage";
import ReportsPage from "../pages/reports/ReportsPage";
import RegisterPage from "../pages/auth/RegisterPage";
import ForbiddenPage from "../pages/ForbiddenPage";
import NotFoundPage from "../pages/NotFoundPage";
import DesignCatalogPage from "../pages/design/DesignCatalogPage";
import MobileGalleryPage from "../pages/design/MobileGalleryPage";
import PlaceholderPage from "../pages/PlaceholderPage";
import { RequireAccess, RequireSession } from "../session/RouteGuards";
import { NAV_ITEMS } from "./nav";

/** Écrans déjà refaits, par adresse ; les autres affichent un écran provisoire. */
const SCREENS: Record<string, ReactElement> = {
  "/": <DashboardPage />,
  "/equipements": <EquipmentsPage />,
  "/affectations": <AssignmentsPage />,
  "/inventaires": <InventoriesPage />,
  "/scanner": <ScannerPage />,
  "/maintenance": <MaintenancePage />,
  "/departements": <DepartmentsPage />,
  "/categories": <CategoriesPage />,
  "/utilisateurs": <UsersPage />,
  "/audit": <AuditPage />,
  "/parametres": <SettingsPage />,
  "/rapports": <ReportsPage />,
};

/**
 * Table des routes. Chaque écran refait remplace son entrée provisoire (PlaceholderPage) au fil des tâches.
 */
export function AppRoutes() {
  return (
    <Routes>
      {/* Pages d'accès : sans la coque de l'application. */}
      <Route path="/connexion" element={<LoginPage />} />
      <Route path="/inscription" element={<RegisterPage />} />
      {/* Fiche ouverte par le QR code d'une étiquette : accessible sans connexion, hors coque. */}
      <Route path="/e/:id" element={<PublicEquipmentPage />} />
      <Route
        element={
          <RequireSession>
            <AppShell />
          </RequireSession>
        }
      >
        {NAV_ITEMS.map((item) => (
          <Route
            key={item.to}
            index={item.to === "/"}
            path={item.to === "/" ? undefined : item.to}
            element={<RequireAccess path={item.to}>{SCREENS[item.to] ?? <PlaceholderPage title={item.label} />}</RequireAccess>}
          />
        ))}
        <Route path="/equipements/nouveau" element={<RequireAccess path="/equipements/nouveau"><NewEquipmentPage /></RequireAccess>} />
        <Route path="/equipements/:id" element={<RequireAccess path="/equipements/:id"><EquipmentDetailPage /></RequireAccess>} />
        <Route path="/equipements/:id/modifier" element={<RequireAccess path="/equipements/:id/modifier"><EditEquipmentPage /></RequireAccess>} />
        <Route path="/inventaires/fantomes" element={<RequireAccess path="/inventaires/fantomes"><GhostsPage /></RequireAccess>} />
        <Route path="/inventaires/:id" element={<RequireAccess path="/inventaires/:id"><InventoryDetailPage /></RequireAccess>} />
        <Route path="/etiquettes" element={<RequireAccess path="/etiquettes"><LabelsPage /></RequireAccess>} />
        <Route path="/acces-refuse" element={<RequireAccess path="/acces-refuse"><ForbiddenPage /></RequireAccess>} />
        <Route path="/design" element={<RequireAccess path="/design"><DesignCatalogPage /></RequireAccess>} />
        <Route path="/design/mobile" element={<RequireAccess path="/design/mobile"><MobileGalleryPage /></RequireAccess>} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
