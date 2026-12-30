import { useCallback, useEffect, useRef, useState } from 'react';
import { LuDownload, LuRotateCcw, LuSend, LuX } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useToast } from '../components/Toast.tsx';
import { useI18n, type TKey } from '../i18n/index.tsx';
import { navigate } from '../router.tsx';
import { referralLink, referralOverview } from '../services/referral.ts';
import { canCard, openCard } from '../services/newYearBox.ts';
import { appActive, botUsername, DAMEO_BOT, haptic, tg } from '../services/telegram.ts';
import {
  achievementsOf, canStory, drawStory, emblemOf, iconOf, loadRecap, markRecapSeen, openStory, peakLevel, prepareCard, recapLink, saveToChat, shareRecap, titleOf, uploadStory, winPct, YR_MIN_GAMES,
  type StatKey, type YearRecap as Recap,
} from '../services/yearRecap.ts';

/** demo mode (no server): sample numbers, so the page can be looked at */
const DEMO: Recap = {
  name: 'Siz', rating: 1790, legend: false, games: 147, wins: 89, losses: 51, draws: 7, moves: 3862, minutes: 742, days: 31, opponents: 38, part: 'night', streak: 9, peak: 1840,
  bestDay: 11, beaten: 34, dayFirsts: 0, weekFirsts: 0, rival: { name: 'Sardor_77', games: 12, wins: 7, losses: 5 },
};
const STEP_MS = 6000;
type Step = 'intro' | 'games' | 'wins' | 'rival' | 'title' | 'card';

const Fact = ({ icon, children }: { icon: StatKey; children: any }) => (
  <li>
    <img src={iconOf(icon)} alt="" width={44} height={44} />
    <span>{children}</span>
  </li>
);

