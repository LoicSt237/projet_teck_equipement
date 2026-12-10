import { useCallback, useEffect, useState } from "react";

/** L'événement non standard que Chrome, Edge et Android déclenchent quand l'application est installable. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export const INSTALL_DISMISSED_KEY = "equipcore-install-dismissed";
export const INSTALL_SNOOZE_DAYS = 30;
const DAY = 86_400_000;

/** Application déjà installée (ouverte depuis l'écran d'accueil) ? Couvre Chrome/Android (display-mode) et Safari (standalone). */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.matchMedia?.("(display-mode: standalone)").matches) return true;
  } catch {
    /* ignoré */
  }
  return (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Safari sur iPhone, iPad (y compris iPadOS qui se présente comme un Mac tactile) : pas d'invite native. */
export function isIosSafari(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

function snoozed(now: number): boolean {
  try {
    const raw = window.localStorage.getItem(INSTALL_DISMISSED_KEY);
    const at = raw ? Number(raw) : NaN;
    return Number.isFinite(at) && now - at < INSTALL_SNOOZE_DAYS * DAY;
  } catch {
    return false; // stockage bloqué : on propose, sans erreur
  }
}

export type InstallKind = "native" | "ios" | null;

export interface InstallPrompt {
  /** Quelle invitation afficher : le bouton natif (Chrome, Android), l'explication Safari, ou rien. */
  kind: InstallKind;
  /** Déclenche l'invite native du navigateur. */
  install(): Promise<void>;
  /** Écarte l'invitation pour 30 jours. */
  dismiss(): void;
}

/**
 * Invitation à installer l'application. Jamais affichée dans l'application déjà installée ni pendant 30 jours après avoir été
 * écartée ; le stockage du navigateur peut être bloqué sans que cela provoque d'erreur.
 */
export function useInstallPrompt(now: () => number = Date.now): InstallPrompt {
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isStandalone);
  const [hidden, setHidden] = useState(() => (typeof window === "undefined" ? false : snoozed(now())));

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // on garde l'invite pour la déclencher depuis notre bouton
      setEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setEvent(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const dismiss = useCallback(() => {
    setHidden(true);
    try {
      window.localStorage.setItem(INSTALL_DISMISSED_KEY, String(now()));
    } catch {
      /* stockage bloqué : l'invitation est écartée pour cette visite seulement */
    }
  }, [now]);

  const install = useCallback(async () => {
    if (!event) return;
    await event.prompt();
    const { outcome } = await event.userChoice;
    setEvent(null); // l'événement ne sert qu'une fois
    if (outcome === "dismissed") dismiss();
  }, [event, dismiss]);

  const kind: InstallKind = installed || hidden ? null : event ? "native" : isIosSafari() ? "ios" : null;
  return { kind, install, dismiss };
}
