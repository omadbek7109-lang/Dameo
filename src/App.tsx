import { isWinter } from './services/season.ts';
import { useEffect, useState } from 'react';
import { useAuth } from './auth/AuthProvider.tsx';
import { Header, BottomNav } from './components/Header.tsx';
import { SplashLoader } from './components/States.tsx';
import { ChallengeInbox } from './components/Lobby.tsx';
import { FairCover } from './components/FairCover.tsx';
import { ResumeGame } from './components/ResumeGame.tsx';
import { useI18n } from './i18n/index.tsx';
import { ArenaChat } from './pages/ArenaChat.tsx';
import { EventInvitePopup } from './components/EventInvitePopup.tsx';
import { loadLegends } from './services/legends.ts';
import { loadTitle } from './services/eventWeek.ts';
import { Events } from './pages/Events.tsx';
import { NewYearBox } from './pages/NewYearBox.tsx';
import { YearRecap } from './pages/YearRecap.tsx';
import { YearRecapOpener } from './components/YearRecapOpener.tsx';
import { NewYearCover } from './components/NewYearCover.tsx';
import { NewYearSalute } from './components/NewYearSalute.tsx';
import { Friends } from './pages/Friends.tsx';
import { Game } from './pages/Game.tsx';
import { Home } from './pages/Home.tsx';
import { Leaderboard } from './pages/Leaderboard.tsx';
import { Play } from './pages/Play.tsx';
import { Profile } from './pages/Profile.tsx';
import { Settings } from './pages/Settings.tsx';
import { Shop } from './pages/Shop.tsx';
import { Inventory } from './pages/Inventory.tsx';
import { Wallet } from './pages/Wallet.tsx';
import { Referral } from './pages/Referral.tsx';
import { Missions } from './pages/Missions.tsx';
import { Pass } from './pages/Pass.tsx';
import { Admin } from './pages/Admin.tsx';
import { Live } from './pages/Live.tsx';
import { Watch } from './pages/Watch.tsx';
import { Archive } from './pages/Archive.tsx';
import { VirtualProfile } from './pages/VirtualProfile.tsx';
import { AchievementsPage } from './components/Achievements.tsx';
import { About, Blocked, Feedback, Help } from './pages/Info.tsx';
import { Link, useRoute } from './router.tsx';

function NotFound() {
  const { t } = useI18n();
  return (
    <div className="page">
      <div className="card state">
        <div className="state-title">{t('notFound.title')}</div>
        <Link to="/" className="btn btn-primary">
          {t('nav.home')}
        </Link>
      </div>
    </div>
  );
}

export function App() {
  const [up, setUp] = useState(false); // the intro is over
  const { path } = useRoute();
  return (
    <>
      <Shell onUp={setUp} />
      {up && <NewYearSalute busy={path.startsWith('/game') || path.startsWith('/event/')} />}
    </>
  );
}

