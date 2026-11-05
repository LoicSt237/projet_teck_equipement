import { createContext, useContext, useMemo, type ReactNode } from "react";
import { emptyDb, mockDb } from "../mock";
import { NOW } from "../mock/helpers";
import type { MockDb } from "../types";

export interface MockDataConfig {
  /** Données servies en temps normal. */
  db: MockDb;
  /** Données servies quand l'aperçu « vide » est demandé (?etat=vide). */
  emptyDb: MockDb;
  /** Délai simulé avant chaque réponse, en millisecondes (0 en test). */
  delayMs: number;
  /** « Maintenant » des maquettes (horodatage en ms) : les dates relatives (« il y a 3 h ») s'y rapportent, pas à l'horloge réelle. */
  now: number;
}

/** Délai par défaut : assez long pour voir les squelettes, assez court pour ne pas gêner. */
export const DEFAULT_DELAY_MS = 400;

const MockDataContext = createContext<MockDataConfig>({ db: mockDb, emptyDb, delayMs: DEFAULT_DELAY_MS, now: NOW });

export function MockDataProvider({
  children,
  delayMs = DEFAULT_DELAY_MS,
  db = mockDb,
  empty = emptyDb,
  now = NOW,
}: {
  children: ReactNode;
  delayMs?: number;
  db?: MockDb;
  empty?: MockDb;
  now?: number;
}) {
  const value = useMemo(() => ({ db, emptyDb: empty, delayMs, now }), [db, empty, delayMs, now]);
  return <MockDataContext.Provider value={value}>{children}</MockDataContext.Provider>;
}

export const useMockData = (): MockDataConfig => useContext(MockDataContext);
