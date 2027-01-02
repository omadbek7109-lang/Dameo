import { isIceFire } from '../services/season.ts';
import { WeekKing } from '../components/WeekKing.tsx';
import { kingTimes, useWeekKing } from '../services/eventWeek.ts';
import { useEffect, useState, type FormEvent } from 'react';
import { backendConfigured } from '../services/config.ts';
import { BadgeArt, NameEmoji, PassFrame, ProfileBg, TitleTag, useWorn } from '../components/PassArt.tsx';
import { LuCamera, LuChartColumn, LuCheck, LuChevronRight, LuCrown, LuGamepad2, LuHistory, LuImage, LuLayers, LuLoader, LuPencil, LuSettings, LuShare2, LuShieldCheck, LuTrophy, LuUsers, LuX, LuFootprints } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useAvatarsOn } from '../services/avatars.ts';
import { Avatar, LevelBadge, isPhoto } from '../components/Avatar.tsx';
import { Modal } from '../components/Modal.tsx';
import { RatingChart } from '../components/RatingChart.tsx';
import { EmptyState, ErrorState, Spinner } from '../components/States.tsx';
import { useToast } from '../components/Toast.tsx';
import { DemoNotice, Delta, SectionHead, SignInPrompt, Stat, winRate } from '../components/ui.tsx';
import { useAsync } from '../hooks/useAsync.ts';
import { useI18n, type TKey } from '../i18n/index.tsx';
import { Link, navigate, useRoute } from '../router.tsx';
import { ProfileAchievements } from '../components/Achievements.tsx';
import { LeagueBadge } from '../components/LeagueBadge.tsx';
import { topPercent } from '../services/leagues.ts';
import { BoardCollection } from '../components/Collection.tsx';
import { DEMO_PLAYERS, isOnline } from '../services/demoData.ts';
import { fetchLeaderboard } from '../services/leaderboard.ts';
import { validateUsername } from '../services/localProfile.ts';
import { levelOf } from '../services/levels.ts';
import { prepareAvatar, uploadAvatar } from '../services/profiles.ts';
import { botUsername, openTelegramUrl } from '../services/telegram.ts';
import { loadPublicProfile } from '../services/profiles.ts';
import { SbError } from '../services/supabase.ts';
import type { MatchSummary, Player, RatingPoint } from '../types/models.ts';
import { legendOf, useLegends } from '../services/legends.ts';
import { useModerators } from '../services/moderators.ts';
import { LegendChip, PrestigeCard } from '../components/Legend.tsx';
import { FRAME_FIT } from '../services/pass/core.ts';

const HUES = [212, 262, 330, 8, 32, 150, 180, 100];

interface View {
  player: Player;
  rank: number | null;
  /** players on the leaderboard (for "Top N%") */
  total: number | null;
  matches: MatchSummary[];
  history: RatingPoint[];
  own: boolean;
}

export function Profile() {
  const { segments } = useRoute();
  const { me, mode, signedIn, rank: myRank, matches, history } = useAuth();
  const { t } = useI18n();
  const id = segments[1];
  const own = !id || id === me?.id || id === 'local';

  const other = useAsync(async (): Promise<View | null> => {
    if (own || !id) return null;
    const demo = DEMO_PLAYERS.find((p) => p.id === id);
    if (demo) {
      const lb = await fetchLeaderboard({ scope: 'all', search: demo.username, page: 0, pageSize: 5 }, { me, friendIds: [] });
      return { player: demo, rank: lb.rows.find((r) => r.id === demo.id)?.rank ?? null, total: lb.total, matches: [], history: [], own: false };
    }
    const b = await loadPublicProfile(id);
    return b ? { ...b, total: null, own: false } : null;
  }, [id, own, mode]);

  const lbMe = useAsync(() => (own && me ? fetchLeaderboard({ scope: 'all', search: '', page: 0, pageSize: 1 }, { me, friendIds: [] }) : Promise.resolve(null)), [own, me?.rating, mode]);

  if (own) {
    if (!signedIn || !me) return <div className="page"><SignInPrompt text={t('profile.needAccount')} /></div>;
    return <ProfileView view={{ player: me, rank: myRank ?? lbMe.data?.me?.rank ?? null, total: lbMe.data?.total ?? null, matches, history, own: true }} />;
  }
  if (other.loading) return <div className="page"><Spinner /></div>;
  if (other.error) return <div className="page"><ErrorState onRetry={other.reload} /></div>;
  if (!other.data) return <div className="page"><EmptyState title={t('profile.notFound')} action={<Link to="/leaderboard" className="btn btn-secondary">{t('nav.leaderboard')}</Link>} /></div>;
  return <ProfileView view={other.data} />;
}

