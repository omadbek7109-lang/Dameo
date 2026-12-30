import { KingMark, useKing } from '../components/WeekKing.tsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LuArrowLeft, LuDelete, LuMusic, LuMusic2, LuRotateCcw } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { OutOfTickets, TicketIcon, TicketShop } from '../components/EventTickets.tsx';
import { useI18n, type TKey } from '../i18n/index.tsx';
import { navigate, useRoute } from '../router.tsx';
import { useCosmetics } from '../cosmetics/CosmeticsProvider.tsx';
import type { OnlineCtx } from '../services/eventRoom.ts';
import { LeaveGuard } from '../components/LeaveGuard.tsx';
import { WeekGain } from '../components/EventWeek.tsx';
import { TICKET_COST, canPlay, enterWithPass, newPass, payPower, serverPass, useTickets } from '../services/eventTickets.ts';
import { reportResult, type Gain, type GameResult } from '../services/eventWeek.ts';
import { readString, writeString } from '../services/localStore.ts';
import { POWER_PRICE, SeyfMatch, type Guess, type SeyfLevel, type SeyfSound } from '../services/seyf.ts';
import { playSound, quizSound, startEventMusic, stopEventMusic } from '../services/sound.ts';
import { haptic } from '../services/telegram.ts';
import { useToast } from '../components/Toast.tsx';

const MUSIC_KEY = 'dameo.event.music';

const sound = (s: SeyfSound) => {
  if (s === 'key') quizSound('tick');
  else if (s === 'turn') quizSound('go');
  else if (s === 'hit') playSound('move');
  else if (s === 'miss') quizSound('wrong');
  else if (s === 'open') quizSound('right');
  else if (s === 'power') quizSound('question');
  else {
    playSound(s);
    haptic(s === 'win' ? 'win' : 'move');
  }
};

/** /event/seyf — "Seyf" against the bot; with `online` against a friend in the same room */
/** the guesses so far. Goes to the newest line only when a line is added: the page redraws every second, and the list must stay where the player scrolled it */
function Log({ rows }: { rows: Guess[] }) {
  const { t } = useI18n();
  const box = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [rows.length]);
  return (
    <ol ref={box}>
      {rows.map((g, i) => (
        <li key={i}>
          <b>{g.c}</b>
          <span>
            <i className="sf-a" aria-label={t('sf.inPlace')}>{g.a}</i>
            <i className="sf-b" aria-label={t('sf.elsewhere')}>{g.b}</i>
          </span>
        </li>
      ))}
    </ol>
  );
}

