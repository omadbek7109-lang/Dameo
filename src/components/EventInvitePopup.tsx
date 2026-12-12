import { useEffect, useState } from 'react';
import { LuPlay, LuX } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useI18n } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { answerJoin, onRoomEvents, type RoomEvent } from '../services/eventRoom.ts';
import { TICKET_COST } from '../services/eventTickets.ts';
import { haptic } from '../services/telegram.ts';
import { activeHostRoom, MODE_TITLE } from '../pages/EventRoom.tsx';
import { Avatar } from './Avatar.tsx';
import { Overlay } from './EventTickets.tsx';
import { useToast } from './Toast.tsx';

/**
 * App-wide: someone entered my Event room code (or tapped "Kirish" on my chat invite) while I am somewhere else in the
 * app — chat, shop, even a game. A window with the mode picture asks: start or decline. (On the room screen itself the
 * game starts by itself, so this stays quiet there.)
 */
export function EventInvitePopup() {
  const { t } = useI18n();
  const { me, mode } = useAuth();
  const { toast } = useToast();
  const [req, setReq] = useState<RoomEvent | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mode !== 'live' || !me) return;
    return onRoomEvents(
      (e) => {
        if (e.kind !== 'request' || e.code === activeHostRoom) return;
        haptic('win');
        setReq((cur) => (cur?.code === e.code ? cur : e));
      },
      { pollRequests: true },
    );
  }, [mode, me?.id]);
  // the guest waits at most ~1 minute for an answer
  useEffect(() => {
    if (!req) return;
    const id = window.setTimeout(() => setReq(null), 60_000);
    return () => window.clearTimeout(id);
  }, [req]);

  if (!req) return null;
  const answer = async (yes: boolean) => {
    if (busy) return;
    setBusy(true);
    const r = await answerJoin(req.code, yes);
    setBusy(false);
    const e = req;
    setReq(null);
    if (!r.ok) {
      toast('error', t('rm.closed'));
      return;
    }
    if (yes) navigate(`/event/room?mode=${e.mode}&host=${e.code}`);
  };
  return (
    <Overlay onClose={() => setReq(null)}>
      <div className="evp-card" role="dialog" aria-modal="true" aria-label={t('rm.reqTitle')} onClick={(ev) => ev.stopPropagation()}>
        <button type="button" className="tk-x" onClick={() => setReq(null)} aria-label={t('common.close')}>
          <LuX />
        </button>
        <img className="evp-art" src={`event/m-${req.mode}.webp`} alt="" aria-hidden="true" />
        <h2 className="evp-title">{t('rm.reqTitle')}</h2>
        <div className="evp-who">
          <Avatar name={req.name ?? '—'} seed={req.avatar} size={36} />
          <span>{t('rm.reqText', { name: req.name ?? '—', m: t(MODE_TITLE[req.mode] ?? 'tv.title') })}</span>
        </div>
        <span className="evp-code">{req.code}</span>
        <button type="button" className="tk-buy" onClick={() => void answer(true)} disabled={busy}>
          <LuPlay /> {t('rm.reqStart')}
        </button>
        <button type="button" className="tk-later" onClick={() => void answer(false)} disabled={busy}>
          {t('rm.reqDecline')}
        </button>
        <p className="evp-note">{t('rm.reqTicket', { n: TICKET_COST[req.mode] ?? 1 })}</p>
      </div>
    </Overlay>
  );
}
