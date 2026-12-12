import { useEffect, useState } from 'react';
import { LuChevronRight, LuClock, LuCrown, LuGift, LuInfo, LuTrophy, LuUserPlus, LuZap } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { Link, navigate } from '../router.tsx';
import { adminMe } from '../services/admin.ts';
import { db } from '../services/supabase.ts';
import { Tournaments } from '../pages/Tournaments.tsx';
import { Avatar } from './Avatar.tsx';
import { useToast } from './Toast.tsx';

/**
 * Winter "Turnirlar" (server: migration 0071): 🧸 Taklif chempioni (most friends invited today — a friend counts once he
 * finishes 1 game), ⚡ Dameo Daily (the existing daily board), and the winners of the last 7 days.
 * The 🧸 for invites is a real Telegram gift given by hand: an admin marks the winner here once it is sent.
 */
type Sub = 'invite' | 'daily' | 'winners';

interface InviteRow {
  user_id: string;
  username: string;
  avatar: string;
  friends: number;
  pending: number;
  rank: number;
}
interface InviteBoard {
  day: string;
  top: InviteRow[];
  me: { friends: number; pending: number; rank: number | null } | null;
  award: { user_id: string; username: string; points: number } | null;
  yesterday: { user_id: string; username: string; friends: number } | null;
}
interface WinnerCell {
  user_id: string;
  username: string;
  points: number;
  avatar?: string;
}
interface WinnerDay {
  day: string;
  invite: WinnerCell | null;
  daily: WinnerCell | null;
}

