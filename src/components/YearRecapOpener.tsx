import { useEffect } from 'react';
import { useAuth } from '../auth/AuthProvider.tsx';
import { navigate } from '../router.tsx';
import { readJSON } from '../services/localStore.ts';
import { nyCached, nyCoverSeen, NY_COVER_OPEN_KEY, NY_OPENS_AT } from '../services/newYearBox.ts';
import { myOpenGame } from '../services/online.ts';
import { recapSeason, recapSeen, YR_MIN_GAMES } from '../services/yearRecap.ts';

/** ✨ The year in review opens by itself, once, when a player with games comes to the Arena (31 Dec – 10 Jan). */
export function YearRecapOpener({ home }: { home: boolean }) {
  const { mode, signedIn, me } = useAuth();
  const played = !!me && me.wins + me.losses + me.draws >= YR_MIN_GAMES;
  useEffect(() => {
    const now = Date.now();
    if (!home || mode !== 'live' || !signedIn || !played || !recapSeason(now) || recapSeen()) return;
    // the New Year box has just opened and its letters are unread: they go first, this waits for the next visit
    if (now >= NY_OPENS_AT && nyCached()?.made && !readJSON<boolean>(NY_COVER_OPEN_KEY, false)) return;
    let alive = true;
    myOpenGame().then(
      (g) => {
        if (!alive || g) return; // a game is waiting
        nyCoverSeen(); // no second window right after this one
        navigate('/yil');
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [home, mode, signedIn, played]);
  return null;
}
