import { useEffect, useMemo, useRef, useState } from 'react';
import { LuArrowLeft, LuCheck, LuClock, LuCopy, LuLoader, LuMessageCircle, LuRotateCcw, LuWifiOff } from 'react-icons/lu';
import { sendMessage } from '../services/arenaChat.ts';
import { useAuth } from '../auth/AuthProvider.tsx';
import { OutOfTickets, TicketIcon, TicketShop } from '../components/EventTickets.tsx';
import { useToast } from '../components/Toast.tsx';
import { useI18n, type TKey } from '../i18n/index.tsx';
import { navigate, useRoute } from '../router.tsx';
import { TICKET_COST, canPlay, type TicketMode } from '../services/eventTickets.ts';
import {
  answerJoin, cleanCode, createServerRoom, isRoomCode, newPlayerId, onRoomEvents, openRoom, requestJoin, roomInfo, roomStarted,
  type OnlineCtx, type RoomStatus,
} from '../services/eventRoom.ts';
import { haptic } from '../services/telegram.ts';
import { QSET } from '../services/triviaQuestions.ts';
import { cleanEvery } from '../services/fateWheel.ts';
import { readJSON, writeJSON } from '../services/localStore.ts';
import { EventGame } from './EventGame.tsx';
import { SeyfGame } from './SeyfGame.tsx';

const ONLINE_MODES: TicketMode[] = ['quiz', 'kings', 'reverse', 'bomb', 'fog', 'trivia', 'choice', 'wheel', 'mine', 'seyf'];
const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
const isMode = (m: string | null): m is TicketMode => !!m && (ONLINE_MODES as string[]).includes(m);
export const MODE_TITLE: Record<TicketMode, TKey> = { quiz: 'ev.quizTitle', kings: 'ev.kingsTitle', reverse: 'ev.reverseTitle', bomb: 'ev.bombTitle', fog: 'ev.fogTitle', trivia: 'tv.title', choice: 'ch.title', wheel: 'wh.title', mine: 'mn.title', seyf: 'sf.title' };

const uidOf = (v: unknown) => (typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v) ? v : undefined);

type St = 'loading' | 'wait' | 'asking' | 'closed' | 'busy' | 'rejected' | 'full' | 'noTickets' | 'expired' | 'started';

/** the host's room that is on screen right now (the app-wide "someone wants to play" window stays quiet for it) */
export let activeHostRoom: string | null = null;

/**
 * /event/room?mode=quiz             → make a room on the server (host, white): 3 minutes to find a player
 * /event/room?mode=quiz&host=K7M2Q  → back to my room (from the chat, the bot's message or the app-wide window)
 * /event/room?code=K7M2Q            → ask to play in a room (guest, black); the host says yes (on this screen: by itself)
 * The game itself runs over Realtime broadcast (services/eventRoom.ts); this page keeps that connection open while
 * EventGame runs inside. Tickets are taken when the first move is made (EventGame).
 */
