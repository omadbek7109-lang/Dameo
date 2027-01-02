import { useEffect, useRef, useState } from 'react';
import { LuArrowRight } from 'react-icons/lu';
import { useI18n, type TKey } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { appActive, openTelegramUrl } from '../services/telegram.ts';
import { nyBoxSeason } from '../services/newYearBox.ts';
import { recapSeason } from '../services/yearRecap.ts';
import { isIceFire, PASS_S3_FROM } from '../services/season.ts';
import { FLECT_STARS_BOT } from './FlectBanner.tsx';

const EVERY_MS = 6000;
// slide about a minute, then rest (a swipe still works) — endless sliding keeps the phone drawing
const MAX_AUTO = 10;

interface Slide {
  id: string;
  /** own picture for the whole banner; none → the page's winter background shows through */
  bg?: string;
  /** Season 03 art with soft edges of its own: stands on the search plate over the page background */
  art?: string;
  badge: TKey;
  t1: TKey;
  t2: TKey;
  sub: TKey;
  btn: TKey;
  go: () => void;
}

const openBot = (url: string) => {
  if (!openTelegramUrl(url)) window.open(url, '_blank', 'noopener,noreferrer');
};

const ALL_SLIDES: Slide[] = [
  { id: 'yil', bg: 'winter/hero-yil.webp', badge: 'yr.badge', t1: 'yr.h1', t2: 'yr.h2', sub: 'yr.hs', btn: 'yr.hb', go: () => navigate('/yil') },
  { id: 'quti', bg: 'winter/hero-quti.webp', badge: 'nyb.badge', t1: 'nyb.t1', t2: 'nyb.t2', sub: 'nyb.sub', btn: 'nyb.btn', go: () => navigate('/quti') },
  { id: 'season', badge: 'wn.badge', t1: 'wn.title1', t2: 'wn.title2', sub: 'wn.sub', btn: 'wn.more', go: () => navigate('/pass') },
  { id: 'bookly', bg: 'winter/hero-bookly.webp', badge: 'wnb.booklyBadge', t1: 'wnb.bookly1', t2: 'wnb.bookly2', sub: 'wnb.booklySub', btn: 'wnb.booklyBtn', go: () => openBot('https://t.me/Booklym_app_Bot') },
  { id: 'flect', bg: 'winter/hero-flect.webp', badge: 'wnb.flectBadge', t1: 'wnb.flect1', t2: 'wnb.flect2', sub: 'wnb.flectSub', btn: 'wnb.flectBtn', go: () => openBot(`https://t.me/${FLECT_STARS_BOT}`) },
];
const S3_SLIDE: Slide = { id: 's3', art: 's3/hero.webp', badge: Date.now() < Date.parse(PASS_S3_FROM) ? 's3.badgeSoon' : 's3.badge', t1: 's3.t1', t2: 's3.t2', sub: 's3.sub', btn: 's3.btn', go: () => navigate('/pass') };
const S3 = isIceFire();
/** the partner slides in the Season 03 look, with shorter texts */
const S3_LOOK: Record<string, Partial<Slide>> = {
  bookly: { bg: undefined, art: 's3/hero-bookly.webp', badge: 's3.bBadge', t1: 's3.b1', t2: 's3.b2', sub: 's3.bSub', btn: 's3.bBtn' },
  flect: { bg: undefined, art: 's3/hero-flect.webp', badge: 's3.fBadge', t1: 's3.f1', t2: 's3.f2', sub: 's3.fSub', btn: 's3.fBtn' },
};
const SLIDES = [...(S3 ? [S3_SLIDE] : []), ...ALL_SLIDES.map((x) => (S3 && S3_LOOK[x.id] ? { ...x, ...S3_LOOK[x.id] } : x))].filter(
  (s) => (s.id !== 'quti' || nyBoxSeason()) && (s.id !== 'yil' || recapSeason()) && !(S3 && s.id === 'season'),
);

/** Winter Arena banner: the season slide plus partner ads (Bookly, FLECT STARS) in the same look, sliding by themselves. */
export function WinterHero() {
  const { t } = useI18n();
  const [i, setI] = useState(0);
  const steps = useRef(0);
  const paused = useRef(false);
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (steps.current >= MAX_AUTO) return window.clearInterval(id);
      if (paused.current || document.hidden || !appActive()) return;
      steps.current += 1;
      setI((v) => (v + 1) % SLIDES.length);
    }, EVERY_MS);
    return () => window.clearInterval(id);
  }, []);

  const go = (n: number) => setI((n + SLIDES.length) % SLIDES.length);
  const s = SLIDES[i];

  return (
    <section
      className={`wn-hero wn-hero-car wn-slide-${s.id} ${s.art ? 'has-s3-art' : ''}`}
      aria-roledescription="carousel"
      onTouchStart={(e: { touches: ArrayLike<{ clientX: number }> }) => {
        paused.current = true;
        touchX.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e: { changedTouches: ArrayLike<{ clientX: number }> }) => {
        paused.current = false;
        const x0 = touchX.current;
        touchX.current = null;
        if (x0 === null) return;
        const dx = e.changedTouches[0].clientX - x0;
        if (Math.abs(dx) > 40) {
          steps.current = MAX_AUTO; // the player took over: stop auto-sliding
          go(i + (dx < 0 ? 1 : -1));
        }
      }}
    >
      <span className="wn-hero-bgs" aria-hidden="true">
        {SLIDES.filter((x) => x.art).map((x) => (
          <span key={x.id} className={`s3-hero-art s3-art-${x.id} ${x.id === s.id ? 'is-on' : ''}`} style={{ backgroundImage: `url('${x.art}')` }} />
        ))}
        {SLIDES.filter((x) => x.bg).map((x) => (
          <span key={x.id} className={`wn-hero-bg ${x.id === s.id ? 'is-on' : ''}`} style={{ backgroundImage: `url('${x.bg}')` }} />
        ))}
      </span>
      <span key={s.id} className="wn-hero-copy">
        <span className="wn-hero-badge">{s.id === 'season' ? `❄ ${t(s.badge)}` : s.id === 's3' ? `❄️🔥 ${t(s.badge)}` : t(s.badge)}</span>
        <span className="wn-hero-title">
          <span>{t(s.t1)}</span>
          {s.id === 's3' && <i>{t('s3.and')}</i>}
          <span>{t(s.t2)}</span>
        </span>
        <span className="wn-hero-sub">{t(s.sub)}</span>
        <button type="button" className="wn-hero-btn" onClick={s.go}>
          {t(s.btn)} <LuArrowRight aria-hidden="true" />
        </button>
      </span>
      <span className="wn-hero-dots" role="tablist">
        {SLIDES.map((x, n) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={n === i}
            aria-label={t(x.badge)}
            className={n === i ? 'is-on' : ''}
            onClick={() => {
              steps.current = MAX_AUTO;
              go(n);
            }}
          />
        ))}
      </span>
    </section>
  );
}
