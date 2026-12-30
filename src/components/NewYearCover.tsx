import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { fairOpen } from '../services/fair.ts';
import { myOpenGame } from '../services/online.ts';
import { readJSON, writeJSON } from '../services/localStore.ts';
import { nyBoxSeason, nyCached, nyCoverDue, nyCoverKind, nyCoverSeen, nyMyBox, NY_COVER_OPEN_KEY, NY_EVENT, NY_OPENS_AT } from '../services/newYearBox.ts';

const ART = 'quti/cover-3.webp';

/** letters waiting in my box, as last seen (the box page keeps it fresh) */
export function useNyBadge(): number {
  const [n, setN] = useState(() => nyCached()?.count ?? 0);
  useEffect(() => {
    const on = () => setN(nyCached()?.count ?? 0);
    window.addEventListener(NY_EVENT, on);
    return () => window.removeEventListener(NY_EVENT, on);
  }, []);
  return n;
}

/** The words must end above the box's bow. Phones with large text (Android scales any size) get a smaller font until they do. */
function fitText(win: HTMLElement): void {
  const p = win.querySelector('p')!;
  for (let k = 1; k >= 0.5; k -= 0.04) {
    win.style.setProperty('--k', k.toFixed(2));
    if (p.offsetTop + p.offsetHeight <= win.clientWidth * 0.4) return;
  }
}

const OPEN_KEY = NY_COVER_OPEN_KEY;
type Kind = 'new' | 'send' | 'open';
let checked = false; // the box is read once per app start for the badge, later only when the window is due

/**
 * 🎁 The New Year box window on the Arena (the owner's art). At most once in 5 hours, whatever the player did with it:
 * no box yet → create one; a box with fewer than 3 letters → send the link. Once more when the player's box opens.
 */
export function NewYearCover({ home }: { home: boolean }) {
  const { t } = useI18n();
  const { mode, signedIn, me } = useAuth();
  const known = mode === 'demo' || signedIn;
  const played = !!me && me.wins + me.losses + me.draws > 0;
  const [kind, setKind] = useState<Kind | null>(null);
  const [count, setCount] = useState(0);
  const [back, setBack] = useState(0); // the app came back to the front (Telegram keeps it open for hours)
  useEffect(() => {
    const on = () => document.visibilityState === 'visible' && setBack((n) => n + 1);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  useEffect(() => {
    const now = Date.now();
    if (!home || !known || !nyBoxSeason(now)) return;
    const opened = now >= NY_OPENS_AT;
    const due = !fairOpen(now) && (opened ? !readJSON<boolean>(OPEN_KEY, false) : nyCoverDue(now)); // the Winter Fair window goes first
    if (checked && !due) return;
    checked = true;
    let alive = true;
    void (async () => {
      const b = await nyMyBox();
      const k: Kind | null = !due ? null : b.open ? (b.code ? 'open' : null) : nyCoverKind(b, played);
      if (!k || !alive) return;
      if (mode === 'live' && (await myOpenGame())) return; // a game is waiting: do not stand in the way
      const im = new Image();
      im.src = ART;
      await im.decode();
      // its letters too (small files of our own), but never wait long for them
      const letters = Promise.all(["italic 700 20px 'DAMEO Lora'", "600 20px 'DAMEO Lora'"].map((f) => document.fonts?.load(f))).catch(() => undefined);
      await Promise.race([letters, new Promise((ok) => setTimeout(ok, 1500))]);
      if (!alive) return;
      if (k === 'open') writeJSON(OPEN_KEY, true);
      nyCoverSeen();
      setCount(b.count);
      setKind(k);
    })().catch(() => undefined); // no connection: no badge, no window
    return () => {
      alive = false;
    };
  }, [home, known, played, back]);
  useEffect(() => {
    if (!home) setKind(null);
  }, [home]);
  const win = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!kind) return;
    const fit = () => win.current && fitText(win.current);
    fit();
    void document.fonts?.ready.then(fit);
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [kind]);
  if (!kind) return null;
  const title = kind === 'open' ? t('nyb.openT') : kind === 'new' ? t('nyb.coverT') : count ? t('nyb.fewT', { n: count }) : t('nyb.emptyT');
  return (
    <div className="nyc" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.target === e.currentTarget && setKind(null)}>
      <div className="nyc-win" ref={win}>
        {/* the envelopes fly out of the box and float, snow, sparks: CSS transform and opacity only, so phones stay cool */}
        <div className="nyc-fx" aria-hidden="true">
          <b />
          {[1, 2, 3, 4].map((n) => (
            <span key={n} className={`nyc-e nyc-e${n}`}>
              <img src={`quti/cover-e${n}.webp`} alt="" />
            </span>
          ))}
          {Array.from({ length: 12 }, (_, i) => (
            <i key={i} style={{ left: `${(i * 37 + 5) % 100}%`, ['--s' as string]: `${2 + (i % 3)}px`, animationDuration: `${7 + (i % 5) * 1.3}s`, animationDelay: `${-i * 1.7}s` }} />
          ))}
          {Array.from({ length: 7 }, (_, i) => (
            <u key={i} style={{ left: `${32 + i * 6}%`, ['--x' as string]: `${(i - 3) * 9}px`, animationDuration: `${2.6 + (i % 3) * 0.7}s`, animationDelay: `${-i * 0.9}s` }} />
          ))}
        </div>
        <button className="nyc-x" onClick={() => setKind(null)} aria-label={t('common.close')}>
          ×
        </button>
        <h2>{title}</h2>
        <p>{t(kind === 'open' ? 'nyb.openS' : kind === 'new' ? 'nyb.coverS' : 'nyb.sendS')}</p>
        <button className="nyc-go" onClick={() => navigate(kind === 'send' ? '/quti?send=1' : '/quti')}>
          {t(kind === 'open' ? 'nyb.openB' : kind === 'new' ? 'nyb.coverB' : 'nyb.sendB')}
        </button>
      </div>
    </div>
  );
}