type Period = 'week' | 'all';
const WEEK = 7 * 24 * 3600 * 1000;

/** rating change over the last 7 days, from the rating history (undefined when there is no history) */
function weekDelta(rating: number, history: RatingPoint[]): number | undefined {
  if (history.length === 0) return undefined;
  const since = Date.now() - WEEK;
  let base: number | null = null;
  for (const h of history) if (h.ts <= since) base = h.rating;
  if (base === null) base = history[0].rating;
  return rating - base;
}

/** Season 03 tile pictures that carry another name in public/s3 */
const S3_TILE: Record<string, string> = { inv: 's3/menu/inventory.webp', friends: 's3/profile/rivals.webp', titles: 's3/profile/legend.webp' };

function ProfileView({ view }: { view: View }) {
  const avatarsOn = useAvatarsOn();
  const { t, num, relative, lang } = useI18n();
  const { mode } = useAuth();
  const { toast } = useToast();
  const { player: p, rank, total, matches, history, own } = view;
  const [editing, setEditing] = useState(false);
  const [period, setPeriod] = useState<Period>('week');
  // a moderator account: no online state, level or rating on the page (0092)
  const isMod = useModerators()(p.id);
  const online = own ? true : isOnline(p);
  useLegends();
  const king = useWeekKing();
  const wins = kingTimes(p.id);
  const legend = legendOf(p.id);
  const lv = levelOf(p.rating, { legend: !!legend });
  // DAMEO Pass cosmetics: in the beta only this device's own profile has them
  const worn = useWorn(p.id, own || backendConfigured);
  const delta = weekDelta(p.rating, history) ?? p.lastDelta;
  const pct = topPercent(rank, total);

  // statistics for the chosen period (a week: from the recent games; all time: the profile totals)
  const recent = period === 'week' ? matches.filter((m) => Date.now() - m.ts <= WEEK) : matches;
  const st = period === 'week'
    ? { wins: recent.filter((m) => m.result === 'win').length, losses: recent.filter((m) => m.result === 'loss').length, draws: recent.filter((m) => m.result === 'draw').length }
    : { wins: p.wins, losses: p.losses, draws: p.draws };
  const games = st.wins + st.losses + st.draws;
  const rate = winRate(st.wins, st.losses, st.draws);
  const avgMoves = recent.length ? Math.round(recent.reduce((a, m) => a + m.moves, 0) / recent.length) : null;

  const share = async () => {
    const bot = botUsername();
    const link = bot ? `https://t.me/${bot}` : window.location.href.split('#')[0];
    const text = isMod ? p.username : t('pf.shareText', { name: p.username, rating: num(p.rating) });
    if (openTelegramUrl(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`)) return;
    try {
      if (navigator.share) return void (await navigator.share({ text, url: link }));
      await navigator.clipboard.writeText(`${text} ${link}`);
      toast('success', t('pf.linkCopied'));
    } catch {
      /* the user closed the share sheet */
    }
  };
  const toStats = () => document.getElementById('pf2-stats')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const [showColl, setShowColl] = useState(false);
  const toCollection = () => {
    setShowColl(true);
    window.setTimeout(() => document.getElementById('pf2-collection')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  const tiles: Array<{ key: string; icon: typeof LuTrophy; label: string; go: () => void }> = own
    ? [
        { key: 'stats', icon: LuChartColumn, label: t('pf.tile.stats'), go: toStats },
        { key: 'ach', icon: LuTrophy, label: t('profile.achievements'), go: () => navigate('/achievements') },
        { key: 'inv', icon: LuLayers, label: t('pf.tile.inventory'), go: () => navigate('/inventory') },
        { key: 'friends', icon: LuUsers, label: t('nav.friends'), go: () => navigate('/friends') },
        { key: 'history', icon: LuGamepad2, label: t('pf.tile.history'), go: () => navigate('/archive') },
        { key: 'coll', icon: LuImage, label: t('pf.tile.collection'), go: mode === 'live' ? toCollection : () => navigate('/inventory') },
        { key: 'titles', icon: LuCrown, label: t('pf.tile.titles'), go: () => navigate('/pass') },
        { key: 'settings', icon: LuSettings, label: t('pf.tile.settings'), go: () => navigate('/settings') },
      ]
    : [];

  // a frame's art reaches past the photo: the avatar column takes the art's full width so it never covers the name
  const fit = worn.frame ? FRAME_FIT[worn.frame] : undefined;
  const avSize = fit ? Math.min(78, Math.floor(116 * fit.w)) : worn.frame ? 78 : 84;
  const avBox = fit ? Math.round(avSize / fit.w) : 88;
  void delta;

  return (
    <div className="page page-profile page-profile2">
      <DemoNotice text={own ? t('demo.profileNotice') : t('demo.otherProfileNotice')} />

      <section className={`card pf2-hero ${worn.background ? 'has-pbg' : ''}`}>
        <ProfileBg id={worn.background} />
        <div className="pf2-top" style={{ ['--av-w' as string]: `${avBox}px` }}>
          <div className={`pf2-avatar ${worn.frame ? 'has-frame' : ''}`}>
            <PassFrame id={worn.frame} size={avSize}>
              <Avatar name={p.username} seed={p.avatar} size={avSize} online={isMod ? undefined : online} ring={rank === 1 ? 'gold' : undefined} userId={p.id} />
            </PassFrame>
            {own && avatarsOn && (
              <button type="button" className="pf2-ava-btn" onClick={() => navigate('/avatar')} aria-label={t('ava.title')}>
                <LuCamera />
              </button>
            )}
          </div>
          {/* mockup: three compact rows — name (+ emoji, badge) · level · online + title */}
          <div className="pf2-id">
            <h1 className="pf2-name">
              <span className="pf2-name-text">{p.username}</span>
              <NameEmoji worn={worn} size={24} />
              {p.demo && !own && <span className="badge badge-demo">{t('demo.badge')}</span>}
            </h1>
            <div className="pf2-chips">
              {isMod ? (
                <span className="achat-lv achat-lv-mod">
                  <LuShieldCheck aria-hidden="true" /> {t('achat.moderator')}
                </span>
              ) : (
                <LevelBadge rating={p.rating} legend={!!legend} userId={p.id} label={(n) => t('level.short', { n })} />
              )}
              {legend && <LegendChip state={legend} />}
              {worn.badge && (
                <span className="pf2-chip pf2-badge-chip">
                  <BadgeArt id={worn.badge} size={22} />
                </span>
              )}
            </div>
            <div className="pf2-chips pf2-chips2">
              {!isMod && (
                <span className={`pf2-chip pf2-online ${online ? 'is-on' : ''}`}>
                  <span className={`dot ${online ? 'dot-on' : 'dot-off'}`} /> {online ? t('common.online') : `${t('common.offline')} · ${relative(p.lastSeen)}`}
                </span>
              )}
              <WeekKing userId={p.id} />
              {wins > (king === p.id ? 1 : 0) && <span className="pf2-chip">{t('ew.kingTimes', { n: wins })}</span>}
              {worn.title && (
                <span className="pf2-title">
                  <TitleTag id={worn.title} lang={lang} />
                </span>
              )}
            </div>
          </div>
          <div className="pf2-actions">
            <button type="button" className="pf2-icon-btn" onClick={share} aria-label={t('pf.share')}>
              <LuShare2 />
            </button>
            {own && (
              <button type="button" className="pf2-icon-btn" onClick={() => setEditing(true)} aria-label={t('profile.edit')}>
                <LuPencil />
              </button>
            )}
          </div>
        </div>
      </section>

      {!isMod && <section className="pf2-strip-card" aria-label={t('common.rating')}>
      <div className="pf2-strip">
        <div className="pf2-strip-cell">
          <img className="pf2-strip-ico" src={isIceFire() ? 's3/profile/ach.webp' : 'boards/v6/trophy.webp'} alt="" width={24} height={24} />
          <span className="pf2-strip-main">
            <span className="pf2-strip-val">{num(p.rating)}</span>
            <span className="pf2-strip-lbl">
              {t('common.rating')}
            </span>
          </span>
        </div>
        <div className="pf2-strip-cell">
          {isIceFire() ? <img className="pf2-strip-ico" src="s3/profile/stats.webp" alt="" width={24} height={24} /> : <LuChartColumn className="pf2-strip-ico pf2-violet" />}
          <span className="pf2-strip-main">
            <span className="pf2-strip-val">{rank ? `#${num(rank)}` : '—'}</span>
            <span className="pf2-strip-lbl">{t('common.rank')}</span>
          </span>
        </div>
        <div className="pf2-strip-cell pf2-strip-league">
          <LeagueBadge rating={p.rating} topPct={pct} size={34} />
        </div>
      </div>
      </section>}

      {own && (
        <nav className="pf2-tiles" aria-label={t('nav.profile')}>
          {tiles.map((x) => (
            <button key={x.key} type="button" className={`pf2-tile ${x.key === 'stats' ? 'is-hi' : ''}`} onClick={x.go}>
              {isIceFire() ? <img className="pf2-tile-art" src={S3_TILE[x.key] ?? `s3/profile/${x.key}.webp`} alt="" width={40} height={40} decoding="async" /> : <x.icon className="pf2-tile-ico" />}
              <span>{x.label}</span>
            </button>
          ))}
        </nav>
      )}

      <section id="pf2-stats" className="card pf2-card pf2-stats" aria-label={t('pf.statsTitle')}>
        <div className="pf2-card-head">
          <LuChartColumn className="pf2-card-ico pf2-violet" />
          <h2 className="pf2-card-title">{t('pf.statsTitle')}</h2>
          {/* our own two buttons: a <select> opens the phone's grey system window */}
          <div className="pf2-period" role="group" aria-label={t('pf.period')}>
            {(['week', 'all'] as Period[]).map((x) => (
              <button key={x} type="button" className={period === x ? 'is-on' : ''} aria-pressed={period === x} onClick={() => setPeriod(x)}>
                {t(x === 'week' ? 'pf.period.week' : 'pf.period.all')}
              </button>
            ))}
          </div>
        </div>
        <div className="pf2-stats-body">
          <div className="pf2-donut" style={{ ['--pct' as string]: `${games ? rate : 0}` }} role="img" aria-label={`${rate}% ${t('pf.winShort')}`}>
            <span className="pf2-donut-val">{games ? `${rate}%` : '—'}</span>
            <span className="pf2-donut-lbl">{t('pf.winShort')}</span>
          </div>
          <ul className="pf2-stat-list">
            <li><LuGamepad2 className="pf2-si" /> <span>{t('pf.totalGames')}</span> <b>{num(games)}</b></li>
            <li><LuCheck className="pf2-si pf2-win" /> <span>{t('common.wins')}</span> <b>{num(st.wins)}</b></li>
            <li><LuX className="pf2-si pf2-loss" /> <span>{t('common.losses')}</span> <b>{num(st.losses)}</b></li>
            <li><LuFootprints className="pf2-si" /> <span>{t('pf.avgMoves')}</span> <b>{avgMoves ?? '—'}</b></li>
          </ul>
        </div>
      </section>


      {/* the own profile shows only the hero, the tiles and the stats (the tiles open the rest); other players keep these */}
      {!own && (
        <>
      <ProfileAchievements player={p} matches={matches} history={history} own={own} />

      <section className="card pf2-card pf2-recent" aria-label={t('profile.recentMatches')}>
        <div className="pf2-card-head">
          <LuHistory className="pf2-card-ico pf2-violet" />
          <h2 className="pf2-card-title">{t('pf.recentTitle')}</h2>
          {own && (
            <Link to="/archive" className="pf2-more">
              {t('pf.all')} <LuChevronRight />
            </Link>
          )}
        </div>
        {matches.length === 0 ? (
          <EmptyState title={t('profile.noMatches')} hint={own ? t('home.noGamesHint') : undefined} />
        ) : (
          <ul className="pf2-games">
            {matches.slice(0, 5).map((m) => (
              <li key={m.id} className="pf2-game">
                <span className={`pf2-res pf2-res-${m.result}`}>
                  <span className="pf2-res-dot" /> {t(`result.${m.result}` as 'result.win')}
                </span>
                <span className={`pf2-delta ${m.delta > 0 ? 'up' : m.delta < 0 ? 'down' : ''}`}>
                  {isMod ? null : m.rated ? (
                    <>
                      <LuTrophy /> {m.delta > 0 ? `+${num(m.delta)}` : num(m.delta)}
                    </>
                  ) : (
                    <span className="badge">{t('common.unrated')}</span>
                  )}
                </span>
                <span className="pf2-vs">
                  <span className="muted">vs</span> <b>{m.opponent}</b>
                </span>
                <span className="pf2-ago muted">{relative(m.ts)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {legend && <PrestigeCard player={p} state={legend} />}
      {!legend && !isMod && <section className="card level-card" aria-label={t('level.title')}>
        <div>
          <div className="level-num">{t('level.name', { n: lv.level })}</div>
          <div className="muted small">{lv.next === null ? t('level.max') : t('level.toNext', { n: lv.next - p.rating, next: lv.level + 1 })}</div>
        </div>
        <div className="level-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(lv.progress * 100)} aria-label={t('level.title')}>
          <span style={{ width: `${Math.round(lv.progress * 100)}%` }} />
        </div>
      </section>}

      {!isMod && <section className="card">
        <SectionHead title={t('profile.ratingHistory')} sub={own && mode === 'demo' ? t('profile.demoRatingHint') : undefined} />
        {history.length === 0 ? <EmptyState title={t('profile.noHistory')} /> : <RatingChart points={history} />}
        {history.length === 1 && <p className="muted small">{t('profile.playToSee')}</p>}
        <details className="how">
          <summary>{t('rating.how')}</summary>
          <p className="muted small">{t('rating.explain')}</p>
        </details>
      </section>}
        </>
      )}

      {mode === 'live' && !p.demo && (!own || showColl) && (
        <div id="pf2-collection">
          <BoardCollection userId={p.id} own={own} />
        </div>
      )}

      {own && <EditProfile open={editing} onClose={() => setEditing(false)} player={p} />}
    </div>
  );
}

function EditProfile({ open, onClose, player }: { open: boolean; onClose: () => void; player: Player }) {
  const { t } = useI18n();
  const { updateProfile, me } = useAuth();
  const { toast } = useToast();
  // Everything here is optional: the player can change only the name, only the picture, or nothing.
  const [name, setName] = useState(player.username);
  const [avatar, setAvatar] = useState(player.avatar);
  const [file, setFile] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [err, setErr] = useState<TKey | null>(null);
  const [busy, setBusy] = useState(false);
  const avatarsOn = useAvatarsOn();

  useEffect(() => {
    if (open) {
      setName(player.username);
      setAvatar(player.avatar);
      setFile(null);
      setPreview(null);
      setErr(null);
    }
  }, [open, player.username, player.avatar]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const currentHue = Number(isPhoto(avatar) ? NaN : avatar.split(':')[0]);
  const changed = name.trim() !== player.username || avatar !== player.avatar || file !== null;

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setErr(null);
    try {
      const blob = await prepareAvatar(f);
      setFile(blob);
      setPreview(URL.createObjectURL(blob));
    } catch {
      setErr('profile.err.photo');
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!changed) return onClose();
    const trimmed = name.trim();
    if (trimmed !== player.username) {
      const bad = validateUsername(trimmed);
      if (bad) return setErr(bad);
    }
    setBusy(true);
    try {
      let nextAvatar = avatar;
      if (file && me) nextAvatar = await uploadAvatar(me.id, file);
      const patch: { username?: string; avatar?: string } = {};
      if (trimmed !== player.username) patch.username = trimmed;
      if (nextAvatar !== player.avatar) patch.avatar = nextAvatar;
      await updateProfile(patch);
      toast('success', t('profile.saved'));
      onClose();
    } catch (ex) {
      setErr(ex instanceof SbError && (ex.status === 409 || ex.code === '23505') ? 'profile.err.taken' : file ? 'profile.err.upload' : 'profile.err.save');
    } finally {
      setBusy(false);
    }
  };

  const shown = preview ?? avatar;
  return (
    <Modal open={open} onClose={onClose} title={t('profile.edit')} locked={busy}>
      <form onSubmit={submit} className="form" noValidate>
        <div className="edit-photo">
          <Avatar name={name || '?'} seed={shown} size={88} />
          {avatarsOn && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => (onClose(), navigate('/avatar'))}>
              {t('ava.choose')}
            </button>
          )}
          {/* No picture can be set here for now (Jan 2027): only a colour. Pictures set earlier stay until the player picks a colour. */}
        </div>
        <fieldset className="fieldset">
          <legend>{t('profile.orColor')}</legend>
          <div className="swatches">
            {HUES.map((h) => (
              <button
                type="button"
                key={h}
                className={`swatch ${!preview && currentHue === h ? 'swatch-on' : ''}`}
                style={{ ['--h' as string]: h }}
                onClick={() => (setFile(null), setPreview(null), setAvatar(`${h}:0`))}
                aria-label={`${t('profile.avatarColor')} ${h}`}
                aria-pressed={!preview && currentHue === h}
              />
            ))}
          </div>
        </fieldset>
        <label className="field">
          <span>{t('auth.username')}</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} autoComplete="off" />
        </label>
        <p className="muted small">{t('profile.optionalHint')}</p>
        {err && (
          <div className="form-error" role="alert">
            {t(err)}
          </div>
        )}
        <div className="row-actions">
          <button className="btn btn-primary" disabled={busy || !changed}>
            {busy && <LuLoader className="spin" />} {t('common.save')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