function Shell({ onUp }: { onUp: (up: boolean) => void }) {
  // Winter Season 02 look (1 Dec – 10 Jan); outside the dates the usual purple DAMEO
  useEffect(() => {
    document.documentElement.classList.toggle('theme-winter', isWinter());
  }, []);

  const route = useRoute();
  const { ready, tgError } = useAuth();
  const { t } = useI18n();
  const top = route.segments[0] ?? '';
  // Afsonalar (Prestige) board: small, loaded once for the badges after names
  useEffect(() => {
    void loadLegends();
    void loadTitle();
  }, []);
  // the intro stays at least ~2 s from the page start (owner, 12 Dec 2026) and, in winter, until the intro art has
  // loaded (it is preloaded by index.html) — at most ~6 s, so a slow network never keeps players out
  const [minTime, setMinTime] = useState(false);
  const [artReady, setArtReady] = useState(() => !isWinter());
  useEffect(() => {
    const id = window.setTimeout(() => setMinTime(true), Math.max(0, 2000 - performance.now()));
    let cap = 0;
    if (isWinter()) {
      const im = new Image();
      im.onload = im.onerror = () => setArtReady(true);
      im.src = '/winter/splash.webp';
      if (im.complete) setArtReady(true);
      cap = window.setTimeout(() => setArtReady(true), Math.max(0, 6000 - performance.now()));
    }
    return () => {
      window.clearTimeout(id);
      window.clearTimeout(cap);
    };
  }, []);
  const introDone = minTime && artReady;

  useEffect(() => {
    if (ready && introDone) onUp(true);
  }, [ready, introDone, onUp]);

  // the boot copy of the intro (index.html) goes away once the app has drawn its own (identical) intro
  useEffect(() => {
    document.getElementById('boot-splash')?.remove();
  }, []);

  useEffect(() => {
    document.title = `DAMEO — ${t('brand.tagline')}`;
  }, [t]);

  if (!ready || !introDone) return <SplashLoader />;

  // 🎁 Yangi yil qutisi: a full-screen page of its own, without the header and the tab bar
  if (top === 'quti') return <NewYearBox />;
  // ✨ 2026-yil yakuni
  if (top === 'yil') return <YearRecap />;

  let page;
  switch (top) {
    case '':
      page = <Home />;
      break;
    case 'play':
      page = <Play />;
      break;
    case 'game':
      page = <Game />;
      break;
    case 'leaderboard':
      page = <Leaderboard />;
      break;
    case 'tournaments':
      page = <Leaderboard initialTab="tournaments" />;
      break;
    case 'friends':
      page = <Friends />;
      break;
    case 'profile':
      page = <Profile />;
      break;
    case 'achievements':
      page = <AchievementsPage />;
      break;
    case 'vp':
      page = <VirtualProfile />;
      break;
    case 'settings':
      page = <Settings />;
      break;
    case 'shop':
      page = <Shop />;
      break;
    case 'inventory':
      page = <Inventory />;
      break;
    case 'wallet':
      page = <Wallet />;
      break;
    case 'missions':
      page = <Missions />;
      break;
    case 'chat':
      page = <ArenaChat />;
      break;
    case 'event':
      page = <Events />;
      break;
    case 'pass':
      page = <Pass />;
      break;
    case 'referral':
      page = <Referral />;
      break;
    case 'admin':
      page = <Admin />;
      break;
    case 'live':
      page = <Live />;
      break;
    case 'watch':
      page = <Watch />;
      break;
    case 'archive':
      page = <Archive />;
      break;
    case 'help':
      page = <Help />;
      break;
    case 'about':
      page = <About />;
      break;
    case 'feedback':
      page = <Feedback />;
      break;
    case 'blocked':
      page = <Blocked />;
      break;
    default:
      page = <NotFound />;
  }
  // "your game is still on" / sign-in trouble. On the winter Arena they stand under the banner: above it they would be
  // hidden behind its picture and push the whole page down.
  const notices = (
    <>
        {tgError && (
          <div className="page" style={{ paddingBottom: 0 }}>
            <div className="notice notice-warn" role="alert">
              {tgError === 'bot-token-missing' ? t('auth.tgTokenMissing') : t('auth.tgFailed', { err: tgError })}
            </div>
          </div>
        )}
        <ResumeGame />
    </>
  );
  const arena = top === '' && isWinter();
  if (arena) page = <Home notices={notices} />;
  return (
    <div className="app">
      <a href="#main" className="skip-link" onClick={(e) => (e.preventDefault(), document.getElementById('main')?.focus())}>
        {t('a11y.skip')}
      </a>
      <div className="ambient" aria-hidden="true" />
      <Header />
      {!arena && notices}
      <main id="main" tabIndex={-1} key={route.path} className="main page-enter">
        {page}
      </main>
      <footer className="footer">
        <span>© DAMEO · {t('brand.tagline')}</span>
        <span className="muted">{t('footer.free')}</span>
      </footer>
      <FairCover home={top === ''} />
      <YearRecapOpener home={top === ''} />
      <NewYearCover home={top === ''} />
      <ChallengeInbox />
      <EventInvitePopup />
      {!route.path.startsWith('/game') && !route.path.startsWith('/chat') && !route.path.startsWith('/event/') && <BottomNav />}
    </div>
  );
}
