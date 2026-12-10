const STORAGE_KEY = 'lemon-pairing:sounds';

let audioCtx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (audioCtx === null) {
    const Ctor = window.AudioContext;
    if (typeof Ctor !== 'function') return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

export function isSoundEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {
    // ignore storage errors
  }
}

function playTone(
  freqStart: number,
  freqEnd: number,
  durationSec: number,
  gainPeak: number,
  type: OscillatorType = 'sine',
  delaySec = 0,
): void {
  if (!isSoundEnabled()) return;
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, now);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, freqEnd),
      now + durationSec,
    );
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.01);
}

/** Ultra-soft tactile tap for navigation, tabs, and disclosures. */
export function playTap(): void {
  playTone(540, 420, 0.045, 0.032, 'sine');
}

/** Gentle two-step pop for toggle switches and pause/resume. */
export function playToggle(on: boolean): void {
  if (on) {
    playTone(460, 620, 0.06, 0.036, 'sine');
  } else {
    playTone(560, 390, 0.06, 0.032, 'sine');
  }
}

/** Light upward step chime for moving forward in onboarding or opening Pair. */
export function playStep(): void {
  playTone(523.25, 587.33, 0.075, 0.035, 'sine', 0);
  playTone(659.25, 698.46, 0.09, 0.03, 'triangle', 0.045);
}

/** Warm three-note major chord when pairing succeeds. */
export function playSuccess(): void {
  playTone(523.25, 523.25, 0.16, 0.042, 'sine', 0);
  playTone(659.25, 659.25, 0.18, 0.038, 'sine', 0.065);
  playTone(783.99, 783.99, 0.24, 0.04, 'triangle', 0.13);
}

/** Soft muted drop for disconnecting a chat. */
export function playRemove(): void {
  playTone(340, 210, 0.09, 0.036, 'sine');
}

/** Gentle low double-tap when validation or pairing fails. */
export function playError(): void {
  playTone(260, 220, 0.08, 0.038, 'triangle', 0);
  playTone(215, 185, 0.1, 0.034, 'triangle', 0.085);
}