/** ✨ "2026-yil yakuni": a few full-screen slides about the player's own year; the last one is the picture for the story. */
export function YearRecap() {
  const { t, num, lang } = useI18n();
  const { mode, me, signedIn } = useAuth();
  const { toast } = useToast();
  const [data, setData] = useState<Recap | null>(null);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const [pic, setPic] = useState<{ blob: Blob; src: string } | null>(null);
  const [picFail, setPicFail] = useState(false);
  const [busy, setBusy] = useState<'story' | 'friend' | 'save' | null>(null);
  const sent = useRef<string | null>(null); // the uploaded picture's address
  const link = useRef(recapLink());
  const known = mode === 'demo' || signedIn;
  const uid = me?.id ?? null;
  const bot = botUsername() || DAMEO_BOT;

  const load = useCallback(() => {
    setFailed(false);
    (mode === 'demo' ? Promise.resolve(DEMO) : loadRecap()).then(
      (r) => {
        markRecapSeen();
        setData(r);
      },
      () => setFailed(true),
    );
  }, [mode]);
  useEffect(() => {
    if (known) load();
  }, [known, load]);
  useEffect(() => {
    // friends who come through the picture's link count as invited by this player
    if (mode === 'live' && signedIn) referralOverview().then((r) => (link.current = referralLink(r.code)), () => undefined);
  }, [mode, signedIn]);

  const close = useCallback(() => navigate('/'), []);
  useEffect(() => {
    const b = tg?.BackButton;
    try {
      b?.onClick(close);
      b?.show();
    } catch {
      /* older clients */
    }
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
      try {
        b?.offClick(close);
        b?.hide();
      } catch {
        /* older clients */
      }
    };
  }, [close]);

  const enough = !!data && data.games >= YR_MIN_GAMES;
  const steps = (['intro', 'games', 'wins', 'rival', 'title', 'card'] as Step[]).filter((s) => (s !== 'wins' || !!data?.wins) && (s !== 'rival' || !!data?.rival));
  const step = steps[Math.min(at, steps.length - 1)];
  const last = step === 'card';
  const go = (d: number) => {
    haptic('move');
    setAt((v) => Math.max(0, Math.min(steps.length - 1, v + d)));
  };

  // the slides turn by themselves; not while Telegram is minimised, and never past the last one
  useEffect(() => {
    if (!enough || last) return;
    let left = STEP_MS;
    const id = window.setInterval(() => {
      if (appActive() && (left -= 200) <= 0) setAt((v) => v + 1);
    }, 200);
    return () => window.clearInterval(id);
  }, [enough, last, at]);

  const title = data ? t(`yr.t.${titleOf(data)}` as TKey) : '';
  const time = data ? (data.minutes < 90 ? t('yr.min', { n: Math.max(1, data.minutes) }) : t('yr.hour', { n: num(Math.round(data.minutes / 60)) })) : '';

  const words = (d: Recap) => ({
    head: t('yr.s.head'), games: t('yr.s.games'), title, ask: t('yr.s.ask', { bot }),
    stats: achievementsOf(d).map((s) => ({ key: s.key, value: t(`yr.v.${s.key}` as TKey, { n: num(s.value) }), label: t(`yr.s.${s.key}` as TKey) })),
  });

  // the picture is drawn while the slides are still playing, so it is ready on the last one
  const draw = useCallback(() => {
    if (!data || data.games < YR_MIN_GAMES) return;
    setPicFail(false);
    sent.current = null;
    drawStory(data, words(data), num(data.games)).then(
      (blob) => setPic({ blob, src: URL.createObjectURL(blob) }),
      () => setPicFail(true),
    );
  }, [data, lang]);
  useEffect(draw, [draw]);
  useEffect(() => () => void (pic && URL.revokeObjectURL(pic.src)), [pic]);

  /** the picture's public address: uploaded once, on the first tap */
  const address = async (): Promise<string> => {
    if (sent.current) return sent.current;
    if (!pic || !uid || mode !== 'live') throw new Error('no-picture');
    return (sent.current = await uploadStory(uid, pic.blob, data!, lang));
  };
  const act = async (fn: () => Promise<void>, what: 'story' | 'friend' | 'save' = 'story') => {
    if (busy) return;
    setBusy(what);
    try {
      await fn();
    } catch (e: any) {
      // the short reason in brackets lets the owner tell what went wrong from a screenshot
      toast('error', `${t('yr.failed')} (${[e?.status, String(e?.message ?? '').slice(0, 60)].filter(Boolean).join(' ')})`);
    } finally {
      setBusy(null);
    }
  };
  const onStory = () => {
    if (!canStory()) return toast('info', t('yr.noStory'));
    haptic('win');
    void act(async () => openStory(await address(), t('yr.cap', { bot })));
  };
  /** a message with the card, the achievements and two buttons; plain text only where Telegram cannot show it */
  const onFriend = () => {
    const plain = () => shareRecap(link.current, t('yr.msg', { n: num(data!.games), title }));
    if (mode !== 'live' || !canCard()) return plain();
    haptic('win');
    void act(async () => {
      const id = await prepareCard(await drawStory(data!, words(data!), num(data!.games), 'chat'), data!, lang).catch(() => null);
      if (id) openCard(id, plain);
      else plain();
    }, 'friend');
  };
  /** the bot puts the picture into the player's chat with it (no "download a file" window) */
  const onSave = () =>
    void act(async () => {
      if (mode === 'live' && tg?.initData) {
        const ok = await saveToChat(pic!.blob, data!, lang);
        if (ok) haptic('win');
        return toast(ok ? 'success' : 'info', t(ok ? 'yr.saved' : 'yr.closed'));
      }
      const a = document.createElement('a');
      a.href = pic!.src;
      a.download = 'dameo-2026.jpg';
      a.click();
    }, 'save');

  const shell = (inner: any, bars = false) => (
    <div className="yr" role="dialog" aria-modal="true" aria-label={t('yr.badge')}>
      <div className="yr-snow" aria-hidden="true">
        {Array.from({ length: 14 }, (_, i) => (
          <i key={i} style={{ left: `${(i * 37 + 5) % 100}%`, ['--s' as string]: `${2 + (i % 3)}px`, animationDuration: `${9 + (i % 5) * 1.6}s`, animationDelay: `${-i * 1.7}s` }} />
        ))}
      </div>
      {bars && (
        <div className="yr-bars" aria-hidden="true">
          {steps.map((s, i) => (
            <span key={s} className={i < at || (i === at && last) ? 'is-full' : i === at ? 'is-on' : ''}>
              <b />
            </span>
          ))}
        </div>
      )}
      <button className="yr-x" onClick={close} aria-label={t('common.close')}>
        <LuX />
      </button>
      {inner}
    </div>
  );

  if (!known)
    return shell(
      <div className="yr-in yr-mid">
        <p className="yr-sub">{t('yr.inTg')}</p>
        <a className="nyc-go" href={`${recapLink()}?startapp=yil`}>
          {t('nyb.inTgB')}
        </a>
      </div>,
    );
  if (failed)
    return shell(
      <div className="yr-in yr-mid">
        <p className="yr-sub">{t('yr.loadFail')}</p>
        <button className="nyc-go" onClick={load}>
          {t('yr.retry')}
        </button>
      </div>,
    );
  if (!data) return shell(<div className="yr-wait" role="status" aria-label={t('yr.busy')} />);
  if (!enough)
    return shell(
      <div className="yr-in yr-mid">
        <h1 className="yr-h">{t('yr.emptyT')}</h1>
        <p className="yr-sub">{t('yr.emptyS', { n: YR_MIN_GAMES })}</p>
        <button className="nyc-go" onClick={() => navigate('/play?mode=quick&go=1')}>
          {t('yr.play')}
        </button>
      </div>,
    );

  const r = data;
  const lead = r.rival ? r.rival.wins - r.rival.losses : 0;
  return shell(
    <>
      {!last && (
        <>
          <button className="yr-tap yr-prev" onClick={() => go(-1)} aria-label={t('yr.prev')} />
          <button className="yr-tap yr-next" onClick={() => go(1)} aria-label={t('yr.tap')} />
        </>
      )}
      <div className={`yr-in yr-${step}`} key={step}>
        {step === 'intro' && (
          <>
            <span className="yr-logo">DAMEO</span>
            <span className="yr-year">2026</span>
            <h1 className="yr-h">{t('yr.introT')}</h1>
            <p className="yr-sub">{t('yr.introS', { name: r.name })}</p>
            <span className="yr-hint">{t('yr.tap')}</span>
          </>
        )}
        {step === 'games' && (
          <>
            <p className="yr-lead">{t('yr.gamesA')}</p>
            <span className="yr-num">{num(r.games)}</span>
            <p className="yr-lead">{t('yr.gamesB')}</p>
            <ul className="yr-facts">
              <Fact icon="moves">{t('yr.movesT', { moves: num(r.moves) })}</Fact>
              <Fact icon="hours">{t('yr.timeT', { time })}</Fact>
              {r.part && <Fact icon="days">{t(`yr.part.${r.part}` as TKey)}</Fact>}
            </ul>
          </>
        )}
        {step === 'wins' && (
          <>
            <p className="yr-lead">{t('yr.winsA')}</p>
            <span className="yr-num">{num(r.wins)}</span>
            <p className="yr-lead">{t('yr.winsB')}</p>
            <ul className="yr-facts">
              {achievementsOf(r, 9)
                .filter((s) => ['week', 'day', 'streak', 'bestDay', 'beaten'].includes(s.key))
                .slice(0, 3)
                .map((s) => (
                  <Fact key={s.key} icon={s.key}>
                    {t(`yr.f.${s.key}` as TKey, { n: num(s.value) })}
                  </Fact>
                ))}
              <Fact icon="level">
                {t('yr.peakA')}: <b>{num(r.peak)}</b> ({t('yr.peakB', { n: peakLevel(r) })})
              </Fact>
            </ul>
          </>
        )}
        {step === 'rival' && r.rival && (
          <>
            <p className="yr-lead">{t('yr.rivalA')}</p>
            <h1 className="yr-h yr-name">{r.rival.name}</h1>
            <p className="yr-sub">{t('yr.rivalB', { n: r.rival.games })}</p>
            <div className="yr-score">
              <span>
                <b>{r.rival.wins}</b>
                {t('yr.rivalMe')}
              </span>
              <i>:</i>
              <span>
                <b>{r.rival.losses}</b>
                <em>{r.rival.name}</em>
              </span>
            </div>
            <p className="yr-sub">{t(lead > 0 ? 'yr.rivalWin' : lead < 0 ? 'yr.rivalLose' : 'yr.rivalEven')}</p>
          </>
        )}
        {step === 'title' && (
          <>
            <p className="yr-lead">{t('yr.titleA')}</p>
            <img className="yr-emblem" src={emblemOf(r)} alt="" width={420} height={420} />
            <h1 className="yr-h yr-big">{title}</h1>
            <p className="yr-sub">
              {t(`yr.w.${titleOf(r)}` as TKey, { streak: r.streak, pct: winPct(r), games: num(r.games), opponents: num(r.opponents) })}
            </p>
          </>
        )}
        {last && (
          <>
            <div className="yr-pic">
              {pic ? <img src={pic.src} alt={t('yr.s.head')} /> : picFail ? <button className="yr-link" onClick={draw}>{t('yr.retry')}</button> : <span className="yr-wait" role="status" aria-label={t('yr.busy')} />}
            </div>
            <button className="nyc-go" onClick={onStory} disabled={!pic || !!busy}>
              {t(busy === 'story' ? 'yr.busy' : 'yr.story')}
            </button>
            <div className="yr-row">
              <button className="yr-friend" onClick={onFriend} disabled={!!busy}>
                <LuSend aria-hidden="true" /> {t(busy === 'friend' ? 'yr.busy' : 'yr.friend')}
              </button>
              <button onClick={onSave} disabled={!pic || !!busy}>
                <LuDownload aria-hidden="true" /> {t(busy === 'save' ? 'yr.busy' : 'yr.save')}
              </button>
              <button className="yr-again" onClick={() => setAt(0)} aria-label={t('yr.again')}>
                <LuRotateCcw aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </div>
    </>,
    true,
  );
}
