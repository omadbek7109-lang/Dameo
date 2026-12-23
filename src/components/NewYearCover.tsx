import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { fairOpen } from '../services/fair.ts';
import { readJSON, writeJSON } from '../services/localStore.ts';
import { nyBoxSeason, nyCached, nyMyBox, NY_EVENT, NY_OPENS_AT } from '../services/newYearBox.ts';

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

const KEY = 'dameo.ny.cover';
type Kind = 'new' | 'open';
let checked = false; // one look per app start

function due(now = Date.now()): Kind | null {
  if (!nyBoxSeason(now) || fairOpen(now)) return null; // the Winter Fair window goes first while the fair is on
  const seen = readJSON<Kind[]>(KEY, []);
  const made = nyCached()?.made === true;
  if (now >= NY_OPENS_AT) return made && !seen.includes('open') ? 'open' : null;
  return !made && !seen.includes('new') ? 'new' : null;
}

/** 🎁 The New Year box window on the Arena: once for everyone, and once more when the player's own box opens. */
export function NewYearCover({ home }: { home: boolean }) {
  const { t } = useI18n();
  const { mode, signedIn } = useAuth();
  const known = mode === 'demo' || signedIn;
  const [kind, setKind] = useState<Kind | null>(null);
  useEffect(() => {
    if (checked || !home || !known || !nyBoxSeason()) return;
    checked = true;
    let alive = true;
    // once per app start: my box as the server knows it (fresh badge; also right on a new phone), then the window if due
    void nyMyBox().then(
      () => {
        const k = due();
        if (!k || !alive) return;
        const im = new Image();
        im.onload = () => {
          if (!alive) return;
          writeJSON(KEY, [...readJSON<Kind[]>(KEY, []), k]);
          setKind(k);
        };
        im.src = 'quti/bg.jpg';
      },
      () => undefined, // no connection or the server is not updated yet: no badge, no window
    );
    return () => {
      alive = false;
    };
  }, [home, known]);
  useEffect(() => {
    if (!home) setKind(null);
  }, [home]);
  if (!kind) return null;
  return (
    <div className="nyc" role="dialog" aria-modal="true" aria-label={t('nyb.coverT')} onClick={(e) => e.target === e.currentTarget && setKind(null)}>
      <div className="nyc-win">
        <button className="nyc-x" onClick={() => setKind(null)} aria-label={t('common.close')}>
          ×
        </button>
        <h2>{t(kind === 'open' ? 'nyb.openT' : 'nyb.coverT')}</h2>
        <p>{t(kind === 'open' ? 'nyb.openS' : 'nyb.coverS')}</p>
        <button className="nyc-go" onClick={() => navigate('/quti')}>
          {t(kind === 'open' ? 'nyb.openB' : 'nyb.coverB')}
        </button>
      </div>
    </div>
  );
}
