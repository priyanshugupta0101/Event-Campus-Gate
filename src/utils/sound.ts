let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

function playTone(
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainLevel = 0.12
) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
  gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(gainLevel, ctx.currentTime + startOffset + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.02);
}

export function playKeyTap(): void {
  try {
    playTone(210, 0, 0.032, 'triangle', 0.045);
    playTone(420, 0, 0.018, 'sine', 0.02);
  } catch {
    // Audio playback optional
  }
}

export function playSoftPress(): void {
  try {
    playTone(175, 0, 0.028, 'sine', 0.032);
  } catch {
    // Audio playback optional
  }
}

export function playSuccessChime(): void {
  try {
    playTone(659.25, 0, 0.11, 'sine', 0.12);
    playTone(880, 0.1, 0.18, 'sine', 0.13);
  } catch {
    // Audio playback optional
  }
}

export function playWarningBeep(): void {
  try {
    playTone(523.25, 0, 0.1, 'triangle', 0.1);
    playTone(523.25, 0.14, 0.1, 'triangle', 0.1);
  } catch {
    // Audio playback optional
  }
}

export function playErrorTone(): void {
  try {
    playTone(260, 0, 0.22, 'sawtooth', 0.08);
  } catch {
    // Audio playback optional
  }
}
