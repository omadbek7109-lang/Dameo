import { WeekKing } from './WeekKing.tsx';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { IconType } from 'react-icons';
import { NameEmoji, useWorn } from './PassArt.tsx';
import {
  LuArchive, LuBackpack, LuBan, LuChevronRight, LuCircleHelp, LuFrame, LuInfo, LuLogIn, LuLogOut,
  LuMessageSquareWarning, LuMoon, LuPlus, LuRadio, LuSettings, LuShieldCheck, LuSun, LuUsers, LuX,
  LuGift, LuListChecks, LuCrown, LuMessagesSquare, LuPartyPopper } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useCosmetics } from '../cosmetics/CosmeticsProvider.tsx';
import { LANGS, useI18n, type TKey } from '../i18n/index.tsx';
import { Link, useRoute } from '../router.tsx';
import { adminMe } from '../services/admin.ts';
import { coins } from '../services/shop.ts';
import { inTelegram, tg } from '../services/telegram.ts';
import { buyRatingReset, RATING_RESET_PRICE, RATING_RESET_TARGET } from '../services/ratingReset.ts';
import { useTheme } from '../theme/ThemeProvider.tsx';
import { useAuthDialog } from './AuthDialog.tsx';
import { Avatar, LevelBadge } from './Avatar.tsx';
import { isIceFire, isWinter } from '../services/season.ts';
import { closeMainMenu, useMainMenuOpen } from './menuStore.ts';
import { useToast } from './Toast.tsx';

interface Item {
  to: string;
  key: TKey;
  icon: IconType;
  /** not in the app yet — shown with a "Tez kunda" badge */
  soon?: boolean;
}

/**
 * Main menu (header avatar or the "Profil" tab): who I am + my coins on top, the game places as a tile grid,
 * then account and help lists, language / theme at the bottom. Full-width on phones, a side panel on desktop.
 */
/** Winter Season: drawn gold icons for the round tiles (public/winter/menu) */
const ART: Record<string, string> = {
  '/pass': 'pass',
  '/missions': 'tasks',
  '/chat': 'chat',
  '/event': 'event',
  '/referral': 'invite',
  '/inventory': 'inventory',
  '/live': 'live',
  '/archive': 'archive',
};

