import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/index.tsx';
import { NY_OPENS_AT } from '../services/newYearBox.ts';
import { readJSON, writeJSON } from '../services/localStore.ts';
import { tg } from '../services/telegram.ts';

const KEY = 'dameo.ny.salute';
const TILL = Date.UTC(2027, 0, 2) - 5 * 3600_000; // whoever comes in on 1 January still sees it, once
const LAST = 11_500; // ms, then everything is removed
/** t.me/Dameo_game?startapp=salyut — the owner's preview before the night; it is not counted as seen */
const PREVIEW = /^salyut$/i.test(tg?.initDataUnsafe?.start_param ?? '');

type P = { x: number; y: number; vx: number; vy: number; age: number; life: number; c: string; w: number; g: number; drag: number; to?: [number, number] };
type Rocket = { x: number; y0: number; y: number; t0: number; ms: number; kind: number; c: string };

const COLORS = ['#ffd36b', '#ff6b7d', '#7fc4ff', '#8dffc0', '#d79bff', '#fff1c9', '#ff9d4d'];
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]!;

/** the points of "2027", in a box 1 wide */
function digits(): Array<[number, number]> {
  const c = document.createElement('canvas');
  c.width = 240;
  c.height = 90;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.font = '900 96px Arial, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('2027', 120, 48, 236);
  const d = x.getImageData(0, 0, 240, 90).data;
  const all: Array<[number, number]> = [];
  for (let j = 0; j < 90; j += 4) for (let i = 0; i < 240; i += 4) if (d[(j * 240 + i) * 4 + 3]! > 128) all.push([i / 240 - 0.5, (j - 45) / 240]);
  return all;
}