export function SeyfGame({ online }: { online?: OnlineCtx }) {
  const { t } = useI18n();
  const { me } = useAuth();
  const meKing = useKing(me?.id);
  const oppKing = useKing(online?.oppId);
  const wallet = useCosmetics();
  const { toast } = useToast();
  const route = useRoute();
  const lvlQ = route.query.get('lvl') ?? '';
  const level = (['easy', 'medium', 'hard'].includes(lvlQ) ? lvlQ : 'medium') as SeyfLevel;
  const pass = online ? `room:${online.code}:${online.seed}` : route.query.get('t');
  const [round, setRound] = useState<{ pass: string | null }>({ pass });
  const [, setTick] = useState(0);
  const redraw = useCallback(() => setTick((x) => x + 1), []);
  const [ask, setAsk] = useState<'lupa' | 'x2' | null>(null);
  const [busy, setBusy] = useState(false);
  const [shop, setShop] = useState(false);
  const [noTickets, setNoTickets] = useState(false);
  const [music, setMusic] = useState(() => readString(MUSIC_KEY) !== 'off');
  const tickets = useTickets();
  const [m, setM] = useState<SeyfMatch | null>(null);
  const oppName = online?.oppName ?? t('ev.bot');
  const myName = me?.username ?? t('common.you');

  useEffect(() => {
    if (!round.pass) {
      navigate('/event'); // games start only from the Event hub (that is where the ticket is shown)
      return;
    }
    const start = Math.random() < 0.5 ? 'me' : 'op';
    const match = new SeyfMatch({
      room: online?.room,
      // both phones know the seed: the same player starts on both
      first: online ? (((Number(online.seed) || 0) % 2 === 0) === (online.me === 'w') ? 'me' : 'op') : start,
      level,
      pay: () => (online ? enterWithPass('seyf', round.pass!) : enterWithPass('seyf', round.pass!, level)),
      change: redraw,
      sound,
    });
    setM(match);
    return () => match.destroy();
  }, [round, online, level]);

  // the opponent left, or no signal for 25 s
  useEffect(() => {
    if (!online || !m) return;
    let seen = Date.now();
    const off = online.room.on((ev) => {
      seen = Date.now();
      if (ev === 'bye') m.left();
    });
    const id = window.setInterval(() => {
      const now = Date.now();
      if (now - online.room.aliveAt() > 7000) seen = now; // I am the one without a connection: his 25 s start again
      else if (now - seen > 25_000) m.left();
    }, 2000);
    // leaving in any way (back, closing the app) tells the opponent at once
    const bye = () => m.phase !== 'over' && online.room.send('bye');
    window.addEventListener('pagehide', bye);
    return () => {
      off();
      window.clearInterval(id);
      window.removeEventListener('pagehide', bye);
      bye();
    };
  }, [online, m]);

  useEffect(() => {
    const id = window.setInterval(redraw, 250);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    if (music) startEventMusic('heist');
    else stopEventMusic();
    writeString(MUSIC_KEY, music ? 'on' : 'off');
  }, [music]);
  useEffect(() => () => stopEventMusic(), []);

  const phase = m?.phase ?? 'set';
  const over = phase === 'over';
  /** points for the weekly rating, once per game; leaving before both codes are locked is not a game */
  const [gain, setGain] = useState<Gain | null>(null);
  const result = m?.s.result;
  const played = !!m && m.s.log.me.length + m.s.log.op.length > 0;
  const end = useRef<{ pass: string; result: GameResult } | null>(null);
  end.current = over && result && played && round.pass ? { pass: serverPass(round.pass), result: result === 'me' ? 'win' : result === 'op' ? 'loss' : 'draw' } : null;
  useEffect(() => {
    setGain(null);
    if (!over) return;
    let sent = false;
    let here = true;
    const send = () => {
      if (sent || !end.current) return;
      sent = true;
      void reportResult(end.current.pass, end.current.result).then((g) => here && setGain(g));
    };
    // online: his code is shown and checked first (a wrong answer turns the result round)
    const id = window.setTimeout(send, online ? 2500 : 0);
    return () => {
      here = false;
      window.clearTimeout(id);
      send();
    };
  }, [over, round]);
  const myTurn = !!m?.myTurn;
  useEffect(() => {
    if (!myTurn) setAsk(null); // the time ran out while the question was open
  }, [myTurn]);

  // keyboard (desktop)
  useEffect(() => {
    if (!m) return;
    const k = (e: KeyboardEvent) => {
      if (ask || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^\d$/.test(e.key)) m.type(e.key);
      else if (e.key === 'Backspace') m.erase();
      else if (e.key === 'Enter' && !(e.target as HTMLElement).closest?.('button')) m.ok();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [m, ask]);

  const leave = () => {
    navigate('/event');
  };
  const again = () => {
    if (!canPlay('seyf')) setNoTickets(true);
    else setRound({ pass: newPass() });
  };

  const best = useMemo(() => (m?.s.log.me ?? []).length, [m, m?.s.log.me.length]);
  if (!m) return null;
  const { s } = m;
  const canType = (phase === 'set' || myTurn) && !m.unpaid;
  const coins = wallet?.balance ?? 0;
  const poor = coins < POWER_PRICE;
  const secs = m.deadline ? Math.max(0, Math.ceil((m.deadline - Date.now()) / 1000)) : null;
  const hint = myTurn ? s.lupa.me : null;
  const lost = m.unpaid || noTickets;

  const onLupa = () => (m.lupaUseful() ? setAsk('lupa') : m.sayLupaUseless());
  // the coins are taken first; if the turn runs out meanwhile, the power stays paid and the next tap of this game is free
  const yes = async () => {
    const k = ask;
    if (!k || busy) return;
    setBusy(true);
    const r = await payPower(round.pass!, k);
    setBusy(false);
    setAsk(null);
    if (r !== 'ok') return toast('error', t(r === 'coins' ? 'sf.poor' : 'tk.failed'));
    void wallet?.refreshWallet();
    if (k === 'lupa') m.useLupa();
    else m.useX2();
  };
  const line = m.msg.p ? t(m.msg.k as TKey, { ...m.msg.p }) : t(m.msg.k as TKey, { a: oppName });

  const player = (isMe: boolean) => (
    <div className={`sf-pl ${!over && phase !== 'wait' && (phase === 'set' ? isMe : (s.turn === 'me') === isMe) ? 'is-on' : ''} ${(isMe ? meKing : oppKing) ? 'wk-gold' : ''}`}>
      {isMe ? <Avatar name={myName} seed={me?.avatar} size={28} userId={me?.id} /> : online ? <Avatar name={oppName} size={28} /> : <span aria-hidden="true">🤖</span>}
      <b>{isMe ? myName : oppName}</b>
      {(isMe ? meKing : oppKing) && <KingMark small />}
    </div>
  );
  const why = m.cheat ? t('sf.cheat') : m.gone ? t('ev.oppGone') : s.result === 'me' ? t('sf.wonIn', { n: best }) : s.result === 'draw' ? t('sf.drawBoth') : t('sf.lostIn', { a: oppName, n: s.log.op.length });

  return createPortal(
    <div className={`sf ${over ? 'is-over' : ''}`} role="dialog" aria-label={t('sf.title')}>
      <div className="sf-in">
        <header className="sf-head">
          <button type="button" className="sf-key" onClick={leave} aria-label={t('ev.back')}>
            <LuArrowLeft />
          </button>
          {player(true)}
          <strong className={`sf-time ${secs !== null && secs <= 7 && myTurn ? 'is-low' : ''}`}>{secs ?? ''}</strong>
          {player(false)}
          <button type="button" className="sf-key" onClick={() => setMusic((v) => !v)} aria-label={t('ev.music')} aria-pressed={music}>
            {music ? <LuMusic /> : <LuMusic2 />}
          </button>
        </header>

        <div className={`sf-safe ${over ? 'is-open' : Math.max(s.log.me.length, s.log.op.length) > 4 ? 'is-long' : ''}`}>
          <img src="event/seyf/closed.webp" alt="" />
          <span className="sf-wheel" style={{ transform: `rotate(${m.input.length * 60}deg)` }} />
          <img className="sf-opened" src="event/seyf/open.webp" alt="" />
          <div className="sf-disp" aria-label={m.input}>
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={m.input[i] ? '' : hint?.i === i ? 'is-hint' : 'is-empty'}>
                {m.input[i] ?? (hint?.i === i ? hint.d : '•')}
              </span>
            ))}
          </div>
        </div>

        <p className="sf-msg" role="status">
          {over ? t(s.result === 'draw' ? 'sf.bothOpen' : s.result === 'me' ? 'sf.opened' : 'sf.yoursOpen') : line}
        </p>

        {over ? (
          <div className="sf-end">
            <h2>{t(s.result === 'draw' ? 'ev.draw' : s.result === 'me' ? 'ev.win' : online ? 'ev.lossOpp' : 'ev.loss')}</h2>
            <p>{why}</p>
            {m.opCode && <p>{t('sf.codeWas', { a: oppName })} <b>{m.opCode}</b></p>}
            <WeekGain gain={gain} />
            <button type="button" className="sf-key sf-go" onClick={online ? () => navigate(`/event/room?mode=seyf&r=${newPass()}`) : again}>
              <LuRotateCcw /> {t(online ? 'rm.newRoom' : 'ev.again')} · <TicketIcon size={22} /> {TICKET_COST.seyf}
            </button>
            <button type="button" className="sf-key" onClick={() => navigate('/event')}>
              {t('ev.toEvents')}
            </button>
            <small>{t('tk.have', { n: tickets })}</small>
          </div>
        ) : (
          <>
            {phase === 'play' ? (
              <div className="sf-logs">
                <section>
                  <h3>{t('sf.youGuess')} {s.lupa.me && <b>{[0, 1, 2, 3].map((i) => (i === s.lupa.me!.i ? s.lupa.me!.d : '•'))}</b>}</h3>
                  <Log rows={s.log.me} />
                </section>
                <section>
                  <h3>{t('sf.yourCode')} <b>{m.myCode}</b></h3>
                  <Log rows={s.log.op} />
                </section>
                <p>
                  <i className="sf-a" /> {t('sf.inPlace')} <i className="sf-b" /> {t('sf.elsewhere')}
                </p>
              </div>
            ) : (
              <p className="sf-note">{t('sf.setNote')}</p>
            )}
            <div className="sf-pad">
              {[...'1234567890'].map((d) => (
                <button key={d} type="button" className="sf-key" disabled={!canType || m.input.length > 3} onClick={() => m.type(d)}>
                  {d}
                </button>
              ))}
              {phase !== 'play' ? (
                <button type="button" className="sf-key sf-txt sf-w2" disabled={phase !== 'set'} onClick={() => m.random()}>
                  {t('mn.random')}
                </button>
              ) : (
                  <>
                    <button type="button" className="sf-key sf-txt" disabled={!m.canLupa()} onClick={onLupa}>
                      <img src="event/seyf/lupa.webp" alt="" />
                      {t('sf.lupa')}
                      <i>{POWER_PRICE}</i>
                    </button>
                    <button type="button" className="sf-key sf-txt" disabled={!m.canX2()} onClick={() => setAsk('x2')} aria-label={t('sf.x2Name')}>
                      <span className="sf-x2">2x</span>
                      {t('sf.x2')}
                      <i>{POWER_PRICE}</i>
                    </button>
                  </>
              )}
              <button type="button" className="sf-key" disabled={!canType || !m.input} onClick={() => m.erase()} aria-label={t('sf.erase')}>
                <LuDelete />
              </button>
              <button type="button" className="sf-key sf-go sf-w2" disabled={!canType || m.input.length < 4} onClick={() => m.ok()}>
                {t(phase === 'play' ? 'sf.check' : 'sf.lock')}
              </button>
            </div>
          </>
        )}
      </div>

      {ask && (
        <div className="sf-ask" onClick={() => setAsk(null)}>
          <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <img src={`event/seyf/${ask === 'lupa' ? 'lupa' : 'qulf'}.webp`} alt="" />
            <h2>{poor ? t('sf.poor') : t(ask === 'x2' ? 'sf.x2Ask' : 'sf.lupaAsk', { n: POWER_PRICE })}</h2>
            {ask === 'x2' && !poor && <p>{t('sf.x2Info')}</p>}
            <p>{t('sf.balance', { n: coins })}</p>
            <div>
              <button type="button" className="sf-key" onClick={() => setAsk(null)}>
                {t('sf.no')}
              </button>
              <button type="button" className="sf-key sf-go" disabled={poor || busy} onClick={yes}>
                {`${POWER_PRICE} Coin`}
              </button>
            </div>
          </div>
        </div>
      )}
      <LeaveGuard active={!over && !m.unpaid} text={t(phase !== 'play' ? 'lv.free' : online ? 'lv.opp' : 'lv.bot', { a: oppName })} />
      <OutOfTickets open={lost && !shop} onClose={() => (m.unpaid ? leave() : setNoTickets(false))} onShop={() => setShop(true)} />
      <TicketShop
        open={shop}
        onClose={() => {
          setShop(false);
          setNoTickets(false);
          if (m.unpaid && canPlay('seyf')) m.retryPay();
        }}
      />
    </div>,
    document.body,
  );
}
