import { BrowserRouter } from "react-router-dom";
import { AppRoutes } from "./app/AppRoutes";
import { ToastProvider } from "./components/ui/Toast";
import { MockDataProvider } from "./data/providers";
import { ThemeProvider } from "./theme/ThemeProvider";

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <MockDataProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </MockDataProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
