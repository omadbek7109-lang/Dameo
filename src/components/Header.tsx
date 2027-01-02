import { LuArrowLeft, LuBell, LuCheck, LuGlobe, LuMenu, LuMoon, LuSun, LuTrophy, LuUser, LuHouse, LuSwords, LuStore, LuPartyPopper, LuMail } from 'react-icons/lu';
import type { IconType } from 'react-icons';
import { useAuth } from '../auth/AuthProvider.tsx';
import { LANGS, useI18n, type TKey } from '../i18n/index.tsx';
import { Link, useRoute, navigate } from '../router.tsx';
import { useTheme } from '../theme/ThemeProvider.tsx';
import { inTelegram } from '../services/telegram.ts';
import { LevelBadge } from './Avatar.tsx';
import { setChatTop } from './chatTop.ts';
import { Avatar } from './Avatar.tsx';
import { useWorn } from './PassArt.tsx';
import { useAuthDialog } from './AuthDialog.tsx';
import { Logo } from './Logo.tsx';
import { Popover } from './Popover.tsx';
import { MenuSheet } from './MenuSheet.tsx';
import { openMainMenu, useMainMenuOpen } from './menuStore.ts';
import { CoinBadge } from './ShopParts.tsx';
import { useNyBadge } from './NewYearCover.tsx';
import { nyBoxSeason } from '../services/newYearBox.ts';
import { isIceFire } from '../services/season.ts';
import { useCosmetics } from '../cosmetics/CosmeticsProvider.tsx';

export const NAV: Array<{ to: string; key: TKey; short?: TKey; icon: IconType; match: (p: string) => boolean; menu?: boolean }> = [
  { to: '/', key: 'nav.home', icon: LuHouse, match: (p) => p === '/' },
  { to: '/play', key: 'nav.play', icon: LuSwords, match: (p) => p.startsWith('/play') || p.startsWith('/game') },
  // Event: right after O'yinlar, in the middle — a plain tab like the others (owner, 11 Dec 2026: no gold circle)
  { to: '/event', key: 'ev.menu', icon: LuPartyPopper, match: (p) => p.startsWith('/event') },
  // the rating sits in the middle; tournaments / daily rating live inside it
  { to: '/leaderboard', key: 'nav.leaderboard', short: 'nav.leaderboard.short', icon: LuTrophy, match: (p) => p.startsWith('/leaderboard') || p.startsWith('/tournaments') },
  { to: '/shop', key: 'nav.shop', icon: LuStore, match: (p) => p.startsWith('/shop') || p.startsWith('/inventory') || p.startsWith('/wallet') },
  // the Profil tab opens the main menu (coins, places, settings); the header avatar opens the profile page itself
  { to: '/profile', key: 'nav.profile', icon: LuUser, match: (p) => p.startsWith('/profile') || p.startsWith('/friends') || p.startsWith('/achievements'), menu: true },
];

/** until 3 January the bottom bar shows the New Year box in the Shop's place (the Shop keeps its tile on the Arena) */
const NY_TAB: (typeof NAV)[number] = { to: '/quti', key: 'nyb.tab', icon: LuMail, match: (p) => p.startsWith('/quti') };
// Season 03: the Arena has no Shop tile any more, so the Shop is back here
const bottomNav = () => (nyBoxSeason() && !isIceFire() ? NAV.map((n) => (n.to === '/shop' ? NY_TAB : n)) : NAV);

