import { useCallback, useEffect, useState } from 'react';
import { LuChevronRight, LuClock, LuCrown, LuGift } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { BOT_POINTS, DRAW_POINTS, FRIEND_GAMES, FRIEND_POINTS, loadWeek, type Gain, type Week, type WeekRow } from '../services/eventWeek.ts';
import { Avatar } from './Avatar.tsx';
import { ErrorState, Spinner } from './States.tsx';
import { KingMark, WeekKing, useKing } from './WeekKing.tsx';

function WeekClock({ endsAt, onEnd }: { endsAt: number; onEnd: () => void }) {
  const { t } = useI18n();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const over = now >= endsAt;
  useEffect(() => {
    if (!over) return;
    const id = window.setTimeout(onEnd, 1500);
    return () => window.clearTimeout(id);
  }, [over, onEnd]);
  const s = Math.max(0, Math.floor((endsAt - now) / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const hms = `${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
  return (
    <span className="ew-clock">
      <LuClock />
      <span>
        <b>{s >= 86_400 ? t('ew.clock', { d: Math.floor(s / 86_400), t: hms }) : hms}</b>
        <small>{t('ew.toEnd')}</small>
      </span>
    </span>
  );
}

function Row({ r, mine }: { r: WeekRow; mine: boolean }) {
  const { num } = useI18n();
  const king = useKing(r.id);
  return (
    <button type="button" className={`ew-row ${mine ? 'is-me' : ''} ${king ? 'wk-gold' : ''}`} onClick={() => navigate(`/profile/${r.id}`)}>
      <i className={r.rank && r.rank <= 3 ? `is-${r.rank}` : ''}>{r.rank || '—'}</i>
      <Avatar name={r.name} seed={r.avatar} size={34} userId={r.id} />
      <span className="ew-who"><b>{r.name}</b><WeekKing userId={r.id} /></span>
      <b>{num(r.wins)}</b>
      <b>{num(r.points)}</b>
    </button>
  );
}

/** "Haftalik reyting" tab: the card with the cups, then the best 20 and my place */
export function WeekTab({ onPlay }: { onPlay: () => void }) {
  const { t, num } = useI18n();
  const { me } = useAuth();
  const [w, setW] = useState<Week | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    loadWeek().then(
      (x) => {
        setW(x);
        setFailed(false);
      },
      () => setFailed(true),
    );
  }, []);
  useEffect(() => {
    load();
    const id = window.setInterval(() => document.visibilityState === 'visible' && load(), 60_000);
    return () => window.clearInterval(id);
  }, [load]);
  if (!w) return failed ? <ErrorState onRetry={load} /> : <Spinner />;
  const inTop = !!me && w.top.some((r) => r.id === me.id);
  return (
    <>
      <section className="eh-box ew-banner" aria-label={t('ew.title')}>
        <img src="event/h/cups-three.webp" alt="" />
        <div>
          <span className="ew-live">{t('weekly.live')}</span>
          <h2 className="eh-gold">{t('ew.title')}</h2>
          <p>{t('ew.todayPts', { n: num(w.me.today) })}</p>
          <WeekClock endsAt={w.endsAt} onEnd={load} />
          <button type="button" className="ev-play eh-cta" onClick={onPlay}>
            {t('ew.getPts')} <LuChevronRight />
          </button>
        </div>
      </section>

      <section className="eh-box ew-table">
        <h2 className="eh-gold">{t('ew.top')}</h2>
        <div className="ew-row ew-row-h"><span /><span /><span>{t('ew.player')}</span><span>{t('ew.winCol')}</span><span>{t('ew.ptsCol')}</span></div>
        {w.top.map((r) => <Row key={r.id} r={r} mine={r.id === me?.id} />)}
        {!w.top.length && <p>{t('ew.empty')}</p>}
        {/* points but no place: an account that is kept out of the rating (owner, moderators) */}
        {me && !inTop && !(w.me.points > 0 && w.me.rank === null) && <Row r={{ id: me.id, name: me.username, avatar: me.avatar, points: w.me.points, wins: w.me.wins, rank: w.me.rank ?? 0 }} mine />}
        {w.last && <p>{t('ew.last', { a: w.last.name, n: num(w.last.points) })}</p>}
      </section>
    </>
  );
}

/** after a game: the points it gave */
export function WeekGain({ gain }: { gain: Gain | null }) {
  const { t } = useI18n();
  if (!gain) return null;
  return (
    <span className="ew-over">
      {gain.points ? t('ew.gain', { n: gain.points, all: gain.total }) : gain.why === 'limit' ? t('ew.full', { n: FRIEND_GAMES }) : gain.why === 'again' ? t('ew.again') : t('ew.noGain', { all: gain.total })}
    </span>
  );
}

export function PrizeTab() {
  const { t } = useI18n();
  const { me } = useAuth();
  const name = me?.username ?? t('common.you');
  return (
    <section className="eh-box eh-text">
      <img src="event/h/cups-three.webp" alt="" />
      <h2 className="eh-gold">{t('ew.prizeH')}</h2>
      <p>{t('ew.prize1')}</p>
      <div className="ew-prize">
        <LuGift aria-hidden="true" />
        <span><b>{t('ew.gift')}</b><small>{t('ew.giftSub')}</small></span>
      </div>
      <div className="ew-prize">
        <LuCrown aria-hidden="true" />
        <span><b>{t('ew.kingPrize')}</b><small>{t('ew.kingSub')}</small></span>
      </div>
      <div className="ew-look" aria-label={t('ew.look')}>
        <small>{t('ew.look')}</small>
        <div className="ev-bar wk-gold">
          <Avatar name={name} seed={me?.avatar} size={34} userId={me?.id} />
          <span className="ev-bar-name">
            <b className="ev-bar-who"><span>{name}</span><KingMark /></b>
            <small>{t('ev.pieces', { n: 12 })}</small>
          </span>
        </div>
      </div>
      <p className="ew-fine">{t('ew.prize2')}</p>
    </section>
  );
}

export function RulesTab({ tickets }: { tickets: number }) {
  const { t } = useI18n();
  return (
    <>
      <section className="eh-box eh-text">
        <h2 className="eh-gold">{t('ew.title')}</h2>
        <p>{t('ew.intro')}</p>
        <dl className="ew-pts">
          <div><dt>{t('ew.pBot', { l: t('ev.lvlEasy') })}</dt><dd>+{BOT_POINTS.easy}</dd></div>
          <div><dt>{t('ew.pBot', { l: t('ev.lvlMed') })}</dt><dd>+{BOT_POINTS.medium}</dd></div>
          <div><dt>{t('ew.pBot', { l: t('ev.lvlHard') })}</dt><dd>+{BOT_POINTS.hard}</dd></div>
          <div><dt>{t('ew.pFriend')}</dt><dd>+{FRIEND_POINTS}</dd></div>
          <div><dt>{t('ew.pDraw')}</dt><dd>+{DRAW_POINTS}</dd></div>
        </dl>
        <ul>
          <li>{t('ew.r1')}</li>
          <li>{t('ew.r2', { n: FRIEND_GAMES })}</li>
          <li>{t('ew.r3')}</li>
          <li>{t('ew.r4')}</li>
        </ul>
      </section>
      <section className="eh-box eh-text">
        <h2 className="eh-gold">{t('ew.tkH')}</h2>
        <p>{t('tk.rules', { n: tickets })}</p>
        <p>{t('tk.info')}</p>
      </section>
    </>
  );
}
