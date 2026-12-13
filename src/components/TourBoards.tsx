import { useEffect, useState } from 'react';
import { LuCrown, LuTrophy, LuZap } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { Link } from '../router.tsx';
import { db } from '../services/supabase.ts';
import { Tournaments } from '../pages/Tournaments.tsx';
import { Avatar } from './Avatar.tsx';

/**
 * Winter "Turnirlar" (server: migration 0071): ⚡ Dameo Daily (the existing daily board) and the winners of the last 7 days.
 * The 🧸 "Taklif chempioni" (most friends invited) tournament was removed on 14 Dec 2026.
 */
type Sub = 'daily' | 'winners';

interface WinnerCell {
  user_id: string;
  username: string;
  points: number;
  avatar?: string;
}
interface WinnerDay {
  day: string;
  daily: WinnerCell | null;
}

export function TourBoards() {
  const { t } = useI18n();
  const [sub, setSub] = useState<Sub>(() => {
    const q = new URLSearchParams(location.hash.split('?')[1] ?? '').get('sub');
    return q === 'winners' ? q : 'daily';
  });
  const subs: Array<{ id: Sub; label: string; Icon: typeof LuTrophy }> = [
    { id: 'daily', label: t('wlb.subDaily'), Icon: LuZap },
    { id: 'winners', label: t('wlb.subWinners'), Icon: LuCrown },
  ];
  return (
    <div className="wlb-tours">
      <div className="wlb-subs" role="tablist">
        {subs.map(({ id, label, Icon }) => (
          <button key={id} type="button" role="tab" aria-selected={sub === id} className={`wlb-sub ${sub === id ? 'is-on' : ''}`} onClick={() => setSub(id)}>
            <Icon aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
      {sub === 'daily' ? <Tournaments embedded /> : <Winners />}
    </div>
  );
}

function Winners() {
  const { t, num } = useI18n();
  const { mode } = useAuth();
  const [days, setDays] = useState<WinnerDay[]>([]);
  useEffect(() => {
    if (mode !== 'live') return;
    db.rpc<WinnerDay[]>('tour_winners').then((d) => setDays(d ?? []), () => setDays([]));
  }, [mode]);
  const cell = (kind: 'daily', c: WinnerCell | null, yesterday: boolean) => (
    <span key={kind} className={`wlb-win-cell ${c ? '' : 'is-empty'}`}>
      <span className="wlb-win-kind"><LuZap aria-hidden="true" /></span>
      {c ? (
        <Link to={`/profile/${c.user_id}`} className="wlb-win-who">
          <Avatar userId={c.user_id} name={c.username} seed={c.avatar ?? c.username} size={22} />
          <span className="wlb-win-name">{c.username}</span>
          <small>{t('wlb.pts') + ' ' + num(c.points)}</small>
        </Link>
      ) : (
        <span className="wlb-win-who muted">{yesterday ? t('wlb.choosing') : '—'}</span>
      )}
      {c && <span className="wlb-win-bear">🧸</span>}
    </span>
  );
  return (
    <section className="wlb-day wlb-winners">
      <header className="wlb-day-head">
        <span className="wlb-day-ico" aria-hidden="true">
          <LuTrophy />
        </span>
        <span className="wlb-day-titles">
          <strong>{t('wlb.winnersTitle')}</strong>
          <span>{t('wlb.winnersSub')}</span>
        </span>
        <img className="wlb-day-cup" src="winter/cup.webp" alt="" aria-hidden="true" />
      </header>
      {days.length === 0 ? (
        <p className="wlb-day-empty">{t('wlb.winnersEmpty')}</p>
      ) : (
        <ol className="wlb-win-days">
          {days.map((d, i) => (
            <li key={d.day} className="wlb-win-day">
              <span className="wlb-win-date">
                {d.day.slice(8)}.{d.day.slice(5, 7)}
              </span>
              {cell('daily', d.daily, i === 0)}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