export function EventRoom() {
  const { t } = useI18n();
  const { me } = useAuth();
  const { toast } = useToast();
  const route = useRoute();
  const qMode = route.query.get('mode');
  const qCode = route.query.get('code');
  const host = !qCode && isMode(qMode);
  const [code, setCode] = useState(() => (host ? (isRoomCode(route.query.get('host') ?? '') ? route.query.get('host')! : '') : cleanCode(qCode ?? '')));
  const [expiresAt, setExpiresAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [hostName, setHostName] = useState('');
  /** wheel: moves between spins, chosen before the room is made; kept by code, because the host also comes back from the bot, the chat or the app-wide window */
  const everyKey = (c: string) => `dameo.ev.every.${c}`;
  const [every, setEvery] = useState<number>(() => cleanEvery(route.query.get('every') ?? readJSON<number | null>(everyKey(route.query.get('host') ?? ''), null)));
  const everyRef = useRef(every);
  everyRef.current = every;
  const myEvery = () => everyRef.current;
  const myId = useMemo(newPlayerId, []);
  const myName = me?.username ?? t('common.you');
  const [st, setSt] = useState<St>('loading');
  const [conn, setConn] = useState<RoomStatus>('connecting');
  const [roomMode, setRoomMode] = useState<TicketMode | null>(host ? (qMode as TicketMode) : null);
  const [ctx, setCtx] = useState<{ mode: TicketMode; online: OnlineCtx } | null>(null);
  const [shop, setShop] = useState(false);
  const [round, setRound] = useState(0); // a new room / a new request

  // 1) the room on the server: make one (host), come back to mine (host), or ask to join (guest)
  useEffect(() => {
    let alive = true;
    setSt('loading');
    (async () => {
      if (host) {
        const back = isRoomCode(code) ? await roomInfo(code) : null;
        if (!alive) return;
        if (back?.ok && back.mine && back.live) {
          setExpiresAt(back.expires_at);
          setSt('wait');
          return;
        }
        if (back?.ok && back.mine && !back.live && round === 0) {
          setSt('expired');
          return;
        }
        const r = await createServerRoom(qMode as TicketMode);
        if (!alive) return;
        if (!r.ok) {
          setSt(r.error === 'no_tickets' ? 'noTickets' : 'closed');
          return;
        }
        setCode(r.code);
        setExpiresAt(r.expires_at);
        if (qMode === 'wheel') writeJSON(everyKey(r.code), myEvery());
        window.history.replaceState(null, '', `#/event/room?mode=${qMode}&host=${r.code}${qMode === 'wheel' ? `&every=${myEvery()}` : ''}`);
        setSt('wait');
        return;
      }
      if (!isRoomCode(code)) return setSt('closed');
      const r = await requestJoin(code);
      if (!alive) return;
      if (!r.ok) {
        if (r.mode) setRoomMode(r.mode);
        if (r.error === 'own' && r.mode) {
          navigate(`/event/room?mode=${r.mode}&host=${code}`);
          return;
        }
        setSt(r.error === 'no_tickets' ? 'noTickets' : r.error === 'busy' ? 'busy' : 'closed');
        return;
      }
      setRoomMode(r.mode);
      setHostName(r.host_name);
      setExpiresAt(r.expires_at);
      setSt('asking');
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);

  // the 3-minute clock
  useEffect(() => {
    if (st !== 'wait' && st !== 'asking') return;
    const id = window.setInterval(() => {
      setNow(Date.now());
      if (expiresAt && Date.now() >= expiresAt) setSt(host ? 'expired' : 'closed');
    }, 1000);
    return () => window.clearInterval(id);
  }, [st, expiresAt, host]);

  // the host's own screen: the app-wide window stays quiet, a request here is answered "yes" by itself
  useEffect(() => {
    if (!host || !isRoomCode(code) || st !== 'wait') return;
    activeHostRoom = code;
    const off = onRoomEvents((e) => {
      if (e.kind === 'request' && e.code === code) void answerJoin(code, true);
    });
    return () => {
      off();
      if (activeHostRoom === code) activeHostRoom = null;
    };
  }, [host, code, st]);
  // the guest hears the host's answer
  useEffect(() => {
    if (host || st !== 'asking') return;
    return onRoomEvents((e) => {
      if (e.code !== code) return;
      if (e.kind === 'rejected') setSt('rejected');
    });
  }, [host, code, st]);

  // 2) the game connection (Realtime broadcast) while waiting: the host calls out, the guest answers
  useEffect(() => {
    if (!isRoomCode(code) || (st !== 'wait' && st !== 'asking')) return;
    const r = openRoom(code);
    const offS = r.onStatus(setConn);
    let started = false;
    let guest: string | null = null;
    let hostMode: TicketMode | null = null;
    const seed = Math.floor(Math.random() * 1e9);
    const hello = () => {
      if (started) return;
      if (host) r.send('host', { mode: qMode, name: myName, hid: myId, every: myEvery() });
      else if (hostMode) r.send('join', { gid: myId, name: myName, uid: me?.id, qset: QSET });
    };
    hello();
    const timer = window.setInterval(hello, 1500);
    const off = r.on((ev, p) => {
      if (host) {
        if (ev !== 'join' || typeof p.gid !== 'string') return;
        if (!guest) guest = p.gid;
        if (p.gid !== guest) {
          r.send('full', { gid: p.gid });
          return;
        }
        const name = String(p.name ?? '').slice(0, 32) || '—';
        const qset = Math.min(QSET, Number(p.qset) || 1);
        r.send('start', { gid: guest, seed, mode: qMode, hname: myName, huid: me?.id, gname: name, qset, every: myEvery() });
        if (!started) {
          started = true;
          void roomStarted(code);
          haptic('win');
          setCtx({ mode: qMode as TicketMode, online: { room: r, me: 'w', oppName: name, oppId: uidOf(p.uid), seed, code, qset, every: myEvery() } });
          setSt('started');
        }
        return;
      }
      if (ev === 'host' && !started && isMode(p.mode)) {
        hostMode = p.mode;
        setRoomMode(p.mode);
        setEvery(cleanEvery(p.every));
        r.send('join', { gid: myId, name: myName, uid: me?.id, qset: QSET });
      } else if (ev === 'start' && isMode(p.mode)) {
        if (p.gid !== myId) {
          if (!started) setSt('full');
          return;
        }
        if (!started) {
          started = true;
          void roomStarted(code);
          haptic('win');
          setCtx({ mode: p.mode, online: { room: r, me: 'b', oppName: String(p.hname ?? '').slice(0, 32) || '—', oppId: uidOf(p.huid), seed: Number(p.seed), code, qset: Math.min(QSET, Number(p.qset) || 1), every: cleanEvery(p.every) } });
          setSt('started');
        }
      } else if (ev === 'full' && p.gid === myId && !started) setSt('full');
    });
    return () => {
      off();
      offS();
      window.clearInterval(timer);
      // (a started game says 'bye' itself, EventGame) — the connection is closed either way, it used to keep polling
      if (!started) r.send('bye');
      window.setTimeout(() => r.close(), 600);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, st === 'wait' || st === 'asking' || st === 'started']);

  const [chatBusy, setChatBusy] = useState(false);
  const [chatSent, setChatSent] = useState(false);

  if (ctx) return ctx.mode === 'seyf' ? <SeyfGame online={ctx.online} /> : <EventGame mode={ctx.mode} online={ctx.online} />;

  const toChat = async () => {
    if (!roomMode || chatBusy) return;
    setChatBusy(true);
    const r = await sendMessage(t('rm.chatText', { m: t(MODE_TITLE[roomMode]) }), null, { code, mode: roomMode });
    setChatBusy(false);
    if (r.ok) {
      setChatSent(true);
      haptic('win');
      toast('success', t('rm.chatSent'));
    } else
      toast('error', r.error === 'slow' ? t('achat.wait', { n: Math.ceil((r.waitMs ?? 10_000) / 1000) }) : t('rm.chatFail', { e: r.error === 'muted' ? t('achat.muted') : t('achat.failed') }));
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      /* the code is on screen */
    }
    toast('success', t('rm.copied'));
  };

  return (
    <div className="page ev-hub ev-hub2 rm-page">
      <div className="ev-top">
        <button type="button" className="icon-btn" onClick={() => navigate('/event')} aria-label={t('ev.back')}>
          <LuArrowLeft />
        </button>
        <span className="ev-top-title">{t('rm.title')}</span>
        <span />
      </div>

      <section className="rm-card">
        {roomMode && <img className="rm-mode" src={`event/m-${roomMode}.webp`} alt={t(MODE_TITLE[roomMode])} />}
        {st === 'loading' ? (
          <p className="rm-wait">
            <LuLoader className="spin" /> {t('rm.loading')}
          </p>
        ) : st === 'closed' ? (
          <>
            <p className="rm-err">{t('rm.closed')}</p>
            <button type="button" className="tk-later" onClick={() => navigate('/event')}>
              {t('ev.back')}
            </button>
          </>
        ) : st === 'busy' ? (
          <>
            <p className="rm-err">{t('rm.busy')}</p>
            <button type="button" className="tk-later" onClick={() => setRound((x) => x + 1)}>
              {t('rm.retry')}
            </button>
          </>
        ) : st === 'rejected' ? (
          <>
            <p className="rm-err">{t('rm.rejected', { name: hostName })}</p>
            <button type="button" className="tk-later" onClick={() => navigate('/event')}>
              {t('ev.back')}
            </button>
          </>
        ) : st === 'expired' ? (
          <>
            <p className="rm-err">{t('rm.expired')}</p>
            <button type="button" className="tk-buy" onClick={() => setRound((x) => x + 1)}>
              <LuRotateCcw /> {t('rm.newRoom')}
            </button>
          </>
        ) : st === 'full' ? (
          <p className="rm-err">{t('rm.full')}</p>
        ) : st === 'noTickets' ? (
          <p className="rm-err">{t('tk.outTitle')}</p>
        ) : (
          <>
            <span className="rm-label">{t('rm.code')}</span>
            <b className="rm-code">{code}</b>
            {expiresAt > 0 && (
              <span className="rm-timer">
                <LuClock /> {mmss(Math.max(0, expiresAt - now))}
              </span>
            )}
            {host ? (
              <>
                <p className="rm-wait">
                  <span className="rm-dots" aria-hidden="true" /> {t('rm.hostWait')}
                </p>
                <p className="rm-hint">{t('rm.hint')}</p>
                <button type="button" className="tk-buy" onClick={toChat} disabled={chatBusy || chatSent}>
                  {chatBusy ? <LuLoader className="spin" /> : chatSent ? <LuCheck /> : <LuMessageCircle />} {chatSent ? t('rm.chatSent') : t('rm.toChat')}
                </button>
                <button type="button" className="tk-later" onClick={copy}>
                  <LuCopy /> {t('rm.copy')}
                </button>
                <p className="rm-hint rm-hint-small">{t('rm.leaveOk')}</p>
              </>
            ) : (
              <p className="rm-wait">
                <span className="rm-dots" aria-hidden="true" /> {t('rm.asking', { name: hostName })}
              </p>
            )}
            {roomMode === 'wheel' && <p className="rm-pay">🎡 {t('wh.everyN', { n: every })}</p>}
            {roomMode && (
              <p className="rm-pay">
                <TicketIcon /> {t('rm.payNote', { n: TICKET_COST[roomMode] })}
              </p>
            )}
          </>
        )}
        {conn === 'closed' && (
          <p className="rm-conn">
            <LuWifiOff /> {t('rm.conn')}
          </p>
        )}
      </section>

      <OutOfTickets open={st === 'noTickets' && !shop} onClose={() => navigate('/event')} onShop={() => setShop(true)} />
      <TicketShop
        open={shop}
        onClose={() => {
          setShop(false);
          if (roomMode && canPlay(roomMode)) setRound((x) => x + 1);
        }}
      />
    </div>
  );
}
