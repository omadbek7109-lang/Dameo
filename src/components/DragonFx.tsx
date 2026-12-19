/**
 * Move effects of the living stones. Themes: dragon (below), deer (glowing hoof prints, a ring of light, an antler
 * swipe over a captured stone) and snow (powder, flying flakes, a snowball splash on captures).
 * "Ajdar ko'zi": the stone leaps, leaves a flame trail and lands in a ring of fire; every captured stone
 * is slashed by three burning claws; a man that becomes a king is wrapped in a big ring. Kings burn red.
 * Two canvases (under / over the stones), alive only while a move is being shown — no frames on a resting board.
 * Off with reduced motion and html.calm.
 */
import { useEffect, useRef, type RefObject } from 'react';
import type { RigKind } from './EyeRig.tsx';

type V = { x: number; y: number };
type C3 = [number, number, number];
/** what Board knows about a capture that plays hop by hop */
export interface HopInfo {
  stops: number[];
  caps: Array<{ i: number; hop: number }>;
  crownStep: number | null;
}
const FIRE: Record<'w' | 'b' | 'wk' | 'bk', [C3, C3, C3]> = {
  w: [[255, 240, 180], [255, 168, 30], [226, 70, 0]],
  b: [[250, 224, 255], [190, 70, 255], [84, 24, 200]],
  wk: [[255, 226, 190], [255, 66, 20], [160, 4, 8]],
  bk: [[255, 214, 236], [255, 36, 96], [124, 0, 96]],
};
const DEER: typeof FIRE = {
  w: [[255, 246, 200], [255, 190, 70], [236, 120, 10]],
  b: [[226, 248, 255], [70, 176, 255], [26, 76, 226]],
  wk: [[255, 236, 190], [255, 84, 40], [200, 10, 24]],
  bk: [[246, 224, 255], [196, 84, 255], [96, 20, 210]],
};
const SNOW: [C3, C3, C3] = [[255, 255, 255], [214, 232, 255], [150, 186, 240]];
const SMOKE: [C3, C3, C3] = [[214, 218, 228], [150, 156, 172], [96, 102, 120]];
const paletteOf = (theme: RigKind, key: 'w' | 'b' | 'wk' | 'bk') => (theme === 'snow' ? SNOW : theme === 'deer' ? DEER[key] : FIRE[key]);
const HOP = 0.36; // = HOP_MS in Board
const SLIDE = 0.3;
const images = new Map<string, HTMLImageElement>();
function sprite(name: string): HTMLImageElement {
  let im = images.get(name);
  if (!im) {
    im = new Image();
    im.src = `stones/eye-fx-${name}.webp`;
    images.set(name, im);
  }
  return im;
}
const ready = (im: HTMLImageElement) => im.complete && im.naturalWidth > 0;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (k: number) => 1 - Math.pow(1 - clamp01(k), 2.4);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const rgba = (c: C3, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${clamp01(a).toFixed(3)})`;

/** a soft round flame puff, drawn once per colour and stamped many times */
const puffs = new Map<string, HTMLCanvasElement>();
function puff(a: C3, b: C3): HTMLCanvasElement {
  const key = `${a}|${b}`;
  let c = puffs.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = 48;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(24, 24, 0, 24, 24, 24);
    g.addColorStop(0, rgba(a, 0.95));
    g.addColorStop(0.4, rgba(b, 0.6));
    g.addColorStop(1, rgba(b, 0));
    x.fillStyle = g;
    x.fillRect(0, 0, 48, 48);
    puffs.set(key, c);
  }
  return c;
}

/** a six-armed snowflake, drawn once */
let flakeImg: HTMLCanvasElement | null = null;
function flake(): HTMLCanvasElement {
  if (flakeImg) return flakeImg;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  x.translate(32, 32);
  x.lineCap = 'round';
  for (const [w, col] of [[9, 'rgba(70,130,225,.55)'], [4.5, '#fff']] as Array<[number, string]>) {
    x.strokeStyle = col;
    x.lineWidth = w;
    for (let i = 0; i < 6; i++) {
      x.rotate(Math.PI / 3);
      x.beginPath();
      x.moveTo(0, 0);
      x.lineTo(0, -25);
      x.moveTo(-8, -23);
      x.lineTo(0, -14);
      x.lineTo(8, -23);
      x.stroke();
    }
  }
  return (flakeImg = c);
}

export function DragonFx({ theme, side, king, from, to, id, hops, posOf, trigger, clawsOnly }: {
  theme: RigKind;
  side: 'w' | 'b';
  king: boolean;
  from: V;
  to: V;
  /** id of the moved stone (its element carries data-pid) */
  id: number;
  hops: RefObject<HopInfo | null>;
  posOf: (sq: number) => V;
  trigger: string;
  /** the player wears a separate move effect: that one draws the trail, only the claws stay */
  clawsOnly?: boolean;
}) {
  const under = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (theme === 'eye') for (const n of ['ring-w', 'ring-b', 'claw-w', 'claw-b']) sprite(n);
  }, [theme]);
  useEffect(() => {
    const cu = under.current;
    const co = over.current;
    const boardEl = cu?.parentElement;
    if (!cu || !co || !boardEl || !trigger) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm')) return;
    const W = cu.offsetWidth; // layout size: not affected by the 3D tilt
    if (W < 40) return;
    const S = W / 9; // the canvas is the 8×8 board plus half a square on every side
    const dpr = Math.min(1.4, window.devicePixelRatio || 1); // soft flames: more pixels only cost heat
    const ctxs = [cu, co].map((c) => {
      c.width = c.height = Math.round(W * dpr);
      const x = c.getContext('2d')!;
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      return x;
    });
    const [U, O] = ctxs;
    const at = (p: V): V => ({ x: (p.x + 1) * S, y: (p.y + 1) * S });
    const h = hops.current;
    const pts = [at(from), ...(h ? h.stops.map((s) => at(posOf(s))) : [at(to)])];
    const n = pts.length - 1;
    const caps = (h?.caps ?? []).map((c) => ({ p: at(posOf(c.i)), t: 0.03 + c.hop * HOP + 0.13, hop: c.hop }));
    const crownAt = h && h.crownStep !== null ? 0.03 + h.crownStep * HOP + SLIDE : !h && king && trigger.endsWith('crown') ? SLIDE : null;
    const t0 = (k: number) => (h ? 0.03 + k * HOP : 0);
    const kingNow = (k: number) => king && (h?.crownStep == null ? crownAt === null : k > h.crownStep);

    // the stone itself: a leap on every hop, a small squash when it lands
    const disc = boardEl.querySelector<HTMLElement>(`[data-pid="${id}"]:not(.piece-gone) .piece-disc`);
    const anims: Animation[] = [];
    for (let k = 0; disc && k < n; k++)
      anims.push(
        disc.animate(
          [
            { transform: 'translateY(0) scale(1)' },
            { transform: theme === 'eye' ? 'translateY(-17%) scale(1.15)' : 'translateY(-34%) scale(.97,1.07)', offset: 0.42 },
            { transform: theme === 'eye' ? 'translateY(0) scale(1.07,.92)' : 'translateY(0) scale(1.12,.86)', offset: 0.82 },
            { transform: 'translateY(0) scale(1)' },
          ],
          { duration: 360, delay: t0(k) * 1000, easing: 'ease-out' },
        ),
      );
    // three captures in one move shake the board a little
    if (caps.length >= 3) anims.push(boardEl.animate([{ translate: '0 0' }, { translate: '3px -2px' }, { translate: '-3px 2px' }, { translate: '2px 1px' }, { translate: '0 0' }], { duration: 260, delay: (caps[2].t + 0.1) * 1000 }));

    interface P { x: number; y: number; vx: number; vy: number; born: number; max: number; r: number; top?: boolean; ember?: boolean; flake?: boolean; f: [C3, C3, C3] }
    const ps: P[] = [];
    if (!clawsOnly)
      for (let k = 0; k < n; k++) {
        const a = pts[k];
        const b = pts[k + 1];
        const f = paletteOf(theme, `${side}${kingNow(k) ? 'k' : ''}` as 'w');
        const len = Math.hypot(b.x - a.x, b.y - a.y) / S;
        const boost = 1 + Math.min(3, k) * 0.18; // every further hop burns hotter
        const m = Math.min(26, Math.round((7 + len * 5) * boost));
        for (let i = 0; i < m; i++) {
          const u = i / m;
          const e = ease(u);
          ps.push({ x: a.x + (b.x - a.x) * e + rnd(-0.12, 0.12) * S, y: a.y + (b.y - a.y) * e + rnd(-0.08, 0.16) * S, vx: rnd(-0.25, 0.25) * S, vy: rnd(-0.9, -0.25) * S, born: t0(k) + u * SLIDE + 0.03, max: rnd(0.3, 0.52) * (kingNow(k) ? 1.25 : 1), r: rnd(0.24, 0.38) * S * boost, f });
          if (i % 3 === 0) ps.push({ ...(theme === 'snow' ? { flake: true } : null), x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, vx: rnd(-0.7, 0.7) * S, vy: rnd(-1.5, -0.5) * S, born: t0(k) + u * SLIDE + 0.05, max: rnd(0.35, 0.65), r: (theme === 'snow' ? rnd(0.07, 0.13) : rnd(0.022, 0.045)) * S, top: true, ember: theme !== 'snow', f });
        }
        // landing: dust thrown outward
        for (let i = 0; i < 8; i++) {
          const g = (i / 8) * Math.PI * 2 + rnd(-0.2, 0.2);
          ps.push({ x: b.x + Math.cos(g) * S * 0.32, y: b.y + Math.sin(g) * S * 0.32, vx: Math.cos(g) * S * rnd(0.8, 1.5), vy: Math.sin(g) * S * rnd(0.8, 1.5), born: t0(k) + SLIDE - 0.02, max: rnd(0.24, 0.4), r: rnd(0.07, 0.13) * S, f: theme === 'eye' ? [[214, 196, 170], [150, 128, 104], [90, 74, 60]] : SNOW });
        }
      }
    if (crownAt !== null) {
      const f = paletteOf(theme, `${side}k` as 'wk');
      const c = pts[h ? h.crownStep! + 1 : 1];
      for (let i = 0; i < 26; i++) {
        const g = rnd(0, Math.PI * 2);
        ps.push({ x: c.x + Math.cos(g) * S * 0.46, y: c.y + Math.sin(g) * S * 0.46, vx: Math.cos(g) * S * 0.4, vy: -rnd(0.9, 2.2) * S, born: crownAt + rnd(0, 0.35), max: rnd(0.4, 0.7), r: (theme === 'snow' ? rnd(0.08, 0.16) : rnd(0.025, 0.055)) * S, top: true, ember: theme !== 'snow', flake: theme === 'snow', f });
      }
    }
    for (const c of caps) {
      if (theme === 'eye') for (let i = 0; i < 9; i++) ps.push({ x: c.p.x + rnd(-0.3, 0.3) * S, y: c.p.y + rnd(-0.3, 0.3) * S, vx: rnd(-1.6, 0.4) * S, vy: rnd(-0.4, 1.6) * S, born: c.t + 0.06, max: rnd(0.25, 0.45), r: rnd(0.025, 0.05) * S, top: true, ember: true, f: FIRE[side] });
      // splinters thrown up by the antlers
      if (theme === 'deer')
        for (let i = 0; i < 14; i++) ps.push({ x: c.p.x + rnd(-0.25, 0.25) * S, y: c.p.y - rnd(0, 0.3) * S, vx: rnd(-1.5, 1.5) * S, vy: rnd(-2.4, -0.8) * S, born: c.t + 0.07, max: rnd(0.35, 0.6), r: rnd(0.025, 0.055) * S, top: true, ember: true, f: DEER[side] });
      // a snowman hit by a snowball
      if (theme === 'snow')
        for (let i = 0; i < 16; i++) {
          const g = (i / 16) * Math.PI * 2 + rnd(-0.2, 0.2);
          const v = rnd(0.7, 2) * S;
          ps.push({ x: c.p.x, y: c.p.y - 0.15 * S, vx: Math.cos(g) * v, vy: Math.sin(g) * v - 0.5 * S, born: c.t + 0.02, max: rnd(0.35, 0.6), r: (i % 3 === 0 ? rnd(0.1, 0.16) : rnd(0.12, 0.22)) * S, top: true, flake: i % 3 === 0, f: SNOW });
        }
    }

    const end = Math.max(t0(n - 1) + SLIDE + 0.5, crownAt !== null ? crownAt + 0.95 : 0, ...caps.map((c) => c.t + 0.5));
    const ring = (p: V, size: number, rot: number, alpha: number) => {
      if (alpha <= 0) return;
      U.save();
      U.globalAlpha = Math.min(1, alpha);
      U.translate(p.x, p.y);
      if (theme === 'eye') {
        const im = sprite(`ring-${side}`);
        U.rotate(rot);
        if (ready(im)) U.drawImage(im, -size / 2, -size / 2, size, size);
      } else if (theme === 'deer') {
        const f = DEER[side];
        const g = U.createRadialGradient(0, 0, size * 0.1, 0, 0, size * 0.5);
        g.addColorStop(0, rgba(f[0], 0.75));
        g.addColorStop(0.6, rgba(f[1], 0.45));
        g.addColorStop(0.8, rgba(f[0], 0.95));
        g.addColorStop(0.86, rgba(f[1], 0.6));
        g.addColorStop(1, rgba(f[2], 0));
        U.fillStyle = g;
        U.beginPath();
        U.arc(0, 0, size / 2, 0, 7);
        U.fill();
      } else {
        U.rotate(rot);
        const z = S * 0.27;
        for (let i = 0; i < 10; i++) {
          U.rotate(Math.PI / 5);
          U.drawImage(flake(), -z / 2, -size * 0.42 - z / 2, z, z);
        }
      }
      U.restore();
    };
    let raf = 0;
    let start = 0;
    let drawn = 0;
    const frame = (now: number) => {
      if (!start) start = now;
      // ~30 pictures a second are enough for fire (also on 90 / 120 Hz phones, which would otherwise draw 3–4× more)
      if (now - drawn < 24) {
        raf = requestAnimationFrame(frame);
        return;
      }
      drawn = now;
      const t = (now - start) / 1000;
      U.clearRect(0, 0, W, W);
      O.clearRect(0, 0, W, W);
      if (!clawsOnly)
        for (let k = 0; k < n; k++) {
          const a = pts[k];
          const b = pts[k + 1];
          const f = paletteOf(theme, `${side}${kingNow(k) ? 'k' : ''}` as 'w');
          const head = ease((t - t0(k)) / SLIDE);
          const tail = ease((t - t0(k) - 0.16) / (kingNow(k) ? 0.46 : 0.34));
          if (t > t0(k) && head > tail + 0.01) {
            // scorched streak on the board: wide and dim, then a bright core, tapering to the tail
            for (let i = 0; i < 8; i++) {
              const q0 = tail + ((head - tail) * i) / 8;
              const q1 = tail + ((head - tail) * (i + 1)) / 8;
              const w = (i + 1) / 8;
              U.lineCap = 'round';
              for (const [lw, c, al] of (theme === 'deer' ? [[0.34, f[2], 0.2], [0.14, f[1], 0.3]] : [[0.5, f[2], 0.22], [0.28, f[1], 0.5], [0.1, f[0], 0.85]]) as Array<[number, C3, number]>) {
                U.strokeStyle = rgba(c, al * w);
                U.lineWidth = lw * S * (0.25 + 0.75 * w);
                U.beginPath();
                U.moveTo(a.x + (b.x - a.x) * q0, a.y + (b.y - a.y) * q0);
                U.lineTo(a.x + (b.x - a.x) * q1, a.y + (b.y - a.y) * q1);
                U.stroke();
              }
            }
          }
          // ring of fire where it lands
          const u = (t - t0(k) - SLIDE + 0.05) / 0.46;
          if (u > 0 && u < 1 && !(crownAt !== null && Math.abs(t0(k) + SLIDE - crownAt) < 0.02)) ring(b, S * (1.15 + 0.75 * ease(u)), u * 0.9, Math.min(1, u * 6) * (1 - u * u));
        }
      if (crownAt !== null) {
        const u = (t - crownAt) / 0.92;
        const c = pts[h ? h.crownStep! + 1 : 1];
        if (u > 0 && u < 1) {
          ring(c, S * (1.2 + 0.85 * ease(u * 2)), u * 2.6, Math.min(1, u * 8) * (u < 0.6 ? 1 : (1 - u) / 0.4));
          ring(c, S * (1.6 + 1.2 * ease(u)), -u * 1.8, 0.55 * (1 - u));
        }
      }
      if (theme === 'deer' && !clawsOnly)
        // hoof prints left along the way, glowing out one after another
        for (let k = 0; k < n; k++) {
          const a = pts[k];
          const b = pts[k + 1];
          const f = paletteOf(theme, `${side}${kingNow(k) ? 'k' : ''}` as 'w');
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          const m = Math.max(2, Math.round(len / (S * 0.42)));
          for (let i = 1; i < m; i++) {
            const q = i / m;
            const dt = t - t0(k) - q * 0.2;
            if (dt < 0 || dt > 0.62) continue;
            U.save();
            U.globalAlpha = Math.min(1, dt * 14) * (1 - dt / 0.62);
            U.translate(a.x + (b.x - a.x) * q, a.y + (b.y - a.y) * q);
            U.rotate(Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2);
            U.translate((i % 2 ? 0.13 : -0.13) * S, 0);
            for (const e of [-1, 1]) {
              U.fillStyle = rgba(f[2], 0.7);
              U.beginPath();
              U.ellipse(e * 0.048 * S, 0, 0.055 * S, 0.12 * S, e * 0.22, 0, 7);
              U.fill();
              U.fillStyle = rgba(f[0], 1);
              U.beginPath();
              U.ellipse(e * 0.048 * S, 0, 0.032 * S, 0.092 * S, e * 0.22, 0, 7);
              U.fill();
            }
            U.restore();
          }
        }
      if (theme === 'deer')
        // antlers sweeping up from below: two crossing arcs of light
        for (const c of caps) {
          const dt = t - c.t;
          if (dt <= 0 || dt > 0.42) continue;
          const open = ease(dt / 0.16);
          const f = DEER[side];
          O.save();
          O.translate(c.p.x, c.p.y - 0.1 * S);
          O.globalAlpha = dt < 0.18 ? 1 : 1 - (dt - 0.18) / 0.24;
          O.lineCap = 'round';
          for (const e of [-1, 1])
            for (const [lw, col, al] of [[0.17, f[2], 0.5], [0.09, f[1], 0.9], [0.035, f[0], 1]] as Array<[number, C3, number]>) {
              O.strokeStyle = rgba(col, al);
              O.lineWidth = lw * S * (1 - dt * 0.8);
              O.beginPath();
              O.ellipse(e * 0.34 * S, -0.2 * S, 0.44 * S, 0.62 * S, e * 0.35, Math.PI / 2 + e * 0.5, Math.PI / 2 + e * 0.5 - e * Math.PI * 0.62 * open, e > 0);
              O.stroke();
            }
          O.restore();
        }
      let alive = 0;
      for (const p of ps) {
        const k = (t - p.born) / p.max;
        if (k >= 1) continue;
        alive++;
        if (k <= 0) continue;
        const dt = t - p.born;
        const x = p.x + p.vx * dt;
        const y = p.y + p.vy * dt + (p.ember ? S * 1.1 * dt * dt : 0);
        const g = p.top ? O : U;
        if (p.flake) {
          g.save();
          g.globalAlpha = 1 - k * k;
          g.translate(x, y + S * 0.9 * dt * dt);
          g.rotate(dt * 5 + p.r);
          g.drawImage(flake(), -p.r, -p.r, p.r * 2, p.r * 2);
          g.restore();
        } else if (p.ember) {
          g.fillStyle = rgba(k < 0.4 ? p.f[0] : p.f[1], 1 - k);
          g.beginPath();
          g.arc(x, y, p.r * (1 - k * 0.5), 0, 7);
          g.fill();
        } else {
          const r = p.r * (0.7 + 0.6 * k);
          g.globalAlpha = (1 - k) * (k < 0.15 ? k / 0.15 : 1);
          g.drawImage(k < 0.35 ? puff(p.f[0], p.f[1]) : puff(p.f[1], p.f[2]), x - r, y - r, r * 2, r * 2);
          g.globalAlpha = 1;
        }
      }
      // claws: ripped open from the top right, then burning out
      for (const c of theme === 'eye' ? caps : []) {
        const dt = t - c.t;
        if (dt <= 0 || dt > 0.48) continue;
        const im = sprite(`claw-${side}`);
        if (!ready(im)) continue;
        const z = S * (1.5 + Math.min(3, c.hop) * 0.14);
        const hh = (z * im.naturalHeight) / im.naturalWidth;
        const open = ease(dt / 0.13) * 2.1;
        O.save();
        O.translate(c.p.x, c.p.y);
        O.beginPath(); // half-plane moving along the slash direction
        const L = z;
        const e = -1.05 + open;
        O.moveTo(L, -L);
        O.lineTo(L, -L + 2 * L * Math.min(1, e + 1));
        O.lineTo(L - 2 * L * Math.min(1, e + 1), -L);
        if (e < 0.95) O.clip();
        O.globalAlpha = dt < 0.2 ? 1 : 1 - (dt - 0.2) / 0.28;
        const grow = 1 + dt * 0.18;
        O.drawImage(im, (-z * grow) / 2, (-hh * grow) / 2, z * grow, hh * grow);
        O.restore();
      }
      if (t < end || alive > 0) raf = requestAnimationFrame(frame);
      else clear();
    };
    const clear = () => {
      U.clearRect(0, 0, W, W);
      O.clearRect(0, 0, W, W);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      anims.forEach((a) => a.cancel());
      clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trigger]);
  return (
    <>
      <canvas ref={under} className="dfx dfx-under" aria-hidden="true" />
      <canvas ref={over} className="dfx dfx-over" aria-hidden="true" />
    </>
  );
}
