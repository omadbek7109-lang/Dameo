import { useState } from 'react';
import { LuCalendarHeart, LuChevronRight, LuGift, LuInfo, LuLock, LuPuzzle, LuTrophy, LuUsers, LuX, LuZap } from 'react-icons/lu';
import type { Difficulty } from '../bot/ai.ts';
import { OutOfTickets, Overlay, TicketIcon, TicketShop } from '../components/EventTickets.tsx';
import { useI18n, type TKey } from '../i18n/index.tsx';
import { navigate, useRoute } from '../router.tsx';
import { TICKET_COST, canPlay, newPass, useTickets, type TicketMode } from '../services/eventTickets.ts';
import { PrizeTab, RulesTab, WeekTab } from '../components/EventWeek.tsx';
import { EvIcon } from '../components/EvIcon.tsx';
import { FATES, SPIN_CHOICES } from '../services/fateWheel.ts';
import { EventGame } from './EventGame.tsx';
import { EventRoom } from './EventRoom.tsx';
import { SeyfGame } from './SeyfGame.tsx';
import { cleanCode, isRoomCode } from '../services/eventRoom.ts';

const LEVELS: Array<{ id: Difficulty; key: TKey }> = [
  { id: 'easy', key: 'ev.lvlEasy' },
  { id: 'medium', key: 'ev.lvlMed' },
  { id: 'hard', key: 'ev.lvlHard' },
];

type ModeId = TicketMode;
const MODES: Array<{ id: ModeId; title: TKey; desc: TKey; isNew?: boolean }> = [
  { id: 'seyf', title: 'sf.title', desc: 'sf.desc', isNew: true },
  { id: 'quiz', title: 'ev.quizTitle', desc: 'ev.quizDesc', isNew: true },
  { id: 'kings', title: 'ev.kingsTitle', desc: 'ev.kingsDesc' },
  { id: 'reverse', title: 'ev.reverseTitle', desc: 'ev.reverseDesc' },
  { id: 'bomb', title: 'ev.bombTitle', desc: 'ev.bombDesc', isNew: true },
  { id: 'fog', title: 'ev.fogTitle', desc: 'ev.fogDesc', isNew: true },
  { id: 'mine', title: 'mn.title', desc: 'mn.desc', isNew: true },
  { id: 'wheel', title: 'wh.title', desc: 'wh.desc', isNew: true },
  { id: 'choice', title: 'ch.title', desc: 'ch.desc', isNew: true },
  { id: 'trivia', title: 'tv.title', desc: 'tv.desc', isNew: true },
];

type Tab = 'main' | 'week' | 'prizes' | 'rules';
const TABS: Array<{ id: Tab; key: TKey; ico: JSX.Element }> = [
  { id: 'main', key: 'eh.main', ico: <LuCalendarHeart /> },
  { id: 'week', key: 'ew.title', ico: <LuTrophy /> },
  { id: 'prizes', key: 'eh.prizes', ico: <LuGift /> },
  { id: 'rules', key: 'eh.rules', ico: <LuInfo /> },
];

/** /event — the Event hub; /event/<mode> — the games */
export function Events() {
  const route = useRoute();
  const sub = route.segments[1];
  if (sub === 'room') return <EventRoom key={route.query.toString()} />; // "Yangi xona" (another r=) must open a new room
  if (sub === 'seyf') return <SeyfGame key={route.query.get('t')} />;
  if (sub === 'quiz' || sub === 'kings' || sub === 'bomb' || sub === 'fog' || sub === 'reverse' || sub === 'choice' || sub === 'wheel' || sub === 'mine') return <EventGame key={route.query.get('t')} mode={sub} />;
  // 'trivia' is online only (two phones) — it starts from a room
  return <EventHub />;
}

