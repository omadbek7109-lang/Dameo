import { useEffect, useState } from 'react';
import { LuLink, LuSwords } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { navigate, useRoute } from '../router.tsx';
import { myOpenGame, watchPairing, type OpenGame } from '../services/online.ts';

/**
 * 0062: after leaving the app (e.g. sharing a room link in Telegram closes the Mini App) the player gets back in:
 * a live game shows "back to the game"; a waiting room shows its code, and the app jumps into the game as soon as
 * the friend joins. Renders nothing otherwise, and never on the game screen.
 */
export function ResumeGame() {
  const { t } = useI18n();
  const { me, mode, signedIn } = useAuth();
  const route = useRoute();
  const [open, setOpen] = useState<OpenGame | null>(null);
  const onGame = route.path.startsWith('/game');
  const live = mode === 'live' && signedIn && !!me;

  useEffect(() => {
    if (!live || onGame) return;
    let alive = true;
    const check = () => myOpenGame().then((g) => alive && setOpen(g ?? null), () => {});
    check();
    const onVis = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [live, onGame, route.path]);

  // waiting room: go straight into the game when the friend joins
  const waitingId = open?.status === 'waiting' ? open.match_id : null;
  useEffect(() => {
    if (!waitingId || !me || onGame) return;
    return watchPairing(me.id, (id) => navigate(`/game?online=${id}`));
  }, [waitingId, me?.id, onGame]);

  if (!live || onGame || !open) return null;
  if (open.status === 'active') {
    return (
      <div className="page" style={{ paddingBottom: 0 }}>
        <div className="notice notice-warn" role="status" style={{ alignItems: 'center' }}>
          <LuSwords />
          <span style={{ flex: 1 }}>{t('resume.active')}</span>
          <button className="btn btn-primary btn-sm" onClick={() => navigate(`/game?online=${open.match_id}`)}>
            {t('resume.back')}
          </button>
        </div>
      </div>
    );
  }
  // the friends panel shows the waiting room itself
  if (route.path.startsWith('/play') && route.query.get('mode') === 'friends') return null;
  return (
    <div className="page" style={{ paddingBottom: 0 }}>
      <div className="notice" role="status" style={{ alignItems: 'center' }}>
        <LuLink />
        <span style={{ flex: 1 }}>{t('resume.waiting', { code: open.code ?? '' })}</span>
        <button className="btn btn-secondary btn-sm" onClick={() => navigate('/play?mode=friends')}>
          {t('resume.open')}
        </button>
      </div>
    </div>
  );
}
