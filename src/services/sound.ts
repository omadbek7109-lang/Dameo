/**
 * DAMEO sound effects, synthesized with WebAudio (no files to download → instant, nothing to preload over 3G).
 * Mobile / Telegram WebView autoplay rules: the AudioContext is created and resumed on the first user gesture.
 * Callers play a sound once per server-confirmed event (online games) — this module only plays what it is told.
 */
export type SoundKind = 'move' | 'opponent' | 'capture' | 'king' | 'win' | 'loss' | 'draw' | 'notify' | 'combo2' | 'combo3' | 'victory';

let ctx: AudioContext | null = null;
let enabled = true;
let volume = 0.7;
let unlockedOnce = false;

/** called by the settings provider whenever the player changes the sound settings */
export function configureSound(o: { enabled: boolean; volume: number }) {
  enabled = o.enabled;
  volume = Math.max(0, Math.min(1, o.volume));
}

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = (window as any).AudioContext ?? (window as any).webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch {
      return null;
    }
  }
  return ctx;
}

/** resume audio on the first tap / key press (autoplay policies) */
export function installAudioUnlock() {
  if (typeof window === 'undefined' || unlockedOnce) return;
  unlockedOnce = true;
  const unlock = () => {
    const a = audio();
    if (a && a.state === 'suspended') void a.resume();
    // a silent blip fully unlocks iOS WebViews
    if (a) {
      const o = a.createOscillator();
      const g = a.createGain();
      g.gain.value = 0;
      o.connect(g).connect(a.destination);
      o.start();
      o.stop(a.currentTime + 0.01);
    }
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
    window.removeEventListener('touchstart', unlock);
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('touchstart', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
}

function tone(a: AudioContext, t0: number, freq: number, dur: number, type: OscillatorType, peak: number, slideTo?: number) {
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * volume), t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}
// short filtered noise burst = wooden "click"
function click(a: AudioContext, t0: number, freq: number, peak: number) {
  const len = Math.floor(a.sampleRate * 0.05);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 3;
  const g = a.createGain();
  g.gain.value = peak * volume;
  src.connect(f).connect(g).connect(a.destination);
  src.start(t0);
}

let lastAt = 0;
let lastKind = '';
export function playSound(kind: SoundKind) {
  if (!enabled || volume <= 0) return;
  const a = audio();
  if (!a || a.state !== 'running') return;
  // never double-play the same event (e.g. response + realtime echo within a few ms)
  const now = performance.now();
  if (kind === lastKind && now - lastAt < 60) return;
  lastAt = now;
  lastKind = kind;
  const t0 = a.currentTime + 0.005;
  switch (kind) {
    case 'move':
      click(a, t0, 1800, 0.9);
      tone(a, t0, 520, 0.07, 'triangle', 0.12);
      break;
    case 'opponent':
      click(a, t0, 1300, 0.8);
      tone(a, t0, 380, 0.08, 'triangle', 0.1);
      break;
    case 'capture':
      click(a, t0, 900, 1);
      tone(a, t0, 220, 0.16, 'sine', 0.35, 110);
      click(a, t0 + 0.06, 2200, 0.5);
      break;
    case 'king':
      [660, 880, 1320].forEach((f, i) => tone(a, t0 + i * 0.08, f, 0.22, 'sine', 0.22));
      break;
    case 'win':
      [523, 659, 784, 1047].forEach((f, i) => tone(a, t0 + i * 0.11, f, 0.32, 'triangle', 0.25));
      break;
    case 'loss':
      [392, 330, 262].forEach((f, i) => tone(a, t0 + i * 0.16, f, 0.38, 'sine', 0.22));
      break;
    case 'draw':
      tone(a, t0, 440, 0.25, 'sine', 0.2);
      tone(a, t0 + 0.2, 440, 0.3, 'sine', 0.18);
      break;
    case 'combo2':
      // two hits, then a bright rising chord (Double Strike)
      [0, 0.45].forEach((d) => {
        click(a, t0 + d, 900, 1);
        tone(a, t0 + d, 200, 0.14, 'sine', 0.3, 90);
      });
      [523, 784, 1047].forEach((f, i) => tone(a, t0 + 0.9 + i * 0.08, f, 0.45, 'triangle', 0.2));
      tone(a, t0 + 0.9, 1568, 0.5, 'sine', 0.08, 2093);
      break;
    case 'combo3':
      // three hits, a low boom and a royal fanfare (Triple Strike)
      [0, 0.45, 0.9].forEach((d, i) => {
        click(a, t0 + d, 900 + i * 200, 1);
        tone(a, t0 + d, 220 - i * 20, 0.14, 'sine', 0.32, 90);
      });
      tone(a, t0 + 1.35, 110, 0.7, 'sine', 0.45, 55);
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone(a, t0 + 1.35 + i * 0.09, f, 0.6, 'triangle', 0.2));
      tone(a, t0 + 1.45, 2093, 0.7, 'sine', 0.07, 2637);
      break;
    case 'victory':
      // royal fanfare for the DAMEO Pass victory animation
      [392, 523, 659, 784].forEach((f, i) => tone(a, t0 + i * 0.12, f, 0.3, 'triangle', 0.22));
      [523, 659, 784, 1047].forEach((f) => tone(a, t0 + 0.55, f, 0.9, 'triangle', 0.14));
      tone(a, t0 + 0.55, 131, 0.8, 'sine', 0.3, 98);
      tone(a, t0 + 0.6, 2093, 0.9, 'sine', 0.06, 3136);
      break;
    case 'notify':
      tone(a, t0, 880, 0.12, 'sine', 0.2);
      tone(a, t0 + 0.1, 1175, 0.18, 'sine', 0.18);
      break;
  }
}

