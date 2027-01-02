import type { ReactNode } from 'react';
import { LuInbox, LuTriangleAlert } from 'react-icons/lu';
import { useT } from '../i18n/index.tsx';
import { LogoMark } from './Logo.tsx';
import { isIceFire, isWinter } from '../services/season.ts';

export function Spinner({ label }: { label?: string }) {
  const t = useT();
  return (
    <div className="state" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span className="state-text">{label ?? t('common.loading')}</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const t = useT();
  return (
    <div className="state state-error" role="alert">
      <LuTriangleAlert className="state-icon" />
      <div className="state-text">{message ?? t('common.error')}</div>
      {onRetry && (
        <button className="btn btn-ghost" onClick={onRetry}>
          {t('common.retry')}
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="state">
      <LuInbox className="state-icon" />
      <div className="state-title">{title}</div>
      {hint && <div className="state-text">{hint}</div>}
      {action}
    </div>
  );
}

/** a few dozen snowflakes, placed once (fixed seeds, so every boot looks the same and nothing re-renders) */
const FLAKES = Array.from({ length: 34 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
  return { left: r(1) * 100, size: 2 + r(2) * 4, dur: 6 + r(3) * 7, delay: -r(4) * 12, drift: (r(5) - 0.5) * 60, op: 0.35 + r(6) * 0.55 };
});

/** Season 03: a few ice splinters sink on the left, a few sparks rise on the right (fixed places, transform only) */
const BITS = FLAKES.slice(0, 16).map((f, i) => {
  const fire = i % 2 === 1;
  return { ...f, fire, left: fire ? 62 + f.left * 0.36 : f.left * 0.36, drift: fire ? -Math.abs(f.drift) / 2 : f.drift / 2 };
});

/** Winter Season 02 intro: the owner's winter art (frosty D, the moon, the lantern, ice pieces), falling snow
 * and a gold bar that fills while the app gets ready (shown at least ~2.6 s). The art box keeps the picture's
 * proportions and covers the screen, so the bar always sits exactly where the picture has it. */
function WinterSplash() {
  return (
    <div className="splash splash-winter" role="status" aria-live="polite" aria-label="DAMEO">
      <div className="spw2-art" aria-hidden="true">
        <span className="spw2-glow" />
        <span className="spw2-lamp" />
        <span className="spw2-bar">
          {/* continues where the boot copy in index.html got to (both count from the page start) */}
          <span style={{ animationDelay: `-${Math.round(performance.now())}ms` }} />
        </span>
      </div>
      <div className="spw-snow" aria-hidden="true">
        {(isIceFire() ? BITS : FLAKES).map((f, i) => (
          <i
            key={i}
            className={'fire' in f ? (f.fire ? 's3-spark' : 's3-shard') : undefined}
            style={{
              left: `${f.left}%`,
              width: f.size,
              height: f.size,
              opacity: f.op,
              animationDuration: `${f.dur}s`,
              animationDelay: `${f.delay}s`,
              ['--dx' as string]: `${f.drift}px`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

/** Full-screen intro while the app boots: glowing mark with an orbit, the wordmark and the motto. */
export function SplashLoader() {
  if (isWinter()) return <WinterSplash />;
  return (
    <div className="splash" role="status" aria-live="polite" aria-label="DAMEO">
      <div className="splash-glow" aria-hidden="true" />
      <div className="splash-mark">
        <span className="splash-orbit" aria-hidden="true" />
        <LogoMark size={84} />
      </div>
      <div className="splash-word" aria-hidden="true">
        DAMEO
      </div>
      <div className="splash-tag">Every Move Matters.</div>
      <div className="splash-bar" />
    </div>
  );
}

export function DemoBadge({ label }: { label: string }) {
  return <span className="badge badge-demo">{label}</span>;
}
