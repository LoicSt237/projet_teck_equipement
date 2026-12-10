/** Retour sensoriel d'un scan (bip et vibration) : utile sur le terrain où l'on ne regarde pas l'écran à chaque code. */
export type FeedbackKind = "success" | "warning" | "error";

const TONES: Record<FeedbackKind, { frequency: number; durationMs: number; vibrate: number | number[] }> = {
  success: { frequency: 880, durationMs: 110, vibrate: 60 },
  warning: { frequency: 520, durationMs: 160, vibrate: [60, 40, 60] },
  error: { frequency: 220, durationMs: 260, vibrate: [200] },
};

let context: AudioContext | null = null;

/** Joue le bip et fait vibrer l'appareil quand c'est possible ; ne lève jamais (aucun son n'est indispensable). */
export function signal(kind: FeedbackKind): void {
  const tone = TONES[kind];
  try {
    navigator.vibrate?.(tone.vibrate);
  } catch {
    // Vibration indisponible (ordinateur, iPhone) : sans importance.
  }
  try {
    const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) return;
    context ??= new Audio();
    void context.resume();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = tone.frequency;
    gain.gain.value = 0.08;
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + tone.durationMs / 1000);
  } catch {
    // Audio bloqué (autoplay) ou absent : on continue en silence.
  }
}
