import { useId, useState } from 'react';
import { Modal } from './Modal.tsx';
import { LEAGUES, leagueOf, leagueProgress, type League } from '../services/leagues.ts';
import { useI18n, type TKey } from '../i18n/index.tsx';

/** A shield with a star in the league's colours (inline SVG, no image request). */
export function LeagueShield({ league, size = 40 }: { league: League; size?: number }) {
  const id = useId().replace(/:/g, '');
  const [a, b, c] = league.colors;
  const top = league.key === 'master' || league.key === 'diamond';
  return (
    <svg className="league-shield" width={size} height={size * 1.12} viewBox="0 0 50 56" aria-hidden="true">
      <defs>
        <linearGradient id={`ls-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset=".5" stopColor={b} />
          <stop offset="1" stopColor={c} />
        </linearGradient>
        <linearGradient id={`li-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b1d8f" />
          <stop offset="1" stopColor="#1a0b45" />
        </linearGradient>
      </defs>
      <path d="M25 2 L46 9 V26 C46 40 37 49 25 54 C13 49 4 40 4 26 V9 Z" fill={`url(#ls-${id})`} />
      <path d="M25 7 L41 12.5 V26 C41 37 34 44.5 25 48.5 C16 44.5 9 37 9 26 V12.5 Z" fill={`url(#li-${id})`} />
      <path d="M25 15 l3.6 7.4 8.1 1.2 -5.9 5.7 1.4 8.1 -7.2 -3.8 -7.2 3.8 1.4 -8.1 -5.9 -5.7 8.1 -1.2z" fill={`url(#ls-${id})`} />
      {top && <path d="M17 6 l3 -5 5 4 5 -4 3 5 z" fill={`url(#ls-${id})`} />}
    </svg>
  );
}

/** Shield + league name + "N to <next>" with a bar; tap opens the list of all leagues. */
export function LeagueBadge({ rating, topPct, size = 40, compact = false }: { rating: number; topPct?: number | null; size?: number; compact?: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const league = leagueOf(rating);
  const prog = leagueProgress(rating);
  const short = (k: string) => t(`league.short.${k}` as TKey);
  return (
    <>
      <button type="button" className={`league-badge league-${league.key} ${compact ? 'league-compact' : ''}`} onClick={() => setOpen(true)} aria-label={t('league.listTitle')}>
        <img className={`league-shield league-img-${league.key}`} src="boards/v6/shield-laurel.webp" alt="" width={size} height={Math.round(size * 1.1)} />
        <span className="league-text">
          <span className="league-name">{t(`league.${league.key}` as TKey)}</span>
          {prog ? (
            <>
              <span className="league-next">{t('league.toNext', { name: short(prog.next.key), n: prog.left.toLocaleString('en-US') })}</span>
              <span className="league-bar"><i style={{ width: `${Math.round(prog.frac * 100)}%` }} /></span>
            </>
          ) : (
            topPct != null && <span className="league-top">{t('league.top', { n: topPct })}</span>
          )}
        </span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={t('league.listTitle')}>
        <ul className="league-list">
          {[...LEAGUES].reverse().map((l) => (
            <li key={l.key} className={l.key === league.key ? 'is-me' : ''}>
              <img className={`league-shield league-img-${l.key}`} src="boards/v6/shield-laurel.webp" alt="" width={30} height={33} />
              <span className="league-list-main">
                <b>{t(`league.${l.key}` as TKey)}</b>
                <small>{t(`league.desc.${l.key}` as TKey)}</small>
              </span>
              <span className="league-list-pts">{l.next ? `${l.min ? l.min.toLocaleString('en-US') : '1,200'}–${(l.next - 1).toLocaleString('en-US')}` : `${l.min.toLocaleString('en-US')}+`}</span>
            </li>
          ))}
        </ul>
        <p className="league-list-note">{t('league.listNote')}</p>
      </Modal>
    </>
  );
}