function EventHub() {
  const { t } = useI18n();
  const tickets = useTickets();
  const route = useRoute();
  const tabQ = route.query.get('tab') ?? '';
  const tab: Tab = TABS.some((x) => x.id === tabQ) ? (tabQ as Tab) : 'main';
  const setTab = (id: Tab) => navigate(id === 'main' ? '/event' : `/event?tab=${id}`);
  const [lvl, setLvl] = useState<Difficulty>('medium');
  const [every, setEvery] = useState<number>(3);
  const [open, setOpen] = useState<ModeId | null>(null);
  const [shop, setShop] = useState(false);
  const [out, setOut] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const soon: Array<{ ico: JSX.Element; title: TKey; desc: TKey }> = [
    { ico: <LuZap />, title: 'ev.blitzTitle', desc: 'ev.blitzDesc' },
    { ico: <LuPuzzle />, title: 'ev.puzzleTitle', desc: 'ev.puzzleDesc' },
  ];
  const mode = MODES.find((m) => m.id === open) ?? null;

  const play = (id: ModeId) => {
    if (!canPlay(id)) {
      setOpen(null);
      setOut(true);
      return;
    }
    navigate(`/event/${id}?lvl=${lvl}&t=${newPass()}${id === 'wheel' ? `&every=${every}` : ''}`); // the ticket is taken when the game starts (once per pass)
  };

  return (
    <div className="page ev-hub ev-hub2">
      <section className="eh-hero">
        <img src="event/h/hero-trophy.webp" alt={t('ev.title')} />
        <p>{t('ev.heroSub2')}</p>
      </section>

      <div className="eh-box eh-tabs" role="tablist" aria-label={t('ev.title')}>
        {TABS.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} className={tab === x.id ? 'is-on' : ''} onClick={() => setTab(x.id)}>
            {x.ico}
            <span>{t(x.key)}</span>
          </button>
        ))}
      </div>

      {tab === 'week' && <WeekTab onPlay={() => setTab('main')} />}
      {tab === 'prizes' && <PrizeTab />}
      {tab === 'rules' && <RulesTab tickets={tickets} />}
      {tab === 'main' && (
        <>
      <h3 className="eh-h"><span className="eh-gold">{t('eh.modes')}</span></h3>
      <div className="eh-grid">
        {MODES.map((m) => (
          <button key={m.id} type="button" className="eh-box eh-tile" onClick={() => setOpen(m.id)} aria-label={t(m.title)}>
            {m.isNew && <span className="eh-new">{t('ev.new')}</span>}
            <img src={`event/h/a-${m.id}.webp`} alt="" />
            <b className="eh-gold">{t(m.title)}</b>
            <small>{t(`eh.${m.id}` as TKey)}</small>
            <span className="eh-price">
              <TicketIcon size={26} /> {TICKET_COST[m.id]}
              <i><LuChevronRight /></i>
            </span>
          </button>
        ))}
      </div>

      <button type="button" className="ev2-buy" onClick={() => setShop(true)}>
        <TicketIcon size={34} />
        <span>{t('tk.buy')}</span>
        <LuChevronRight />
      </button>
      <p className="ev2-rule">{t('tk.have', { n: tickets })}</p>

      <form
        className="rm-join"
        onSubmit={(e) => {
          e.preventDefault();
          if (isRoomCode(joinCode)) navigate(`/event/room?code=${joinCode}`);
        }}
      >
        <span className="rm-join-h">
          <LuUsers /> {t('rm.enterCode')}
        </span>
        <span className="rm-join-row">
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(cleanCode(e.target.value))}
            placeholder={t('rm.codePh')}
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={5}
            aria-label={t('rm.enterCode')}
          />
          <button type="submit" disabled={!isRoomCode(joinCode)}>
            {t('rm.join')}
          </button>
        </span>
        <small>{t('rm.joinHint')}</small>
      </form>

      <h3 className="ev-soon-h">{t('ev.soon')}</h3>
      <div className="ev-soon">
        {soon.map((s) => (
          <article key={s.title} className="ev-soon-card">
            <span className="ev-soon-ico" aria-hidden="true">
              {s.ico}
            </span>
            <span className="ev-soon-text">
              <b>{t(s.title)}</b>
              <small>{t(s.desc)}</small>
            </span>
            <LuLock className="ev-soon-lock" aria-hidden="true" />
          </article>
        ))}
      </div>

      <p className="ev-note">{t('ev.betaNote')}</p>
        </>
      )}

      {mode && (
        <Overlay onClose={() => setOpen(null)}>
          <div className="ev2-detail" role="dialog" aria-modal="true" aria-label={t(mode.title)} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="tk-x" onClick={() => setOpen(null)} aria-label={t('common.close')}>
              <LuX />
            </button>
            <img className="ev2-detail-ico" src={`event/m-${mode.id}.webp`} alt="" aria-hidden="true" />
            <h2>{t(mode.title)}</h2>
            <p>{t(mode.desc)}</p>
            {mode.id === 'quiz' && (
              <ul className="ev-rules">
                <li>⏱ {t('ev.quizR1')}</li>
                <li>❌ {t('ev.quizR2')}</li>
                <li>🤝 {t('ev.quizR3')}</li>
              </ul>
            )}
            {mode.id === 'seyf' && (
              <div className="sf-ex">
                <div>
                  <span>{t('sf.exCode')}</span><b>4</b><b>7</b><b>2</b><b>5</b>
                  <span>{t('sf.exYou')}</span><b className="is-a">4</b><b>1</b><b className="is-b">7</b><b>3</b>
                </div>
                <p><i className="sf-a">1</i> {t('sf.exA')}</p>
                <p><i className="sf-b">1</i> {t('sf.exB')}</p>
                <small>{t('sf.exNote')}</small>
              </div>
            )}
            {mode.id === 'mine' && (
              <ul className="ev-rules">
                <li>🤫 {t('mn.r1')}</li>
                <li><EvIcon n="mine" /> {t('mn.r2')}</li>
                <li><EvIcon n="warn" /> {t('mn.r3')}</li>
              </ul>
            )}
            {mode.id === 'wheel' && (
              <ul className="ev-rules wh-rules">
                {FATES.map((x) => (
                  <li key={x.id}>
                    <EvIcon n={x.id} /> {t(`wh.${x.id}` as TKey)}
                  </li>
                ))}
              </ul>
            )}
            {mode.id === 'choice' && (
              <ul className="ev-rules">
                <li>👆 {t('ch.r1')}</li>
                <li>🤝 {t('ch.r2')}</li>
                <li>✖️ {t('ch.r3')}</li>
              </ul>
            )}
            {mode.id === 'trivia' && (
              <ul className="ev-rules">
                <li>🎯 {t('tv.r1')}</li>
                <li>⚖️ {t('tv.r2')}</li>
                <li>🎟 {t('tv.r3')}</li>
              </ul>
            )}
            {mode.id === 'wheel' && (
              <div className="wh-every" role="radiogroup" aria-label={t('wh.every')}>
                <span>🎡 {t('wh.every')}</span>
                <div>
                  {SPIN_CHOICES.map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={every === n} className={every === n ? 'is-on' : ''} onClick={() => setEvery(n)}>
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {mode.id !== 'trivia' && (
              <div className="ev-lvl" role="radiogroup" aria-label={t('ev.lvl')}>
                <span>{t('ev.lvl')}:</span>
                {LEVELS.map((l) => (
                  <button key={l.id} type="button" role="radio" aria-checked={lvl === l.id} className={lvl === l.id ? 'is-on' : ''} onClick={() => setLvl(l.id)}>
                    {t(l.key)}
                  </button>
                ))}
              </div>
            )}
            {mode.id !== 'trivia' && (
              <button type="button" className="ev-play ev2-play" onClick={() => play(mode.id)}>
                {t('rm.withBot')} · <TicketIcon size={24} /> {TICKET_COST[mode.id]}
              </button>
            )}
            <button
                type="button"
                className={mode.id === 'trivia' ? 'ev-play ev2-play' : 'ev2-friend'}
                onClick={() => {
                  const id = mode.id as TicketMode;
                  if (!canPlay(id)) {
                    setOpen(null);
                    setOut(true);
                    return;
                  }
                  navigate(`/event/room?mode=${id}${id === 'wheel' ? `&every=${every}` : ''}`);
                }}
              >
                <LuUsers /> {t('rm.withFriend')} · <TicketIcon size={22} /> {TICKET_COST[mode.id as TicketMode]}
              </button>
            <small className="ev2-have">{t('tk.have', { n: tickets })}</small>
          </div>
        </Overlay>
      )}

      <TicketShop open={shop} onClose={() => setShop(false)} />
      <OutOfTickets
        open={out}
        onClose={() => setOut(false)}
        onShop={() => {
          setOut(false);
          setShop(true);
        }}
      />
    </div>
  );
}