export function Header() {
  const { t, lang, setLang, relative } = useI18n();
  const { theme, toggle } = useTheme();
  const { me, mode, signedIn, signOut, notifications, markAllRead } = useAuth();
  const worn = useWorn(me?.id);
  const { openAuth } = useAuthDialog();
  const { path } = useRoute();
  const unread = notifications.filter((n) => !n.read).length;
  const cos = useCosmetics();
  const menuOpen = useMainMenuOpen();

  return (
    <header className="header">
      <div className="header-inner">
        {path.startsWith('/chat') ? (
          // full-screen chat: no tab bar, the ☰ button becomes the way out (back to the Arena)
          <button className="icon-btn header-menu-btn header-back-btn" onClick={() => navigate('/')} aria-label={t('achat.exit')}>
            <LuArrowLeft />
          </button>
        ) : (
          signedIn &&
          me && (
            <button className="icon-btn header-menu-btn" onClick={openMainMenu} aria-label={t('menu.title')} aria-controls="main-menu">
              <LuMenu />
            </button>
          )
        )}
        {/* the chat's name, online count and "… yozmoqda" (ArenaChat renders them here) */}
        {path.startsWith('/chat') && <div ref={setChatTop} className="achat-top" />}
        <Link to="/" className="brand" aria-label={t('nav.home')}>
          <Logo size={34} />
        </Link>
        <nav className="nav-desktop" aria-label={t('a11y.mainNav')}>
          {NAV.slice(0, 5).map((n) => (
            <Link key={n.to} to={n.to} className={`nav-link ${n.match(path) ? 'nav-active' : ''}`} aria-current={n.match(path) ? 'page' : undefined}>
              {t(n.key)}
            </Link>
          ))}
        </nav>
        <div className="header-tools">
          {mode === 'live' && signedIn && <CoinBadge value={cos?.balance ?? null} to="/wallet" className="coin-badge-header" />}
          {mode === 'demo' && (
            <span className="badge badge-demo hide-sm" title={t('demo.modeHint')}>
              {t('demo.mode')}
            </span>
          )}

          <Popover
            id="lang-menu"
            className="hide-sm"
            button={({ open, toggle: tg, ref, id }) => (
              <button ref={ref} className="icon-btn icon-btn-text" onClick={tg} aria-haspopup="menu" aria-expanded={open} aria-controls={id} aria-label={t('a11y.language')}>
                <LuGlobe />
                <span className="icon-btn-label">{lang.toUpperCase()}</span>
              </button>
            )}
          >
            {(close) => (
              <ul className="menu" role="menu">
                {LANGS.map((l) => (
                  <li key={l.code} role="none">
                    <button
                      role="menuitemradio"
                      aria-checked={lang === l.code}
                      className="menu-item"
                      onClick={() => {
                        setLang(l.code);
                        close();
                      }}
                    >
                      <span>{l.label}</span>
                      {lang === l.code && <LuCheck />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Popover>



          <Popover
            id="notif-menu"
            className="popover-notif"
            button={({ open, toggle: tg, ref, id }) => (
              <button ref={ref} className="icon-btn notif-btn" onClick={tg} aria-haspopup="dialog" aria-expanded={open} aria-controls={id} aria-label={unread > 0 ? t('notif.unread', { n: unread }) : t('notif.title')}>
                <LuBell />
                {unread > 0 && <span className="notif-count">{unread > 9 ? '9+' : unread}</span>}
              </button>
            )}
          >
            {(close) => (
              <div className="notif-panel">
                <div className="notif-head">
                  <strong>{t('notif.title')}</strong>
                  {unread > 0 && (
                    <button className="link-btn" onClick={markAllRead}>
                      {t('notif.markRead')}
                    </button>
                  )}
                </div>
                {notifications.length === 0 ? (
                  <p className="muted small notif-empty">{t('notif.empty')}</p>
                ) : (
                  <ul className="notif-list">
                    {notifications.slice(0, 8).map((n) => (
                      <li key={n.id} className={n.read ? '' : 'unread'}>
                        {n.href ? (
                          <Link to={n.href} className="notif-link" onClick={close}>
                            {n.text}
                          </Link>
                        ) : (
                          <span>{n.text}</span>
                        )}
                        <time className="muted small">{relative(n.ts)}</time>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Popover>

          {signedIn && me ? (
            // the avatar opens my profile page; the menu lives on the bottom "Profil" tab and the ☰ button
            <Link to="/profile" className="user-btn" aria-label={t('menu.myProfile')}>
              <Avatar name={me.username} seed={me.avatar} size={34} userId={me.id} frame={worn.frame ?? undefined} />
            </Link>
          ) : (
            <>
              <button className="btn btn-primary btn-sm" onClick={openAuth}>
                {t('auth.signIn')}
              </button>
              <button className="icon-btn" onClick={openMainMenu} aria-label={t('menu.title')} aria-controls="main-menu">
                <LuMenu />
              </button>
            </>
          )}
          <MenuSheet />
        </div>
      </div>
    </header>
  );
}

export function BottomNav() {
  const t = useI18n().t;
  const { path } = useRoute();
  const menuOpen = useMainMenuOpen();
  const letters = useNyBadge();
  return (
    <nav className="bottom-nav" aria-label={t('a11y.mainNav')}>
      {bottomNav().map((n) => {
        const Icon = n.icon;
        if (n.menu) {
          const active = menuOpen || n.match(path);
          return (
            <button key={n.to} type="button" className={`bn-item ${active ? 'bn-active' : ''}`} onClick={openMainMenu} aria-haspopup="dialog" aria-expanded={menuOpen} aria-controls="main-menu">
              <Icon />
              <span>{t(n.short ?? n.key)}</span>
            </button>
          );
        }
        const active = n.match(path) && !menuOpen;
        return (
          <Link key={n.to} to={n.to} className={`bn-item ${active ? 'bn-active' : ''}`} aria-current={active ? 'page' : undefined}>
            <Icon />
            {n === NY_TAB && letters > 0 && <span className="notif-count bn-count">{letters > 99 ? '99+' : letters}</span>}
            <span>{t(n.short ?? n.key)}</span>
          </Link>
        );
      })}
    </nav>
  );
}
