import { useEffect, useState } from 'react';
import { FATES, SPIN_MS, type Fate } from '../services/fateWheel.ts';
import { useT, type TKey } from '../i18n/index.tsx';
import { quizSound } from '../services/sound.ts';

const SEG = 360 / FATES.length;
const pt = (deg: number, r: number) => `${(50 + r * Math.sin((deg * Math.PI) / 180)).toFixed(2)} ${(50 - r * Math.cos((deg * Math.PI) / 180)).toFixed(2)}`;
const TURNS = 5;

/** the wheel: the owner's golden ring stands still, only the disc turns (one CSS transform, nothing runs while it waits) */
export function FateWheel({ result, label }: { result: Fate | null; label: string }) {
  const t = useT();
  const [deg, setDeg] = useState(0);
  useEffect(() => {
    if (!result) return;
    const i = FATES.findIndex((f) => f.id === result);
    const end = TURNS * 360 - i * SEG + (Math.random() - 0.5) * SEG * 0.6;
    const raf = requestAnimationFrame(() => setDeg(end));
    // a tick whenever a border passes the pointer, slower and slower (about the same easing as the disc)
    const n = 18;
    const ids = Array.from({ length: n }, (_, k) => window.setTimeout(() => quizSound('tick'), SPIN_MS * 0.93 * (1 - Math.pow(1 - (k + 1) / n, 0.42))));
    return () => {
      cancelAnimationFrame(raf);
      ids.forEach((id) => window.clearTimeout(id));
    };
  }, [result]);
  return (
    <div className="wh-wheel" role="img" aria-label={label}>
      <svg className="wh-disc" viewBox="0 0 100 100" style={{ transform: `rotate(${deg}deg)`, transitionDuration: `${SPIN_MS}ms` }} aria-hidden="true">
        <defs>
          {FATES.map((f) => (
            <radialGradient key={f.id} id={`wh-${f.id}`} cx="50" cy="50" r="50" gradientUnits="userSpaceOnUse">
              <stop offset="0.15" stopColor={f.to} />
              <stop offset="1" stopColor={f.from} />
            </radialGradient>
          ))}
        </defs>
        {FATES.map((f, i) => (
          <g key={f.id}>
            <path d={`M50 50 L${pt(i * SEG - SEG / 2, 50)} A50 50 0 0 1 ${pt(i * SEG + SEG / 2, 50)}Z`} fill={`url(#wh-${f.id})`} stroke="#f3c65a" strokeWidth="1.1" />
            <g transform={`rotate(${i * SEG} 50 50)`} textAnchor="middle">
              <text className="wh-name" x="50" y="12.5" fontSize="6.4">
                {t(`wh.s.${f.id}` as TKey)}
              </text>
              <image href={`event/i-${f.id}.webp`} x="40.5" y="15.5" width="19" height="19" />
            </g>
          </g>
        ))}
        <circle cx="50" cy="50" r="7.5" fill="#8a5410" stroke="#ffdf86" strokeWidth="2.2" />
        <path d="M50 44 L51.5 48.5 L56 50 L51.5 51.5 L50 56 L48.5 51.5 L44 50 L48.5 48.5Z" fill="#ffe9a8" />
      </svg>
      <img src="event/wheel-ring.webp" alt="" aria-hidden="true" />
      <svg className="wh-pointer" viewBox="0 0 20 26" aria-hidden="true">
        <path d="M10 25 L2 7 Q10 -1 18 7Z" fill="#ffd45e" stroke="#7a4a08" strokeWidth="1.4" />
        <path d="M10 15 L6.5 9 L10 5 L13.5 9Z" fill="#2563eb" stroke="#0b1f66" strokeWidth="0.8" />
      </svg>
    </div>
  );
}
