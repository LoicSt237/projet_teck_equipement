/**
 * Anti-répétition d'un flux de lectures : un même texte n'est signalé qu'une fois tant qu'il reste devant la caméra, et de nouveau
 * seulement après `quietMs` sans l'avoir vu (retiré puis représenté). Un texte différent est toujours signalé.
 */
export function createScanGate(quietMs = 3000) {
  let last: { text: string; seenAt: number } | null = null;
  return {
    /** Vrai si la lecture doit être signalée. Chaque lecture, signalée ou non, prolonge la présence du code. */
    accept(text: string, now: number): boolean {
      const fresh = last === null || last.text !== text || now - last.seenAt > quietMs;
      last = { text, seenAt: now };
      return fresh;
    },
    reset() {
      last = null;
    },
  };
}