const pad = (n: number) => String(n).padStart(2, '0');
/** time left until 00:00 Tashkent */
function leftToMidnight(now: number) {
  const t = new Date(now + 5 * 3_600_000);
  const s = 86_400 - (t.getUTCHours() * 3600 + t.getUTCMinutes() * 60 + t.getUTCSeconds());
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export function TourBoards() {
  const { t } = useI18n();
  const [sub, setSub] = useState<Sub>(() => {
    const q = new URLSearchParams(location.hash.split('?')[1] ?? '').get('sub');
    return q === 'daily' || q === 'winners' ? q : 'invite';
  });
  const subs: Array<{ id: Sub; label: string; Icon: typeof LuTrophy }> = [
    { id: 'invite', label: t('wlb.subInvite'), Icon: LuUserPlus },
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
      {sub === 'invite' ? <InviteDay /> : sub === 'daily' ? <Tournaments embedded /> : <Winners />}
    </div>
  );
}

function RankMark({ n }: { n: number }) {
  return n <= 3 ? (
    <span className={`wlb-wreath wlb-wreath-${n}`}>
      <img src="winter/wreath.webp" alt="" aria-hidden="true" />
      <b>{n}</b>
    </span>
  ) : (
    <span className="wlb-ring">{n}</span>
  );
}

function InviteDay() {
  const { t, num } = useI18n();
  const { me, mode } = useAuth();
  const { toast } = useToast();
  const [b, setB] = useState<InviteBoard | null>(null);
  const [now, setNow] = useState(Date.now());
  const [open, setOpen] = useState(false);
  const [admin, setAdmin] = useState(false);
  const load = () => db.rpc<InviteBoard>('invite_board').then(setB, () => setB({ day: '', top: [], me: null, award: null, yesterday: null }));
  useEffect(() => {
    if (mode !== 'live') return setB({ day: '', top: [], me: null, award: null, yesterday: null });
    void load();
    const id = window.setInterval(() => void load(), 60_000);
    void adminMe().then((a) => setAdmin(!!a.role && a.role !== 'support'), () => undefined);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const award = async () => {
    if (!b?.yesterday) return;
    const y = new Date(Date.parse(`${b.day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    try {
      await db.rpc('admin_tour_award', { p_kind: 'invite', p_day: y, p_user: b.yesterday.user_id, p_points: b.yesterday.friends, p_reason: 'Taklif chempioni 🧸 yuborildi' });
      toast('success', '🧸 ✓');
      void load();
    } catch {
      toast('error', t('achat.failed'));
    }
  };
  const top = b?.top ?? [];
  const shown = top.slice(0, open ? 10 : 5);

  return (
    <section className="wlb-day wlb-day-invite">
      <header className="wlb-day-head">
        <span className="wlb-day-ico" aria-hidden="true">
          <LuUserPlus />
        </span>
        <span className="wlb-day-titles">
          <strong>{t('wlb.inviteTitle')}</strong>
          <span>{t('wlb.inviteSub')}</span>
        </span>
        <img className="wlb-day-cup" src="winter/cup.webp" alt="" aria-hidden="true" />
      </header>
      <div className="wlb-day-meta">
        <span className="wlb-day-prize">
          {t('wlb.prize')}: <b>{t('wlb.bear')}</b>
        </span>
        <i className="wlb-day-sep" aria-hidden="true" />
        <span className="wlb-day-time">
          <LuClock aria-hidden="true" /> {t('wlb.left', { t: leftToMidnight(now) })}
        </span>
      </div>

      {top.length === 0 ? (
        <p className="wlb-day-empty">{t('wlb.empty')}</p>
      ) : (
        <ol className="wlb-rows wlb-rows-tight">
          {shown.map((r) => (
            <li key={r.user_id}>
              <Link to={`/profile/${r.user_id}`} className={`wlb-row ${r.rank === 1 ? 'is-lead' : ''}`}>
                <RankMark n={r.rank} />
                <Avatar userId={r.user_id} name={r.username} seed={r.avatar} size={32} />
                <span className="wlb-row-name">{r.username}</span>
                <span className="wlb-row-val">
                  {t('wlb.friendsN', { n: num(r.friends) })}
                  {r.pending > 0 && <small>{t('wlb.pendingN', { n: r.pending })}</small>}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
      {top.length > 5 && (
        <button type="button" className="wlb-day-more" onClick={() => setOpen((v) => !v)}>
          {t(open ? 'wlb.showLess' : 'wlb.showAll')} <LuChevronRight className={open ? 'is-up' : ''} aria-hidden="true" />
        </button>
      )}

      <div className="wlb-day-me">
        <span>
          {t('wlb.you')}:{' '}
          <b>
            {b?.me?.rank ? `#${num(b.me.rank)} · ` : ''}
            {t('wlb.friendsN', { n: num(b?.me?.friends ?? 0) })}
            {(b?.me?.pending ?? 0) > 0 ? ` (${t('wlb.pendingN', { n: b!.me!.pending })})` : ''}
          </b>
        </span>
        <button type="button" className="wlb-day-cta" onClick={() => navigate('/referral')}>
          {t('wlb.invite')}
        </button>
      </div>

      {(b?.award || b?.yesterday) && (
        <p className="wlb-day-yday">
          🧸 {t('wlb.yesterday')}: <b>{b.award?.username ?? b.yesterday?.username}</b>
          {!b.award && b.yesterday && admin && (
            <button type="button" className="wlb-day-cta wlb-award" onClick={() => void award()}>
              <LuGift /> {t('wlb.markGiven')}
            </button>
          )}
        </p>
      )}
      <p className="wlb-day-rule">
        <LuInfo aria-hidden="true" /> {t('wlb.inviteRule')} {t('wlb.bearBy')}
      </p>
      {me && null}
    </section>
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
  const cell = (kind: 'invite' | 'daily', c: WinnerCell | null, yesterday: boolean) => (
    <span key={kind} className={`wlb-win-cell ${c ? '' : 'is-empty'}`}>
      <span className="wlb-win-kind">{kind === 'invite' ? <LuUserPlus aria-hidden="true" /> : <LuZap aria-hidden="true" />}</span>
      {c ? (
        <Link to={`/profile/${c.user_id}`} className="wlb-win-who">
          <Avatar userId={c.user_id} name={c.username} seed={c.avatar ?? c.username} size={22} />
          <span className="wlb-win-name">{c.username}</span>
          <small>{kind === 'invite' ? t('wlb.friendsN', { n: num(c.points) }) : t('wlb.pts') + ' ' + num(c.points)}</small>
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
              {cell('invite', d.invite, i === 0)}
              {cell('daily', d.daily, i === 0)}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
