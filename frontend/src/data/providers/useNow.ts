import { useState } from "react";
import { useApi } from "../../session/SessionProvider";
import { useMockData } from "./MockDataContext";

/**
 * « Maintenant » pour les dates relatives (« il y a 3 h »). Mode `mock` : la date figée des maquettes, pour des captures
 * stables. Mode `api` : l'heure réelle, lue une fois à l'affichage de l'écran (les libellés ne bougent pas pendant la lecture).
 */
export function useNow(): number {
  const api = useApi();
  const { now } = useMockData();
  const [real] = useState(() => Date.now());
  return api === null ? now : real;
}