export function MenuSheet() {
  const open = useMainMenuOpen();
  const { t, lang, setLang } = useI18n();
  const { toast } = useToast();
  const { theme, toggle } = useTheme();
  const { me, mode, signedIn, signOut, refresh } = useAuth();
  const [resetBusy, setResetBusy] = useState(false);
  const worn = useWorn(me?.id);
  const { openAuth } = useAuthDialog();
  const cos = useCosmetics();
  const { path, query } = useRoute();
  const [isAdmin, setIsAdmin] = useState(false);
  const onClose = closeMainMenu;

  // closes on navigation and on Escape; the page underneath does not scroll
  useEffect(() => {
    closeMainMenu();
  }, [path, query.toString()]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.classList.add('no-scroll');
    if (mode === 'live' && signedIn) adminMe().then((r) => setIsAdmin(!!r.role), () => setIsAdmin(false));
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('no-scroll');
    };
  }, [open, mode, signedIn, onClose]);
  if (!open) return null;

  const live = mode === 'live';
  const account = (live && signedIn) || mode === 'demo';
  // quick places — round tiles (8 = two rows; training lives on Home's quick row); the shop, rating and play live in the bottom bar, so they are not repeated here
  const winter = isWinter();
  const tiles: Item[] = [
    { to: '/pass', key: 'menu.pass', icon: LuCrown },
    { to: '/missions', key: 'menu.missions', icon: LuListChecks },
    // Arena chat and Event come with the next update: shown now as "Tez kunda"
    { to: '/chat', key: 'menu.chat', icon: LuMessagesSquare },
    { to: '/event', key: 'ev.menu' as TKey, icon: LuPartyPopper },
    { to: '/referral', key: 'menu.referral', icon: LuGift },
    { to: '/inventory', key: 'inv.title', icon: LuBackpack },
    { to: '/live', key: 'menu.live', icon: LuRadio },
    { to: '/archive', key: 'menu.archive', icon: LuArchive },
  ];
  const mine: Item[] = [
    { to: '/settings', key: 'nav.settings', icon: LuSettings },
    ...(account ? [{ to: '/blocked', key: 'menu.blocked' as TKey, icon: LuBan }] : []),
    ...(isAdmin ? [{ to: '/admin', key: 'menu.admin' as TKey, icon: LuShieldCheck }] : []),
  ];
  const help: Item[] = [
    { to: '/help', key: 'menu.help', icon: LuCircleHelp },
    ...(account ? [{ to: '/feedback', key: 'menu.feedback' as TKey, icon: LuMessageSquareWarning }] : []),
    { to: '/about', key: 'menu.about', icon: LuInfo },
  ];
  const row = (i: Item) => (
    <li key={i.key + i.to}>
      <Link to={i.to} className="menu-row" onClick={onClose}>
        <span className="menu-row-ico">
          <i.icon />
        </span>
        <span className="menu-row-label">{t(i.key)}</span>
        <LuChevronRight className="menu-row-go" />
      </Link>
    </li>
  );

  return createPortal(
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <nav className="sheet" aria-label={t('menu.title')} id="main-menu">
        <header className="sheet-head">
          {me && (live ? signedIn : true) ? (
            <Link to="/profile" className="sheet-me sheet-me-link" onClick={onClose}>
              <Avatar name={me.username} seed={me.avatar} size={56} userId={me.id} frame={worn.frame ?? undefined} />
              <span className="sheet-me-text">
                <strong>
                  {me.username}
                  <NameEmoji worn={worn} />
                </strong>
                <WeekKing userId={me.id} />
                <span className="sheet-me-sub">
                  {me.rating} <LevelBadge rating={me.rating} label={(n) => t('level.short', { n })} />
                </span>
                <span className="sheet-me-open">
                  {t('menu.myProfile')} <LuChevronRight />
                </span>
              </span>
            </Link>
          ) : (
            <div className="sheet-me">
              <strong className="sheet-brand">DAMEO</strong>
            </div>
          )}
          <button className="icon-btn sheet-close" onClick={onClose} aria-label={t('common.close')}>
            <LuX />
          </button>
        </header>

        <div className="sheet-body">
          {!(me && (live ? signedIn : true)) && (
            <button
              className="btn btn-primary btn-block sheet-profile"
              onClick={() => {
                onClose();
                openAuth();
              }}
            >
              <LuLogIn /> {t('auth.signIn')}
            </button>
          )}

          {account && (
            <Link to="/wallet" className="sheet-coins" onClick={onClose}>
              <span className="sheet-coins-main">
                <span className="sheet-coins-label">DAMEO Coins</span>
                <span className="sheet-coins-value">{cos?.balance !== null && cos?.balance !== undefined ? coins(cos.balance) : '—'}</span>
              </span>
              <span className="btn btn-primary btn-sm sheet-coins-add">
                <LuPlus /> {t('menu.topUp')}
              </span>
            </Link>
          )}

          {account && (
            <>
              <ul className="menu-tiles menu-tiles-round">
                {tiles.map((i) => (
                  <li key={i.to}>
                    {i.soon ? (
                      <button type="button" className={`menu-tile menu-tile-soon ${winter && ART[i.to] ? 'menu-tile-art' : ''}`} onClick={() => toast('info', t('menu.soonToast'))}>
                        {winter && ART[i.to] ? <img src={`${isIceFire() ? 's3' : 'winter'}/menu/${ART[i.to]}.webp`} alt="" width={52} height={52} decoding="async" /> : <i.icon />}
                        <span>{t(i.key)}</span>
                        <em className="menu-soon">{t('menu.soon')}</em>
                      </button>
                    ) : (
                      <Link to={i.to} className={`menu-tile ${winter && ART[i.to] ? 'menu-tile-art' : ''}`} onClick={onClose}>
                        {winter && ART[i.to] ? <img src={`${isIceFire() ? 's3' : 'winter'}/menu/${ART[i.to]}.webp`} alt="" width={52} height={52} decoding="async" /> : <i.icon />}
                        <span>{t(i.key)}</span>
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}

          <ul className="menu-rows menu-rows-card">
            {mine.map(row)}
            {help.map(row)}
          </ul>

          <div className="sheet-prefs">
            <div className="seg" role="radiogroup" aria-label={t('settings.language')}>
              {LANGS.map((l) => (
                <button key={l.code} role="radio" aria-checked={lang === l.code} className={`seg-btn ${lang === l.code ? 'seg-on' : ''}`} onClick={() => setLang(l.code)}>
                  {l.code.toUpperCase()}
                </button>
              ))}
            </div>
            {mode === 'live' && signedIn && inTelegram && me && me.rating < RATING_RESET_TARGET && (
              <button
                className="btn btn-secondary btn-sm rating-reset-btn"
                disabled={resetBusy}
                onClick={async () => {
                  const msg = t('reset.confirm', { r: me.rating, n: RATING_RESET_PRICE });
                  const ok = await new Promise<boolean>((res) => (tg?.showConfirm ? tg.showConfirm(msg, res) : res(window.confirm(msg))));
                  if (!ok) return;
                  setResetBusy(true);
                  const r = await buyRatingReset(lang === 'en' ? 'en' : 'uz');
                  setResetBusy(false);
                  if (r.ok) {
                    toast('success', t('reset.done', { r: r.rating }));
                    void refresh();
                  } else if (r.error === 'too-soon') toast('info', t('reset.tooSoon', { d: r.nextAt ? new Date(r.nextAt).toLocaleDateString() : '' }));
                  else if (r.error === 'pending') toast('info', t('reset.pending'));
                  else if (r.error !== 'cancelled') toast('error', t('reset.failed'));
                }}
              >
                ↺ {RATING_RESET_TARGET} · {RATING_RESET_PRICE}⭐
              </button>
            )}
          </div>

          {account && !inTelegram && (
            <button
              className="menu-row menu-row-danger"
              onClick={() => {
                onClose();
                void signOut();
              }}
            >
              <span className="menu-row-ico">
                <LuLogOut />
              </span>
              <span className="menu-row-label">{t('auth.signOut')}</span>
            </button>
          )}
        </div>
      </nav>
    </div>,
    document.body,
  );
}