/** sound for a played move, from the engine's move record */
export const moveSound = (rec: { captures: number[]; promotes: boolean } | undefined, mine: boolean): SoundKind =>
  !rec ? (mine ? 'move' : 'opponent') : rec.promotes ? 'king' : rec.captures.length > 0 ? 'capture' : mine ? 'move' : 'opponent';

/* ===================== Event: quiz sounds + a soft background tune (all synthesized, no files) ===================== */
export type QuizSound = 'right' | 'wrong' | 'tick' | 'go' | 'question' | 'boom';

export function quizSound(kind: QuizSound) {
  if (!enabled || volume <= 0) return;
  const a = audio();
  if (!a || a.state !== 'running') return;
  const t0 = a.currentTime + 0.005;
  switch (kind) {
    case 'right': // bright "ding-ding"
      tone(a, t0, 988, 0.18, 'sine', 0.3);
      tone(a, t0 + 0.1, 1319, 0.32, 'sine', 0.28);
      break;
    case 'wrong': // low buzz
      tone(a, t0, 180, 0.28, 'square', 0.09, 140);
      tone(a, t0, 120, 0.28, 'sawtooth', 0.06);
      break;
    case 'tick':
      click(a, t0, 3200, 0.45);
      break;
    case 'go': // your move
      [523, 784].forEach((f, i) => tone(a, t0 + i * 0.07, f, 0.16, 'triangle', 0.2));
      break;
    case 'boom': // a low thump with a crackle (Event: bomb)
      tone(a, t0, 90, 0.5, 'sawtooth', 0.32, 38);
      tone(a, t0, 60, 0.6, 'square', 0.18, 30);
      for (let i = 0; i < 6; i++) click(a, t0 + 0.02 + i * 0.035, 900 + Math.random() * 2400, 0.35);
      break;
    case 'question': // soft chime when a question pops up
      [659, 880].forEach((f, i) => tone(a, t0 + i * 0.06, f, 0.22, 'sine', 0.14));
      break;
  }
}

// a calm winter "music box" loop: A-minor pentatonic melody over a soft bass, 96 bpm
const MELODY = [69, 72, 76, 74, 72, 69, 67, 69, 72, 74, 76, 79, 76, 74, 72, 74, 69, 72, 76, 81, 79, 76, 74, 72, 74, 72, 69, 67, 69, -1, 69, -1];
const BASS = [45, 45, 52, 52, 48, 48, 43, 43];
const STEP = 60 / 96 / 2; // eighth notes
let musicTimer: number | null = null;
let nextAt = 0;
let stepN = 0;
const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

function bell(a: AudioContext, t0: number, f: number, peak: number, dur: number) {
  // two partials = a little music-box / bell colour
  tone(a, t0, f, dur, 'sine', peak);
  tone(a, t0, f * 2.01, dur * 0.6, 'sine', peak * 0.25);
}

