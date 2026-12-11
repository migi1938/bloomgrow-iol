let ctx: AudioContext | null = null;
let muted = false;

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function setMuted(m: boolean) {
  muted = m;
}

export function isMuted() {
  return muted;
}

export function playTone(freq: number, duration = 0.12, type: OscillatorType = 'square', gain = 0.05) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  try {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + duration);
    osc.connect(g).connect(c.destination);
    osc.start();
    osc.stop(c.currentTime + duration);
  } catch {
    /* audio unavailable */
  }
}

export const sfx = {
  click: () => playTone(600, 0.06, 'square', 0.04),
  buy: () => {
    playTone(520, 0.08);
    setTimeout(() => playTone(780, 0.1), 70);
  },
  harvest: () => {
    playTone(660, 0.07, 'triangle', 0.06);
    setTimeout(() => playTone(880, 0.09, 'triangle', 0.06), 60);
  },
  error: () => playTone(160, 0.15, 'sawtooth', 0.05),
  plant: () => playTone(340, 0.08, 'triangle', 0.05),
  reward: () => {
    playTone(523, 0.09, 'triangle', 0.06);
    setTimeout(() => playTone(659, 0.09, 'triangle', 0.06), 80);
    setTimeout(() => playTone(784, 0.14, 'triangle', 0.06), 160);
  },
  event: () => {
    playTone(200, 0.3, 'sawtooth', 0.05);
    setTimeout(() => playTone(150, 0.4, 'sawtooth', 0.05), 250);
  },
};
