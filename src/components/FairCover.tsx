import { useEffect, useState } from 'react';
import { LuChevronsRight, LuClock } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { countdown, FAIR, fairEndsAt, fairState, type FairKind } from '../services/fair.ts';
import { readJSON, writeJSON } from '../services/localStore.ts';
import { myOpenGame } from '../services/online.ts';

const COVER_ART = 'promo/fair-window.webp';
const SEEN_KEY = 'dameo.fair.cover';
const AGAIN_MS = 3 * 3600_000; // coming back to the app within 3 hours does not show it again
const BEFORE_MS = 2 * 86400_000; // it also announces the fair during the last 2 days before it opens

/** one check per app start: returning to the Arena from another page never brings the cover back */
let checked = false;

function due(now: number): boolean {
  const state = fairState(now);
  if (state === 'closed') return false;
  if (state === 'soon' && FAIR.start - now > BEFORE_MS) return false;
  return now - readJSON<number>(SEEN_KEY, 0) > AGAIN_MS;
}

/** ❄️ Winter Fair window at the app start (the owner's art): a tap opens the fair, X closes it; the app stays blurred behind. */
export function FairCover({ home }: { home: boolean }) {
  const { t } = useI18n();
  const { me, mode, signedIn } = useAuth();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let alive = true;
    // shown only when its picture is ready, so nobody looks at an empty page
    const show = () => {
      const load = (src: string) =>
        new Promise<void>((ok, no) => {
          const im = new Image();
          im.onload = () => ok();
          im.onerror = no;
          im.src = src;
        });
      void Promise.all([COVER_ART, 'promo/fair-title.webp', 'promo/fair-btn.webp'].map(load)).then(() => {
        if (!alive) return;
        writeJSON(SEEN_KEY, Date.now());
        setNow(Date.now());
        setOpen(true);
      }, () => undefined);
    };
    if (!checked) {
      checked = true;
      // opened by a room / friend link, or with a game waiting: the cover must not stand in the way
      if (home && due(Date.now())) {
        if (mode === 'live' && signedIn && me) void myOpenGame().then((g) => !g && alive && show(), () => undefined);
        else show();
      }
    }
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      clearInterval(id);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = before;
    };
  }, [open]);
  useEffect(() => {
    if (!home && open && !window.location.hash.startsWith('#/shop')) setOpen(false); // the app moved on (a friend joined the room)
  }, [home]);

  if (!open) return null;
  const on = fairState(now) === 'open';
  const go = (tab?: FairKind) => {
    setOpen(false);
    navigate(`/shop?cat=fair${tab ? `&tab=${tab}` : ''}`);
  };
  const tiles: Array<[FairKind, string, string]> = [
    ['piece', 'sets', t('fair.sets')],
    ['board', 'boards', t('fair.boards')],
    ['frame', 'frames', t('fair.frames')],
  ];
  return (
    <div className="fcv" role="dialog" aria-modal="true" aria-label={t('fair.title')}>
      <div className="fcv-win">
        <img className="fcv-art" src={COVER_ART} alt="" />
        <span className="fcv-brand" aria-hidden="true">
          DAMEO
        </span>
        <img className="fcv-title" src="promo/fair-title.webp" alt={t('fair.title')} />
        <button className="fcv-tap" onClick={() => go()} aria-label={t('fair.go')} tabIndex={-1} />
        <div className="fcv-foot">
          <div className="fcv-tiles">
            {tiles.map(([k, icon, label]) => (
              <button key={k} onClick={() => go(k)}>
                <img src={`promo/fair-i-${icon}.webp`} alt="" />
                {label}
              </button>
            ))}
          </div>
          <span className="fcv-timer">
            <LuClock aria-hidden="true" /> {on ? t('fair.endsIn') : t('fair.startsIn')} <b>{countdown((on ? fairEndsAt(now) : FAIR.start) - now, t('fair.day'))}</b>
          </span>
          <button className="fcv-go" onClick={() => go()}>
            {t('fair.go')} <LuChevronsRight aria-hidden="true" />
          </button>
        </div>
        <button className="fcv-x" onClick={() => setOpen(false)} aria-label={t('common.close')}>
          <img src="promo/fair-x.webp" alt="" />
        </button>
      </div>
    </div>
  );
}