/* ---- Seyf's own tune (owner's choice, 29 Dec 2026): a sneaky swing — plucked bass, finger snaps, a sparse vibraphone. 8 bars of eighth notes ---- */
const HEIST_STEP = 60 / 104 / 2;
const HEIST_SWING = 0.17 * HEIST_STEP;
const HEIST_BASS = [50, 53, 57, 60, 46, 50, 53, 57, 43, 46, 50, 53, 45, 49, 52, 55, 50, 53, 57, 60, 46, 50, 53, 57, 43, 46, 50, 53, 45, 52, 49, 45];
// prettier-ignore
const HEIST_TUNE = [
  0, 0, 74, 0, 77, 76, 0, 74,  0, 0, 74, 0, 77, 0, 81, 0,  79, 0, 0, 77, 0, 74, 0, 0,  73, 0, 0, 76, 0, 0, 0, 0,
  0, 0, 74, 0, 77, 76, 0, 74,  0, 82, 0, 81, 0, 77, 0, 0,  79, 0, 77, 0, 74, 0, 70, 0,  69, 0, 0, 73, 0, 0, 0, 0,
];
let hiss: AudioBuffer | null = null;
/** a very short filtered noise: finger snap, hi-hat */
function brush(a: AudioContext, t0: number, type: BiquadFilterType, freq: number, q: number, peak: number, dur: number) {
  if (!hiss || hiss.sampleRate !== a.sampleRate) {
    hiss = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = a.createBufferSource();
  const f = a.createBiquadFilter();
  const g = a.createGain();
  s.buffer = hiss;
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.setValueAtTime(Math.max(0.0002, peak * volume), t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f).connect(g).connect(a.destination);
  s.start(t0, Math.random() * 0.7);
  s.stop(t0 + dur + 0.02);
}
function pluckedBass(a: AudioContext, t0: number, f: number, peak: number) {
  const o = a.createOscillator();
  const l = a.createBiquadFilter();
  const g = a.createGain();
  o.type = 'triangle';
  o.frequency.value = f;
  l.type = 'lowpass';
  l.frequency.setValueAtTime(900, t0);
  l.frequency.exponentialRampToValueAtTime(250, t0 + 0.34);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * volume), t0 + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34);
  o.connect(l).connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + 0.36);
  tone(a, t0, f * 2, 0.2, 'sine', peak * 0.3); // phone speakers do not carry the low note itself
}
function heistStep(a: AudioContext, n: number, at: number) {
  const s = n % HEIST_TUNE.length;
  const i = s % 8;
  const t = at + (s % 2 ? HEIST_SWING : 0);
  if (i % 2 === 0) pluckedBass(a, t, midi(HEIST_BASS[s / 2]), 0.17);
  else brush(a, t, 'highpass', 7500, 0.7, 0.022, 0.03);
  if (i === 2 || i === 6) {
    brush(a, t, 'bandpass', 1900, 1.6, 0.08, 0.012);
    brush(a, t + 0.013, 'bandpass', 2300, 1.4, 0.16, 0.07);
  }
  const m = HEIST_TUNE[s];
  if (m) {
    tone(a, t, midi(m), 1.1, 'sine', 0.075);
    tone(a, t, midi(m) * 2, 0.65, 'sine', 0.0075);
    tone(a, t, midi(m) * 4, 0.28, 'sine', 0.0105);
  }
}
function bellStep(a: AudioContext, n: number, t: number) {
  const m = MELODY[n % MELODY.length];
  if (m > 0) bell(a, t, midi(m), 0.055, STEP * 2.2);
  if (n % 4 === 0) tone(a, t, midi(BASS[(n / 4) % BASS.length]), STEP * 3.6, 'triangle', 0.05);
}

/** background tune of the Event games; 'heist' is Seyf's own */
export function startEventMusic(tune: 'bells' | 'heist' = 'bells') {
  if (musicTimer !== null) return;
  const a = audio();
  if (!a) return;
  const step = tune === 'heist' ? HEIST_STEP : STEP;
  const play = tune === 'heist' ? heistStep : bellStep;
  nextAt = a.currentTime + 0.1;
  stepN = 0;
  musicTimer = window.setInterval(() => {
    const ac = audio();
    if (!ac || ac.state !== 'running' || !enabled || volume <= 0 || document.hidden) {
      if (ac) nextAt = ac.currentTime + 0.1;
      return;
    }
    if (nextAt < ac.currentTime) nextAt = ac.currentTime + 0.05; // the phone was busy: go on from here, not all missed notes at once
    while (nextAt < ac.currentTime + 0.25) {
      play(ac, stepN, nextAt);
      nextAt += step;
      stepN++;
    }
  }, 60);
}

export function stopEventMusic() {
  if (musicTimer !== null) window.clearInterval(musicTimer);
  musicTimer = null;
}
