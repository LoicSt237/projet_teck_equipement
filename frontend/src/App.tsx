import { BrowserRouter } from "react-router-dom";
import { AppRoutes } from "./app/AppRoutes";
import { ToastProvider } from "./components/ui/Toast";
import { appConfig } from "./config/appConfig";
import { ConfigErrorScreen } from "./config/ConfigErrorScreen";
import { MockDataProvider } from "./data/providers";
import { SessionProvider } from "./session/SessionProvider";
import { ThemeProvider } from "./theme/ThemeProvider";

export default function App() {
  // Variables d'environnement incohérentes : on le dit clairement plutôt que d'appeler une adresse inventée.
  if (appConfig.error) {
    return (
      <ThemeProvider>
        <ConfigErrorScreen message={appConfig.error} />
      </ThemeProvider>
    );
  }
  return (
    <ThemeProvider>
      <ToastProvider>
        <SessionProvider>
          <MockDataProvider>
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
          </MockDataProvider>
        </SessionProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
