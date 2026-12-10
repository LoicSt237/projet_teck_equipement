import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { registerServiceWorker } from "./pwa/serviceWorker";
import "./styles/index.css";

// Installable (PWA) : worker minimal, production et contexte sécurisé seulement. Enregistré après le chargement pour ne pas
// concurrencer le premier affichage.
window.addEventListener("load", () => void registerServiceWorker());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