/** One light canvas for ~11 seconds: no libraries, no pictures, capped size, stopped and removed at the end (phones stay cool). */
function show(cv: HTMLCanvasElement, done: () => void): () => void {
  const k = Math.min(window.devicePixelRatio || 1, 1.5);
  const W = window.innerWidth;
  const H = window.innerHeight;
  cv.width = W * k;
  cv.height = H * k;
  const g = cv.getContext('2d')!;
  g.scale(k, k);
  g.lineCap = 'round';
  g.globalCompositeOperation = 'lighter';
  const S = Math.min(W, 520);
  const ps: P[] = [];
  const flashes: Array<{ x: number; y: number; age: number; c: string }> = [];
  // [ms, x, height, kind]  0 ball, 1 ring, 2 golden willow, 3 "2027"
  const plan: Array<[number, number, number, number]> = [
    [150, 0.5, 0.26, 0], [900, 0.22, 0.34, 1], [1250, 0.78, 0.22, 0], [1900, 0.5, 0.18, 2],
    [2700, 0.5, 0.3, 3],
    [4500, 0.16, 0.2, 0], [4900, 0.85, 0.24, 1], [5700, 0.3, 0.14, 2], [6200, 0.72, 0.16, 0],
    [7100, 0.2, 0.26, 0], [7300, 0.5, 0.16, 1], [7500, 0.8, 0.28, 0], [7800, 0.35, 0.34, 0], [8000, 0.65, 0.2, 2],
  ];
  const rockets: Rocket[] = [];
  const burst = (r: Rocket) => {
    flashes.push({ x: r.x, y: r.y, age: 0, c: r.c });
    if (r.kind === 3) {
      const size = Math.min(W * 0.82, 420);
      for (const [dx, dy] of digits()) ps.push({ x: r.x, y: r.y, vx: 0, vy: 0, age: 0, life: 3600 + Math.random() * 700, c: Math.random() < 0.75 ? '#ffd989' : '#fff6dc', w: 2.7, g: 0, drag: 0, to: [W / 2 + dx * size, r.y + dy * size] });
      return;
    }
    const n = r.kind === 1 ? 60 : 120;
    const c2 = pick(COLORS);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.1;
      const v = r.kind === 1 ? S * 0.00072 : S * 0.00082 * Math.sqrt(Math.random()) + S * 0.00006;
      const gold = r.kind === 2;
      ps.push({ x: r.x, y: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: (gold ? 2100 : 1350) + Math.random() * 500, c: gold ? '#ffcf70' : i % 3 ? r.c : c2, w: gold ? 2.2 : 3, g: gold ? 0.00013 : 0.00008, drag: 0.0017 });
    }
  };
  let t = 0;
  let last = performance.now();
  let id = 0;
  const frame = (now: number) => {
    const dt = Math.min(now - last, 40); // a pause (app in the background) does not skip the show
    last = now;
    t += dt;
    g.clearRect(0, 0, W, H);
    while (plan.length && plan[0]![0] <= t) {
      const [, x, y, kind] = plan.shift()!;
      rockets.push({ x: x * W, y0: H + 10, y: H * y, t0: t, ms: 620, kind, c: kind === 3 ? '#ffd36b' : pick(COLORS) });
    }
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i]!;
      const q = (t - r.t0) / r.ms;
      if (q >= 1) {
        rockets.splice(i, 1);
        burst(r);
        continue;
      }
      const at = (z: number) => r.y0 + (r.y - r.y0) * (1 - (1 - Math.max(0, z)) ** 2);
      g.globalAlpha = 0.9;
      g.strokeStyle = '#ffe2a6';
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(r.x, at(q));
      g.lineTo(r.x, at(q - 0.12));
      g.stroke();
    }
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i]!;
      f.age += dt;
      if (f.age > 260) {
        flashes.splice(i, 1);
        continue;
      }
      const R = S * 0.3;
      const gr = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, R);
      gr.addColorStop(0, f.c);
      gr.addColorStop(1, 'transparent');
      g.globalAlpha = 0.55 * (1 - f.age / 260);
      g.fillStyle = gr;
      g.fillRect(f.x - R, f.y - R, R * 2, R * 2);
    }
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i]!;
      p.age += dt;
      if (p.age >= p.life) {
        ps[i] = ps[ps.length - 1]!;
        ps.pop();
        continue;
      }
      const left = 1 - p.age / p.life;
      g.fillStyle = g.strokeStyle = p.c;
      if (p.to) {
        const e = 1 - (1 - Math.min(1, p.age / 650)) ** 3;
        const x = p.x + (p.to[0] - p.x) * e;
        const y = p.y + (p.to[1] - p.y) * e + (left < 0.25 ? (0.25 - left) * 60 : 0);
        g.globalAlpha = Math.min(1, left * 3) * (0.65 + 0.35 * Math.sin(p.age / 90 + i));
        g.beginPath();
        g.arc(x, y, p.w * 0.85, 0, 7);
        g.fill();
        continue;
      }
      const slow = Math.exp(-p.drag * dt);
      p.vx *= slow;
      p.vy = p.vy * slow + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      g.globalAlpha = Math.min(1, left * 1.6);
      g.lineWidth = p.w;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x - p.vx * (p.g > 0.0001 ? 190 : 110), p.y - p.vy * (p.g > 0.0001 ? 190 : 110));
      g.stroke();
      if (i % 3 === 0) {
        // a white, twinkling head on every third spark
        g.globalAlpha *= 0.4 + 0.6 * Math.abs(Math.sin(p.age / 70 + i));
        g.fillStyle = '#fff';
        g.fillRect(p.x - 1.3, p.y - 1.3, 2.6, 2.6);
      }
    }
    if (t < LAST) id = requestAnimationFrame(frame);
    else done();
  };
  id = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(id);
}

/**
 * 🎆 New Year fireworks over any page, once per phone (owner, 31 Dec 2026): live at 23:59 for whoever is inside, and at the
 * first opening after it. Touches go through, so nothing is blocked. Never over a running game: it waits until the player leaves it.
 */
export function NewYearSalute({ busy }: { busy: boolean }) {
  const { t } = useI18n();
  const [on, setOn] = useState(false);
  const shown = useRef(false);
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (busy) setOn(false); // a game has started: the show gives way at once
    if (busy || shown.current) return;
    let timer = 0;
    const check = () => {
      window.clearTimeout(timer);
      const now = Date.now();
      if (shown.current || document.visibilityState !== 'visible') return;
      if (!PREVIEW && (now >= TILL || readJSON<boolean>(KEY, false))) return;
      if (!PREVIEW && now < NY_OPENS_AT) {
        if (NY_OPENS_AT - now < 12 * 3600_000) timer = window.setTimeout(check, NY_OPENS_AT - now + 50);
        return;
      }
      shown.current = true;
      if (!PREVIEW) writeJSON(KEY, true);
      setOn(true);
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [busy]);
  useEffect(() => {
    if (!on || !cv.current) return;
    const end = () => setOn(false);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const id = window.setTimeout(end, 5000); // the greeting alone
      return () => window.clearTimeout(id);
    }
    return show(cv.current, end);
  }, [on]);
  if (!on || busy) return null;
  return (
    <div className="nys" role="status">
      <canvas ref={cv} aria-hidden="true" />
      <p>{t('nys.hi')}</p>
    </div>
  );
}
