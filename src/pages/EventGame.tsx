import { KingMark, useKing } from '../components/WeekKing.tsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LuArrowLeft, LuCheck, LuMusic, LuMusic2, LuRotateCcw, LuX } from 'react-icons/lu';
import { useAuth } from '../auth/AuthProvider.tsx';
import type { Difficulty } from '../bot/ai.ts';
import { requestBotMove, requestGiveawayMove } from '../bot/botClient.ts';
import { GIVEAWAY_PLIES } from '../bot/giveaway.ts';
import { Avatar } from '../components/Avatar.tsx';
import { Board } from '../components/Board.tsx';
import { colorOf, commit, countPieces, initialBoard, initialState, legalMoves, positionKey, type Cell, type Color, type GameState, type Move } from '../engine/index.ts';
import { useI18n, type TKey } from '../i18n/index.tsx';
import { navigate, useRoute } from '../router.tsx';
import { botAnswer, questionDeck, type QuizQuestion } from '../services/quiz.ts';
import { playSound, quizSound, startEventMusic, stopEventMusic } from '../services/sound.ts';
import { haptic } from '../services/telegram.ts';
import { LeaveGuard } from '../components/LeaveGuard.tsx';
import { OutOfTickets, TicketIcon, TicketShop } from '../components/EventTickets.tsx';
import { TICKET_COST, enterWithPass, newPass, serverPass, useTickets } from '../services/eventTickets.ts';
import { reportResult, type Gain } from '../services/eventWeek.ts';
import { WeekGain } from '../components/EventWeek.tsx';
import type { OnlineCtx } from '../services/eventRoom.ts';
import { CHOICE_AFTER_MOVE_MS, CHOICE_MS, CHOICE_RESULT_MS, CHOICE_TURN_MS, NO_PICK, choiceAt, choiceMoves, choiceOrder, choiceResult, cleanPick, type ChoicePair, type ChoiceResult } from '../services/choicePairs.ts';
import { EvIcon } from '../components/EvIcon.tsx';
import { FateWheel } from '../components/FateWheel.tsx';
import { KING_PICK_MS, SPIN_MS, SPIN_RESULT_MS, SPIN_WAIT_MS, applyGift, applyKing, bestMan, checkRoll, cleanEvery, menOf, rollFate, withTurn, type FateRoll } from '../services/fateWheel.ts';
import { MINES, MINE_SETUP_MS, cleanMines, baseOf, explode, fillMines, mineOnPath, nearMines } from '../services/mines.ts';
import { SWAPS_PER_TURN, triviaAt, triviaOrder, type TriviaQ } from '../services/triviaQuestions.ts';
import { EventChat } from '../components/EventChat.tsx';

/**
 * DAMEO Event games, vs the bot or online by room code (tickets are charged by the server, event_enter):
 *  - quiz:  "Savolli shashka" — not a speed race: the player whose turn it is gets ONE easy question
 *           (3 options, 10 s). Right → he moves. Wrong or no answer → the opponent gets a new question;
 *           right → the opponent moves, wrong → the question goes back, and so on.
 *  - kings: "Damka jangi" — every piece starts as a king; 60 plies max, then the side with more pieces wins.
 *  - choice: "Ikki Tanlov" — two things appear, both players pick one at the same time (hidden until both have picked).
 *           The same pick → the player whose turn it is moves; different → the turn passes. Bot or online.
 */
export type EventMode = 'quiz' | 'kings' | 'bomb' | 'fog' | 'reverse' | 'trivia' | 'choice' | 'wheel' | 'mine';
const LIMITS: Partial<Record<EventMode, number>> = { kings: 60, reverse: GIVEAWAY_PLIES };
const opp = (c: Color): Color => (c === 'w' ? 'b' : 'w');

/** Tumanli o'yin: a square is clear only within 2 steps (any direction) of one of your pieces */
export function fogMask(board: Cell[], me: Color): boolean[] {
  const mine: Array<[number, number]> = [];
  board.forEach((c, i) => colorOf(c) === me && mine.push([Math.floor(i / 8), i % 8]));
  return board.map((_, i) => {
    const r = Math.floor(i / 8);
    const c = i % 8;
    return !mine.some(([mr, mc]) => Math.max(Math.abs(mr - r), Math.abs(mc - c)) <= 2);
  });
}

const ASK_MS = 10_000;
/** no signal from the opponent for this long → he left */
const AWAY_MS = 25_000;
const MUSIC_KEY = 'dameo.event.music';

const prefixMatches = (path: number[], prefix: number[]) => prefix.every((p, i) => path[i] === p);

function startState(mode: EventMode): GameState {
  if (mode !== 'kings') return initialState();
  const board = initialBoard().map((c) => (c * 2) as Cell);
  return { ...initialState(), board, seen: { [positionKey(board, 'w')]: 1 } };
}
const startIds = () => {
  let n = 0;
  return initialBoard().map((c) => (c === 0 ? -1 : n++));
};

/** a draw (repetition / kings-only) or the ply limit is decided by the piece count */
function finalResult(s: GameState, mode: EventMode): GameState {
  const lim = LIMITS[mode];
  const reverse = mode === 'reverse';
  // Teskari shashka: the side left without a move (no pieces / blocked) WINS
  if (reverse && s.result.status === 'won') return { ...s, result: { ...s.result, winner: opp(s.result.winner) } };
  if (!lim) return s;
  const limit = s.history.length >= lim && s.result.status === 'playing';
  if (!limit && s.result.status !== 'draw') return s;
  const n = countPieces(s.board);
  if (n.w === n.b) return { ...s, result: { status: 'draw', reason: 'agreement' } };
  const moreWins = n.w > n.b ? 'w' : 'b';
  return { ...s, result: { status: 'won', winner: reverse ? opp(moreWins) : moreWins, reason: 'no-moves' } };
}

type Phase = 'setup' | 'spin' | 'king' | 'turn' | 'ask' | 'secret' | 'guess' | 'reveal' | 'move' | 'next' | 'over';
/** trivia: the guesser picks an answer (phase 'secret'), then the holder judges it (phase 'guess') */
const GUESS_MS = 20_000;
const JUDGE_MS = 15_000;

export function EventGame({ mode, online }: { mode: EventMode; online?: OnlineCtx }) {
  // vs the bot I am always white; online the host is white and the guest black
  const HUMAN: Color = online?.me ?? 'w';
  const BOT: Color = HUMAN === 'w' ? 'b' : 'w';
  const { t, num } = useI18n();
  const { me } = useAuth();
  const meKing = useKing(me?.id);
  const oppKing = useKing(online?.oppId);
  const route = useRoute();
  const lvlQ = route.query.get('lvl') ?? '';
  const level = (['easy', 'medium', 'hard'].includes(lvlQ) ? lvlQ : 'medium') as Difficulty;
  const quiz = mode === 'quiz';
  /** "Meni qanchalar bilasan?" — online only */
  const trivia = mode === 'trivia';
  /** "Ikki Tanlov" */
  const choice = mode === 'choice';
  /** "Taqdir G'ildiragi": the wheel before every 3rd turn of each player */
  const wheel = mode === 'wheel';
  /** own moves between two spins: the host's choice online, mine against the bot */
  const every = online ? cleanEvery(online.every) : cleanEvery(route.query.get('every'));
  /** "Sirli mina": 3 secret mines on each side */
  const mine = mode === 'mine';

  const [game, setGame] = useState<GameState>(() => startState(mode));
  const [ids, setIds] = useState<number[]>(startIds);
  const [selected, setSelected] = useState<number | null>(null);
  const [prefix, setPrefix] = useState<number[]>([]);
  const [lastMove, setLastMove] = useState<{ from: number; to: number; path: number[] } | null>(null);
  const [phaseNow, setPhase] = useState<Phase>(mine ? 'setup' : choice ? 'turn' : quiz ? 'ask' : trivia ? 'secret' : 'move');
  const [mover, setMover] = useState<Color>('w');
  const [q, setQ] = useState<QuizQuestion | null>(null);
  /** whose question it is now */
  const [asker, setAsker] = useState<Color>('w');
  const [round, setRound] = useState(0);
  /** the asker's pick (null = no answer yet / time ran out) */
  const [pick, setPick] = useState<number | null>(null);
  const [qOk, setQOk] = useState<boolean | null>(null);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [score, setScore] = useState({ me: 0, bot: 0 });
  const [thinking, setThinking] = useState(false);
  const [shake, setShake] = useState(0);
  const [music, setMusic] = useState(() => {
    try {
      return localStorage.getItem(MUSIC_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const [seed, setSeed] = useState(() => online?.seed ?? Math.floor(Math.random() * 1e9));
  // Bomba: no bomb at the start; every 2 enemy pieces you capture give 1 bomb; you can hold only 1 (no saving up)
  const [bombs, setBombs] = useState({ w: 0, b: 0 });
  const [kills, setKills] = useState({ w: 0, b: 0 });
  const [bombNews, setBombNews] = useState<Color | null>(null);
  const [armed, setArmed] = useState(false);
  const [boom, setBoom] = useState<{ sq: number; also?: number; key: number } | null>(null);
  const deck = useMemo(() => questionDeck(seed), [seed]);
  /* trivia: the question about the holder (the player who is NOT about to move), his hidden answer, the guess */
  const order = useMemo(() => triviaOrder(seed, online?.qset), [seed, online?.qset]);
  const [tq, setTq] = useState<TriviaQ | null>(null);
  const [tk, setTk] = useState(0);
  const [tGuess, setTGuess] = useState<number | null>(null);
  const [tRes, setTRes] = useState<{ ok: boolean; sec: number; g: number } | null>(null);
  const [tHist, setTHist] = useState<Array<{ ok: boolean; mine: boolean }>>([]);
  const tMsgs = useRef({ ready: new Set<number>(), swap: new Map<number, number>(), guess: new Map<number, { i: number; k: number }>(), res: new Map<number, { ok: boolean; sec: number; g: number }>() });
  /* choice: the pair on screen and the two picks (null = not yet, -1 = time ran out) */
  const cOrder = useMemo(() => choiceOrder(seed), [seed]);
  const [cPair, setCPair] = useState<ChoicePair | null>(null);
  const [cMine, setCMine] = useState<number | null>(null);
  const [cOpp, setCOpp] = useState<number | null>(null);
  const [cRes, setCRes] = useState<ChoiceResult | null>(null);
  const [cStat, setCStat] = useState({ same: 0, both: 0 });
  const cDeadline = useRef(0);
  const cMsgs = useRef({ mine: new Map<number, number>(), opp: new Map<number, number>() });
  /* mine: my choice while setting up, then both sides' mines (squares; the opponent's are never shown before they go off) */
  const [minePick, setMinePick] = useState<number[]>([]);
  const [mineSets, setMineSets] = useState<{ w: number[] | null; b: number[] | null }>({ w: null, b: null });
  const mineRef = useRef(mineSets);
  mineRef.current = mineSets;
  const mineEnd = useRef(0);
  const mineIn = useRef<unknown>(null);
  const [mineNews, setMineNews] = useState<Color | null>(null);
  /* wheel: moves each side has made since its last spin, the result on screen, who still has a second move */
  const wT = useRef({ w: 0, b: 0 });
  const [wTurns, setWTurns] = useState({ w: 0, b: 0 });
  const [wStep, setWStep] = useState<'wait' | 'spinning' | 'result'>('wait');
  const [wRoll, setWRoll] = useState<FateRoll | null>(null);
  const [wMore, setWMore] = useState<{ c: Color; left: 1 | 2 } | null>(null);
  const wMoreRef = useRef(wMore);
  wMoreRef.current = wMore;
  const sn = useRef(0);
  const wDeadline = useRef(0);
  const wMsgs = useRef({ mine: new Map<string, Record<string, unknown>>(), opp: new Map<string, any>() });
  const token = useRef(0);
  /* online: question counter (both phones count the same), the opponent's answers by question, his moves */
  const qn = useRef(0);
  const remotePicks = useRef(new Map<number, number>());
  const inbox = useRef<Array<{ t: 'mv'; from: number; path: number[] } | { t: 'bomb'; target: number; hit: number }>>([]);
  const [rtick, setRtick] = useState(0);
  /** who left an unfinished game: the opponent (I win) or me — away for 25 s, the opponent took the win */
  const [gone, setGone] = useState<null | 'opp' | 'me'>(null);
  // somebody left → over, whatever step a message that came together with it would start
  const phase: Phase = gone ? 'over' : phaseNow;
  const goneRef = useRef(gone);
  goneRef.current = gone;
  const lastSeen = useRef(Date.now());
  /** seconds until a silent opponent loses (null = he is here); 'offline' = my own connection is down */
  const [silent, setSilent] = useState<number | 'offline' | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const gameRef = useRef(game);
  gameRef.current = game;
  const idsRef = useRef(ids);
  idsRef.current = ids;

  /* ---------------- music ---------------- */
  useEffect(() => {
    if (music) startEventMusic();
    else stopEventMusic();
    try {
      localStorage.setItem(MUSIC_KEY, music ? 'on' : 'off');
    } catch {
      /* ignore */
    }
  }, [music]);
  useEffect(() => () => stopEventMusic(), []);

  /* ---------------- wheel: the turn goes to `c` ---------------- */
  /** each side counts only its own moves (a bomb is a move too; a lost turn is not) */
  const countMove = useCallback((c: Color) => {
    wT.current = { ...wT.current, [c]: wT.current[c] + 1 };
    setWTurns(wT.current);
  }, []);
  const beginTurn = useCallback((c: Color) => {
    setWMore(null);
    if (wT.current[c] < every) return; // an ordinary turn: phase stays 'move'
    wT.current = { ...wT.current, [c]: 0 };
    setWTurns(wT.current);
    setAsker(c);
    setPhase('next');
    window.setTimeout(() => setPhase((p) => (p === 'next' ? 'spin' : p)), 1100);
  }, [every]);
  /** first of two moves done: the same side goes on (null = it cannot) */
  const secondMove = (next: GameState, by: Color): GameState | null => {
    const more = wMoreRef.current;
    if (!more || more.c !== by || more.left !== 2 || next.result.status !== 'playing') return null;
    const again = withTurn(next, by);
    return legalMoves(again).length ? again : null;
  };

  /* ---------------- applying a move ---------------- */
  const apply = useCallback(
    (m: Move) => {
      const cur = gameRef.current;
      let next = commit(cur, m);
      next = finalResult(next, mode);
      // the move stopped on an enemy mine or passed over it: the piece explodes and the mine is used up
      const mover = colorOf(cur.board[m.from]) as Color;
      const foes = mineRef.current[opp(mover)] ?? [];
      const mineAt = mine ? mineOnPath(m.from, m.path, foes) : -1;
      const hit = mineAt >= 0;
      const before = next;
      if (hit) next = explode(next, m.to, mover);
      if (wheel) countMove(colorOf(cur.board[m.from]) as Color);
      const again = wheel ? secondMove(next, colorOf(cur.board[m.from]) as Color) : null;
      if (again) next = again;
      const nid = idsRef.current.slice();
      nid[m.to] = nid[m.from];
      if (m.to !== m.from) nid[m.from] = -1;
      for (const c of m.captures) nid[c] = -1;
      if (hit) {
        const after = next;
        const gid = nid.slice();
        if (after.board[m.to] === 0) gid[m.to] = -1;
        // first the capture is seen, then the explosion; nobody can move in between
        next = { ...before, result: { status: 'playing' } };
        setPhase('next');
        window.setTimeout(
          () => {
            if (phaseRef.current !== 'next') return; // the opponent left meanwhile
            setBoom({ sq: m.to, also: mineAt, key: Date.now() });
            window.setTimeout(() => setBoom(null), 900);
            quizSound('boom');
            haptic('error');
            setMineNews(opp(mover));
            setMineSets((s) => ({ ...s, [opp(mover)]: (s[opp(mover)] ?? []).filter((x) => x !== mineAt) }));
            window.setTimeout(() => setMineNews(null), 2600);
            gameRef.current = after;
            setIds(gid);
            setGame(after);
            setLastMove(null);
            if (after.result.status === 'playing') {
              setPhase('move');
              return;
            }
            setPhase('over');
            const w = after.result.status === 'won' && after.result.winner === HUMAN;
            window.setTimeout(() => playSound(w ? 'win' : 'loss'), 700);
          },
          500 + m.path.length * 360,
        );
      }
      if (mode === 'bomb' && m.captures.length) {
        const by = colorOf(cur.board[m.from]) as Color;
        setKills((k) => {
          const was = k[by];
          const now = was + m.captures.length;
          if (Math.floor(now / 2) > Math.floor(was / 2)) {
            setBombs((b) => ({ ...b, [by]: 1 })); // max 1 — an earned bomb while holding one is not added
            setBombNews(by);
            window.setTimeout(() => setBombNews(null), 1800);
          }
          return { ...k, [by]: now };
        });
      }
      setIds(nid);
      setGame(next);
      setSelected(null);
      setPrefix([]);
      setLastMove({ from: m.from, to: m.to, path: m.path });
      haptic(m.captures.length ? 'capture' : 'move');
      playSound(m.captures.length ? 'capture' : colorOf(cur.board[m.from]) === HUMAN ? 'move' : 'opponent');
      if (next.result.status !== 'playing') {
        setPhase('over');
        const won = next.result.status === 'won' && next.result.winner === HUMAN;
        playSound(next.result.status === 'draw' ? 'draw' : won ? 'win' : 'loss');
        return;
      }
      if (quiz || trivia || choice) {
        // after a move the question goes to the other side (normal turn order)
        setAsker(next.turn);
        setPhase('next');
        window.setTimeout(() => setPhase((p) => (p === 'next' ? (trivia ? 'secret' : choice ? 'turn' : 'ask') : p)), choice ? CHOICE_AFTER_MOVE_MS : 500);
      }
      else if (again) setWMore({ c: next.turn, left: 1 });
      else if (wheel) beginTurn(next.turn);
      else setMover(next.turn);
    },
    [mode, quiz, trivia, choice, wheel, mine, beginTurn, countMove, HUMAN],
  );

  /* ---------------- bomb ---------------- */
  const throwBomb = useCallback(
    // a bomb always hits exactly the chosen piece (owner), for the player, the opponent and the bot
    (hit: number, by: Color) => {
      const cur = gameRef.current;
      const nb = cur.board.slice() as Cell[];
      const victim = nb[hit];
      nb[hit] = 0;
      const nid = idsRef.current.slice();
      nid[hit] = -1;
      let next: GameState = { ...cur, board: nb, turn: opp(by), quietPlies: 0, seen: {} };
      const n = countPieces(nb);
      if (n.w === 0 || n.b === 0) next = { ...next, result: { status: 'won', winner: n.w === 0 ? 'b' : 'w', reason: 'no-moves' } };
      else if (legalMoves(next).length === 0) next = { ...next, result: { status: 'won', winner: by, reason: 'no-moves' } };
      if (wheel) countMove(by);
      const again = wheel ? secondMove(next, by) : null;
      if (again) next = again;
      setBombs((b) => ({ ...b, [by]: 0 }));
      setArmed(false);
      setBoom({ sq: hit, key: Date.now() });
      window.setTimeout(() => setBoom(null), 900);
      quizSound('boom');
      haptic('capture');
      setIds(nid);
      setGame(next);
      setSelected(null);
      setPrefix([]);
      setLastMove(null);
      void victim;
      if (next.result.status !== 'playing') {
        setPhase('over');
        const won = next.result.status === 'won' && next.result.winner === HUMAN;
        window.setTimeout(() => playSound(won ? 'win' : 'loss'), 700);
      } else if (again) setWMore({ c: by, left: 1 });
      else if (wheel) beginTurn(next.turn);
    },
    [wheel, beginTurn, countMove],
  );

  /* ---------------- quiz: one question for the player whose turn it is ---------------- */
  useEffect(() => {
    if (!quiz || phase !== 'ask') return;
    const my = ++token.current;
    const question = deck();
    qn.current++;
    setQ(question);
    setPick(null);
    setQOk(null);
    setDeadline(Date.now() + ASK_MS);
    quizSound('question');
    if (online) {
      // the opponent's answer may already be here
      const early = asker === BOT ? remotePicks.current.get(qn.current) : undefined;
      if (early !== undefined) setPick(early);
      return;
    }
    if (asker !== BOT) return;
    const b = botAnswer(question, level);
    const bt = window.setTimeout(() => {
      if (token.current !== my) return;
      setPick(b.pick);
    }, b.ms);
    return () => window.clearTimeout(bt);
  }, [quiz, phase, asker, round, deck, level]);

  // timer + ticks in the last 3 s (only for my own question)
  useEffect(() => {
    if (phase !== 'ask' && phase !== 'secret' && phase !== 'guess' && phase !== 'setup') return;
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [phase]);
  const left = Math.max(0, deadline - now);
  const lastSec = useRef(99);
  useEffect(() => {
    if (phase !== 'ask') return;
    const s = Math.ceil(left / 1000);
    if (s !== lastSec.current && s <= 3 && s > 0 && (choice ? cMine === null : asker === HUMAN)) quizSound('tick');
    lastSec.current = s;
  }, [left, phase, asker, choice, cMine]);

  // the asker answered (or time ran out): right → he moves; wrong → the opponent gets a new question
  const settle = useCallback((who: Color, ok: boolean) => {
    token.current++;
    setQOk(ok);
    setPhase('reveal');
    if (ok) setScore((sc) => (who === HUMAN ? { ...sc, me: sc.me + 1 } : { ...sc, bot: sc.bot + 1 }));
    window.setTimeout(() => {
      if (goneRef.current) return; // he left meanwhile: the result stays on screen
      const g = gameRef.current;
      // clear the old question first, so the next 'ask' never sees a stale answer or deadline
      setQ(null);
      setPick(null);
      setDeadline(Date.now() + ASK_MS);
      if (!ok) {
        setAsker(opp(who));
        setRound((r) => r + 1);
        setPhase('ask');
        return;
      }
      // he must have a legal move, otherwise the other side moves
      const m: Color = legalMoves({ ...g, turn: who }).length ? who : opp(who);
      setMover(m);
      setGame((st) => (st.turn === m ? st : { ...st, turn: m }));
      setPhase('move');
      if (m === HUMAN) quizSound('go');
    }, 1200);
  }, []);

  useEffect(() => {
    if (phase !== 'ask' || !q) return;
    if (pick !== null) return settle(asker, pick === q.answer);
    if (left <= 0 && (!online || asker === HUMAN)) {
      // online: only the asker's phone decides a timeout, and tells the other one
      if (online) online.room.send('pick', { qn: qn.current, i: -1 });
      settle(asker, false);
    }
  }, [phase, q, pick, left, asker, settle, online]);

  const answer = (i: number) => {
    if (phase !== 'ask' || !q || pick !== null || asker !== HUMAN) return;
    setPick(i);
    if (online) online.room.send('pick', { qn: qn.current, i });
    const ok = i === q.answer;
    quizSound(ok ? 'right' : 'wrong');
    haptic(ok ? 'win' : 'error');
  };

  /* ---------------- online: messages from the opponent ---------------- */
  useEffect(() => {
    if (!online) return;
    lastSeen.current = Date.now();
    const off = online.room.on((ev, p) => {
      if (ev === 'chat') return; // EventChat's (my own messages come back here too)
      lastSeen.current = Date.now();
      if (ev === 'mv' && Array.isArray(p.path)) inbox.current.push({ t: 'mv', from: Number(p.from), path: p.path.map(Number) });
      else if (ev === 'bomb') inbox.current.push({ t: 'bomb', target: Number(p.target), hit: Number(p.hit) });
      else if (ev === 'pick') remotePicks.current.set(Number(p.qn), Number(p.i));
      else if (ev === 'mset') mineIn.current = p.ids;
      else if (ev === 'mask') {
        if (mineRef.current[HUMAN]) online.room.send('mset', { ids: mineRef.current[HUMAN] });
        return;
      } else if (ev === 'wspin' || ev === 'wking') wMsgs.current.opp.set(`${ev}:${Number(p.n)}`, p);
      else if (ev === 'wask') {
        const k = String(p.k);
        const m = wMsgs.current.mine.get(k);
        if (m) online.room.send(k.split(':')[0], m); // his phone missed it: once more
        return;
      } else if (ev === 'cpick') cMsgs.current.opp.set(Number(p.qn), cleanPick(p.i));
      else if (ev === 'cask') {
        // his phone missed my pick (connection dropped): send it again
        const mine = cMsgs.current.mine.get(Number(p.qn));
        if (mine !== undefined) online.room.send('cpick', { qn: Number(p.qn), i: mine });
        return;
      } else if (ev === 'bye') setGone((g) => g ?? 'opp');
      else if (ev === 'claim') setGone((g) => g ?? 'me');
      else if (ev === 'tready') tMsgs.current.ready.add(Number(p.qn));
      else if (ev === 'tswap') tMsgs.current.swap.set(Number(p.qn), Number(p.k));
      else if (ev === 'tguess') tMsgs.current.guess.set(Number(p.qn), { i: Number(p.i), k: Number(p.k ?? 0) });
      else if (ev === 'tres') tMsgs.current.res.set(Number(p.qn), { ok: !!p.ok, sec: Number(p.sec), g: Number(p.g) });
      else return;
      setRtick((x) => x + 1);
    });
    const ping = window.setInterval(() => online.room.send('ping'), 4000);
    const watch = window.setInterval(() => {
      if (overRef.current) return setSilent(null);
      const t0 = Date.now();
      if (t0 - online.room.aliveAt() > 7000) {
        // I am the one without a connection (or the app was in the background): his 25 s start again when I am back
        lastSeen.current = t0;
        return setSilent('offline');
      }
      const quiet = t0 - lastSeen.current;
      if (quiet > AWAY_MS) {
        online.room.send('claim'); // if he comes back later, he sees why the game is over
        setGone((g) => g ?? 'opp');
        return setSilent(null);
      }
      setSilent(quiet > 10_000 ? Math.ceil((AWAY_MS - quiet) / 1000) : null);
    }, 1000);
    return () => {
      off();
      window.clearInterval(ping);
      window.clearInterval(watch);
    };
  }, [online]);
  // the opponent's answer to his question
  useEffect(() => {
    if (!online || phase !== 'ask' || asker !== BOT || pick !== null) return;
    const v = remotePicks.current.get(qn.current);
    if (v !== undefined) setPick(v);
  }, [online, phase, asker, pick, rtick, BOT]);
  // the opponent's move (or bomb), applied when it is his turn here too
  useEffect(() => {
    if (!online || gone || phase !== 'move' || game.result.status !== 'playing' || game.turn !== BOT || ((quiz || trivia || choice) && mover !== BOT)) return;
    const m = inbox.current.shift();
    if (!m) return;
    if (m.t === 'bomb') {
      throwBomb(m.hit, BOT);
      return;
    }
    const lm = legalMoves(gameRef.current).find((x) => x.from === m.from && x.path.join() === m.path.join());
    if (lm) apply(lm);
  }, [online, gone, phase, game, mover, quiz, trivia, choice, rtick, apply, throwBomb, BOT]);
  useEffect(() => {
    if (!gone) return;
    setPhase((p) => {
      if (p !== 'over') playSound(gone === 'opp' ? 'win' : 'loss');
      return 'over';
    });
  }, [gone]);
  // leaving an unfinished game in any way (back arrow, tab bar, closing the app) tells the opponent at once
  const overRef = useRef(false);
  overRef.current = phase === 'over';
  useEffect(() => {
    if (!online) return;
    let said = false;
    const bye = () => {
      if (said || overRef.current) return; // a finished game is not "left": the last move must count
      said = true;
      online.room.send('bye');
    };
    window.addEventListener('pagehide', bye);
    return () => {
      window.removeEventListener('pagehide', bye);
      bye();
    };
  }, [online]);
  const leave = () => navigate('/event');

  /* ---------------- trivia (owner, 12 Dec 2026) ----------------
     The question is about the holder. Phase 'secret': the guesser picks one of the 4 answers (the holder may swap the
     question until then). Phase 'guess': the holder sees the pick and presses To'g'ri / Noto'g'ri.
     To'g'ri → the guesser moves ("Topdik, endi yuramiz!"); Noto'g'ri → he can't move ("Topolmagan ko'rinasiz") and the
     next question goes to the other side. Each step has a timer; only the phone that owns the step decides on timeout. */
  const iHold = trivia && asker !== HUMAN; // the question is about me — I judge
  const tDeadline = useRef(0); // set together with `deadline`, read synchronously by the timeout check
  const setTDeadline = (ms: number) => {
    tDeadline.current = Date.now() + ms;
    setDeadline(tDeadline.current);
  };
  useEffect(() => {
    if (!trivia || phase !== 'secret') return;
    qn.current++;
    setTk(0);
    setTq(triviaAt(order, qn.current, 0));
    setTGuess(null);
    setTRes(null);
    setTDeadline(GUESS_MS);
    quizSound('question');
    setRtick((x) => x + 1); // look at messages that came early
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trivia, phase === 'secret' ? `${phase}:${asker}:${round}` : phase]);
  const revealT = useCallback(
    (ok: boolean, g: number, guesser: Color) => {
      tDeadline.current = 0;
      setTRes({ ok, sec: ok ? g : -2, g });
      setTHist((h) => [...h, { ok, mine: guesser === HUMAN }]);
      setPhase('reveal');
      if (ok) setScore((sc) => (guesser === HUMAN ? { ...sc, me: sc.me + 1 } : { ...sc, bot: sc.bot + 1 }));
      quizSound(ok ? 'right' : 'wrong');
      window.setTimeout(() => {
        if (goneRef.current) return; // he left meanwhile: the result stays on screen
        setTq(null);
        if (!ok) {
          setAsker(opp(guesser)); // missed → the guesser can't move; the other player gets a question
          setRound((r) => r + 1);
          setPhase('secret');
          return;
        }
        const g2 = gameRef.current;
        const m: Color = legalMoves({ ...g2, turn: guesser }).length ? guesser : opp(guesser);
        setMover(m);
        setGame((st) => (st.turn === m ? st : { ...st, turn: m }));
        setPhase('move');
        if (m === HUMAN) quizSound('go');
      }, 2300);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  // incoming trivia messages for the current question
  useEffect(() => {
    if (!trivia || !online || (phase !== 'secret' && phase !== 'guess')) return;
    const n = qn.current;
    const M = tMsgs.current;
    if (!iHold) {
      // guesser: the holder's verdict, or a swapped question (only before I answered)
      const r = M.res.get(n);
      if (r) return revealT(r.ok, r.g, asker);
      const k = M.swap.get(n);
      if (phase === 'secret' && tGuess === null && k !== undefined && k !== tk) {
        setTk(k);
        setTq(triviaAt(order, n, k));
        setTDeadline(GUESS_MS);
      }
    } else if (phase === 'secret') {
      // holder: the guesser's pick has come → judge it
      const g = M.guess.get(n);
      if (g !== undefined) {
        if (g.k !== tk) {
          setTk(g.k); // he answered the question before my last swap reached him — judge that one
          setTq(triviaAt(order, n, g.k));
        }
        if (g.i < 0) {
          online.room.send('tres', { qn: n, sec: -2, g: -1, ok: false }); // no answer in time = not guessed
          revealT(false, -1, asker);
        } else {
          setTGuess(g.i);
          setPhase('guess');
          setTDeadline(JUDGE_MS);
          haptic('move');
        }
      }
    }
  }, [trivia, online, phase, rtick, iHold, tk, tGuess, asker, order, revealT]);
  // timeouts (only the phone that owns the step decides)
  useEffect(() => {
    if (!trivia || !online || !tDeadline.current || Date.now() < tDeadline.current) return;
    const n = qn.current;
    if (phase === 'secret' && !iHold && tGuess === null) {
      setTGuess(-1);
      online.room.send('tguess', { qn: n, i: -1, k: tk });
      setPhase('guess');
      setTDeadline(JUDGE_MS + 5000);
    } else if (phase === 'guess' && iHold && tGuess !== null) {
      judge(true); // the holder did not answer → benefit of the doubt, the guesser moves
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trivia, online, now, phase, iHold, tGuess, asker, revealT]);
  const qPanel = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!trivia || (phase !== 'secret' && phase !== 'guess')) return;
    qPanel.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [trivia, phase]);
  /** the holder's verdict on the guesser's pick */
  const judge = (ok: boolean) => {
    if (!online || phase !== 'guess' || !iHold || tGuess === null || tGuess < 0) return;
    haptic(ok ? 'move' : 'error');
    online.room.send('tres', { qn: qn.current, sec: ok ? tGuess : -2, g: tGuess, ok });
    revealT(ok, tGuess, asker);
  };
  const swapQ = () => {
    if (!online || phase !== 'secret' || !iHold || tk >= SWAPS_PER_TURN || tMsgs.current.guess.has(qn.current)) return;
    const k = tk + 1;
    setTk(k);
    setTq(triviaAt(order, qn.current, k));
    online.room.send('tswap', { qn: qn.current, k });
  };
  const pickGuess = (i: number) => {
    if (!online || phase !== 'secret' || iHold || tGuess !== null) return;
    setTGuess(i);
    haptic('move');
    online.room.send('tguess', { qn: qn.current, i, k: tk });
    setPhase('guess');
    setTDeadline(JUDGE_MS + 5000); // the holder's time (shown) + a little for the network
  };
  useEffect(() => {
    if (trivia && !online) navigate('/event'); // two phones only
  }, [trivia, online]);

  /* ---------------- choice: both pick at the same time ---------------- */
  // the next pictures are loaded before they are needed, so a card never appears empty
  useEffect(() => {
    if (!choice) return;
    for (let k = 1; k <= 3; k++) for (const s of choiceAt(cOrder, qn.current + k)) if (s.img) new Image().src = `event/c-${s.img}.webp`;
  }, [choice, phase === 'ask', cOrder]);
  // first "whose turn it is", then the pair
  useEffect(() => {
    if (!choice || phase !== 'turn') return;
    const id = window.setTimeout(() => setPhase((p) => (p === 'turn' ? 'ask' : p)), CHOICE_TURN_MS);
    return () => window.clearTimeout(id);
  }, [choice, phase]);
  useEffect(() => {
    if (!choice || phase !== 'ask') return;
    qn.current++;
    setCPair(choiceAt(cOrder, qn.current));
    setCMine(null);
    setCOpp(null);
    setCRes(null);
    cDeadline.current = Date.now() + CHOICE_MS;
    setDeadline(cDeadline.current);
    quizSound('question');
    if (online) {
      setRtick((x) => x + 1); // his pick may already be here
      return;
    }
    const id = window.setTimeout(() => setCOpp(Math.random() < 0.5 ? 0 : 1), 2500 + Math.random() * 3500);
    return () => window.clearTimeout(id);
  }, [choice, phase, asker, round, cOrder, online]);
  const choose = (i: number) => {
    if (!choice || phase !== 'ask' || !cPair || cMine !== null) return;
    setCMine(i);
    cMsgs.current.mine.set(qn.current, i);
    online?.room.send('cpick', { qn: qn.current, i });
    if (i >= 0) haptic('move');
  };
  // each phone decides only its own timeout and tells the other one, so both always count the same two picks
  useEffect(() => {
    if (choice && phase === 'ask' && cPair && cMine === null && cDeadline.current && Date.now() >= cDeadline.current) choose(NO_PICK);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choice, phase, cPair, cMine, now]);
  useEffect(() => {
    if (!choice || !online || phase !== 'ask' || !cPair || cOpp !== null) return;
    const v = cMsgs.current.opp.get(qn.current);
    if (v !== undefined) setCOpp(v);
  }, [choice, online, phase, cPair, cOpp, rtick]);
  // I have picked and still see nothing from him: ask again (a message can be lost while the connection comes back)
  useEffect(() => {
    if (!choice || !online || phase !== 'ask' || cMine === null || cOpp !== null) return;
    const id = window.setInterval(() => online.room.send('cask', { qn: qn.current }), 3000);
    return () => window.clearInterval(id);
  }, [choice, online, phase, cMine, cOpp]);
  useEffect(() => {
    if (!choice || phase !== 'ask' || !cPair || cMine === null || cOpp === null) return;
    const who = asker;
    const r = who === HUMAN ? choiceResult(cMine, cOpp) : choiceResult(cOpp, cMine);
    const ok = choiceMoves(r);
    cDeadline.current = 0;
    setCRes(r);
    if (cMine >= 0 && cOpp >= 0) setCStat((s) => ({ same: s.same + (cMine === cOpp ? 1 : 0), both: s.both + 1 }));
    setPhase('reveal');
    quizSound(ok ? 'right' : 'wrong');
    haptic(r === 'match' ? 'win' : 'move');
    window.setTimeout(() => {
      if (phaseRef.current !== 'reveal') return; // the game ended meanwhile (the opponent left)
      setCPair(null);
      setCMine(null);
      setCOpp(null);
      if (!ok) {
        setAsker(opp(who));
        setRound((x) => x + 1);
        setPhase('turn');
        return;
      }
      const g = gameRef.current;
      const m: Color = legalMoves({ ...g, turn: who }).length ? who : opp(who);
      setMover(m);
      setGame((st) => (st.turn === m ? st : { ...st, turn: m }));
      setPhase('move');
      if (m === HUMAN) quizSound('go');
    }, CHOICE_RESULT_MS);
  }, [choice, phase, cPair, cMine, cOpp, asker, HUMAN]);

  /* ---------------- mine: the secret set-up ---------------- */
  const myMinesSet = mineSets[HUMAN] !== null;
  const setMyMines = (xs: number[]) => {
    if (!mine || phase !== 'setup' || mineRef.current[HUMAN]) return;
    const full = fillMines(baseOf(HUMAN), xs);
    setMinePick(full);
    setMineSets((s) => ({ ...s, [HUMAN]: full, ...(online ? null : { [BOT]: fillMines(baseOf(BOT), []) }) }));
    online?.room.send('mset', { ids: full });
    haptic('move');
  };
  useEffect(() => {
    if (!mine || phase !== 'setup') return;
    mineEnd.current = Date.now() + MINE_SETUP_MS;
    setDeadline(mineEnd.current);
  }, [mine, phase]);
  // 30 s are over: the missing mines are chosen at random
  useEffect(() => {
    if (mine && phase === 'setup' && !myMinesSet && mineEnd.current && Date.now() >= mineEnd.current) setMyMines(minePick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mine, phase, myMinesSet, now]);
  useEffect(() => {
    if (!mine || !online || mineSets[BOT] || !mineIn.current) return;
    const xs = cleanMines(baseOf(BOT), mineIn.current);
    if (xs) setMineSets((s) => ({ ...s, [BOT]: xs }));
  }, [mine, online, mineSets, rtick, BOT]);
  useEffect(() => {
    if (!mine || !online || phase !== 'setup' || !myMinesSet || mineSets[BOT]) return;
    const id = window.setInterval(() => online.room.send('mask'), 3000); // his mines may have been sent while I was offline
    return () => window.clearInterval(id);
  }, [mine, online, phase, myMinesSet, mineSets, BOT]);
  useEffect(() => {
    if (!mine || phase !== 'setup' || !mineSets.w || !mineSets.b) return;
    const id = window.setTimeout(() => {
      setPhase((p) => (p === 'setup' ? 'move' : p));
      quizSound('go');
    }, 900);
    return () => window.clearTimeout(id);
  }, [mine, phase, mineSets]);
  /** mines of a side that have not gone off yet */
  const minesLeft = (c: Color) => (mineSets[c] ?? []).length;
  const mineSetup = mine && phase === 'setup' && !myMinesSet;

  /* ---------------- wheel ---------------- */
  const wSend = (ev: 'wspin' | 'wking', p: Record<string, unknown>) => {
    wMsgs.current.mine.set(`${ev}:${sn.current}`, { n: sn.current, ...p });
    online?.room.send(ev, { n: sn.current, ...p });
  };
  const spin = () => {
    if (!wheel || phase !== 'spin' || wStep !== 'wait') return;
    if (online && asker !== HUMAN) return;
    const x = rollFate(gameRef.current, asker, bombs[asker] > 0);
    if (online) wSend('wspin', { id: x.id, sq: x.sq });
    setWRoll(x);
    setWStep('spinning');
    haptic('move');
  };
  useEffect(() => {
    if (!wheel || phase !== 'spin') return;
    sn.current++;
    setWRoll(null);
    setWStep('wait');
    wDeadline.current = Date.now() + SPIN_WAIT_MS;
    quizSound('question');
    setRtick((x) => x + 1);
  }, [wheel, phase]);
  // the bot spins by itself; I have 10 s, then the wheel starts on its own
  useEffect(() => {
    if (!wheel || phase !== 'spin' || wStep !== 'wait' || (online && asker !== HUMAN)) return;
    const id = window.setTimeout(spin, asker === HUMAN ? SPIN_WAIT_MS : 1800);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wheel, phase, wStep, asker, online]);
  // wheel → result → what it does
  useEffect(() => {
    if (!wheel || phase !== 'spin' || !wRoll || wStep === 'wait') return;
    const c = asker;
    if (wStep === 'spinning') {
      const id = window.setTimeout(() => {
        setWStep('result');
        const bad = wRoll.id === 'skip' || wRoll.id === 'gift';
        quizSound(bad ? 'wrong' : 'right');
        haptic(bad ? 'error' : 'win');
      }, SPIN_MS + 150);
      return () => window.clearTimeout(id);
    }
    const id = window.setTimeout(() => {
      const g = gameRef.current;
      if (wRoll.id === 'skip') {
        const next = withTurn(g, opp(c));
        gameRef.current = next;
        setGame(next);
        setPhase('move');
        beginTurn(opp(c));
        return;
      }
      if (wRoll.id === 'king') {
        wDeadline.current = Date.now() + KING_PICK_MS;
        setPhase('king');
        return;
      }
      if (wRoll.id === 'gift') {
        setGame(applyGift(g, c, wRoll.sq));
        setIds((xs) => xs.map((v, i) => (i === wRoll.sq ? 100 + sn.current : v)));
      }
      if (wRoll.id === 'bomb') setBombs((b) => ({ ...b, [c]: 1 }));
      if (wRoll.id === 'double') setWMore({ c, left: 2 });
      setPhase('move');
      if (c === HUMAN) quizSound('go');
    }, SPIN_RESULT_MS);
    return () => window.clearTimeout(id);
  }, [wheel, phase, wStep, wRoll, asker, HUMAN, beginTurn]);
  const crown = useCallback(
    (sq: number, c: Color) => {
      setGame(applyKing(gameRef.current, c, sq));
      setPhase('move');
      quizSound('right');
      haptic('win');
    },
    [],
  );
  // 👑 which man becomes a king: I tap it (15 s), the bot takes its most advanced one
  useEffect(() => {
    if (!wheel || phase !== 'king' || (online && asker !== HUMAN)) return;
    const c = asker;
    const id = window.setTimeout(() => {
      const sq = bestMan(gameRef.current, c);
      if (online) wSend('wking', { sq });
      crown(sq, c);
    }, c === HUMAN ? KING_PICK_MS : 1500);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wheel, phase, asker, online, crown]);
  // online: his spin and his choice; if nothing comes, ask for it again
  useEffect(() => {
    if (!wheel || !online || asker === HUMAN) return;
    if (phase === 'spin' && wStep === 'wait') {
      const m = wMsgs.current.opp.get(`wspin:${sn.current}`);
      if (!m) return;
      setWRoll(checkRoll(gameRef.current, asker, bombs[asker] > 0, m.id, m.sq));
      setWStep('spinning');
    } else if (phase === 'king') {
      const m = wMsgs.current.opp.get(`wking:${sn.current}`);
      if (!m) return;
      const men = menOf(gameRef.current, asker);
      crown(men.includes(Number(m.sq)) ? Number(m.sq) : bestMan(gameRef.current, asker), asker);
    }
  }, [wheel, online, phase, wStep, asker, rtick, bombs, crown, HUMAN]);
  useEffect(() => {
    if (!wheel || !online || asker === HUMAN || !(phase === 'king' || (phase === 'spin' && wStep === 'wait'))) return;
    const k = phase === 'king' ? 'wking' : 'wspin';
    const id = window.setInterval(() => online.room.send('wask', { k: `${k}:${sn.current}` }), 3000);
    return () => window.clearInterval(id);
  }, [wheel, online, phase, wStep, asker, HUMAN]);

  /* ---------------- the bot's move ---------------- */
  useEffect(() => {
    if (online) return;
    if (phase !== 'move' || game.result.status !== 'playing' || game.turn !== BOT || ((quiz || choice) && mover !== BOT)) return;
    const my = ++token.current;
    setThinking(true);
    const started = Date.now();
    // Bomba: once per game, from the 8th ply on, sometimes the bot throws its bomb (kings first)
    if ((mode === 'bomb' || wheel) && bombs[BOT] > 0 && Math.random() < 0.4) {
      const mine = game.board.map((c, i) => [c, i] as const).filter(([c]) => colorOf(c) === HUMAN);
      const kings = mine.filter(([c]) => c === 2);
      const pool = kings.length ? kings : mine;
      const target = pool[Math.floor(Math.random() * pool.length)]?.[1];
      if (target !== undefined) {
        window.setTimeout(() => {
          if (token.current !== my) return;
          setThinking(false);
          throwBomb(target, BOT);
        }, 900);
        return;
      }
    }
    const pick: Promise<Move | null> = mode === 'reverse' ? requestGiveawayMove(game, level) : requestBotMove(game, level);
    pick.then((m) => {
      const wait = Math.max(0, (choice ? 1800 : wheel || mine ? 1300 : 650) - (Date.now() - started));
      window.setTimeout(() => {
        if (token.current !== my) return;
        setThinking(false);
        if (m) {
          const legal = legalMoves(gameRef.current).find((x) => x.from === m.from && x.path.join() === m.path.join());
          if (legal) apply(legal);
        }
      }, wait);
    });
  }, [phase, game, mover, quiz, choice, wheel, level, apply, mode, bombs.b, throwBomb, online]);

  /* ---------------- the player's move ---------------- */
  const myTurn = phase === 'move' && game.turn === HUMAN && game.result.status === 'playing';
  const kingPick = phase === 'king' && asker === HUMAN;
  const legal = useMemo(() => (myTurn ? legalMoves(game) : []), [game, myTurn]);
  const fogged = useMemo(() => (mode === 'fog' && game.result.status === 'playing' ? fogMask(game.board, HUMAN) : []), [mode, game.board, game.result.status]);
  const shownBoard = useMemo(() => (mode === 'fog' && fogged.length ? game.board.map((c, i) => (fogged[i] && colorOf(c) === BOT ? 0 : c)) as Cell[] : game.board), [mode, fogged, game.board]);
  const shownIds = useMemo(() => (mode === 'fog' && fogged.length ? ids.map((v, i) => (fogged[i] && colorOf(game.board[i]) === BOT ? -1 : v)) : ids), [mode, fogged, ids, game.board]);
  const shownLast = mode === 'fog' && lastMove && fogged.length && (fogged[lastMove.to] || fogged[lastMove.from]) ? null : lastMove;
  const bombTargets = boom ? [boom.sq, boom.also ?? boom.sq] : armed ? game.board.map((c, i) => (colorOf(c) === BOT && !fogged[i] ? i : -1)).filter((i) => i >= 0) : [];
  const onSquare = useCallback(
    (i: number) => {
      if (mineSetup) {
        if (!baseOf(HUMAN).includes(i)) return setShake((s) => s + 1);
        haptic('move');
        setMinePick((xs) => (xs.includes(i) ? xs.filter((x) => x !== i) : xs.length < MINES ? [...xs, i] : [...xs.slice(1), i]));
        return;
      }
      if (kingPick) {
        if (menOf(game, HUMAN).includes(i)) {
          if (online) {
            wMsgs.current.mine.set(`wking:${sn.current}`, { n: sn.current, sq: i });
            online.room.send('wking', { n: sn.current, sq: i });
          }
          crown(i, HUMAN);
        } else setShake((s) => s + 1);
        return;
      }
      if (!myTurn) {
        setShake((s) => s + 1);
        return;
      }
      if (armed) {
        if (colorOf(game.board[i]) === BOT && !(mode === 'fog' && fogged[i])) {
          throwBomb(i, HUMAN);
          online?.room.send('bomb', { target: i, hit: i });
        }
        else setArmed(false);
        return;
      }
      if (selected !== null) {
        const cands = legal.filter((m) => m.from === selected && prefixMatches(m.path, prefix));
        if (cands.some((m) => m.path[prefix.length] === i)) {
          const np = [...prefix, i];
          const done = cands.filter((m) => m.path.length === np.length && prefixMatches(m.path, np));
          if (done.length === 1) {
            online?.room.send('mv', { n: game.history.length, from: done[0].from, path: done[0].path });
            apply(done[0]);
          }
          else setPrefix(np);
          return;
        }
        if (prefix.length) return;
      }
      if (colorOf(game.board[i]) === HUMAN && legal.some((m) => m.from === i)) {
        setSelected(i);
        setPrefix([]);
      } else {
        setShake((s) => s + 1);
        haptic('error');
      }
    },
    [mineSetup, HUMAN, kingPick, crown, wheel, myTurn, selected, prefix, legal, game, apply, armed, throwBomb, mode, online],
  );
  const targets = useMemo(() => {
    if (selected === null) return [] as number[];
    return [...new Set(legal.filter((m) => m.from === selected && prefixMatches(m.path, prefix)).map((m) => m.path[prefix.length]))];
  }, [legal, selected, prefix]);
  const mustMove = useMemo(() => {
    if (kingPick) return menOf(game, HUMAN);
    if (mineSetup) return baseOf(HUMAN).filter((i) => !minePick.includes(i));
    const caps = legal.filter((m) => m.captures.length > 0);
    return caps.length ? [...new Set(caps.map((m) => m.from))] : [];
  }, [legal, kingPick, mineSetup, minePick, game, HUMAN]);

  /* ---------------- restart / leave ---------------- */
  const reset = () => {
    token.current++;
    setGame(startState(mode));
    setIds(startIds());
    setSelected(null);
    setPrefix([]);
    setLastMove(null);
    setScore({ me: 0, bot: 0 });
    setThinking(false);
    setMover('w');
    setAsker('w');
    setRound(0);
    setBombs({ w: 0, b: 0 });
    setKills({ w: 0, b: 0 });
    setArmed(false);
    setBoom(null);
    setSeed(Math.floor(Math.random() * 1e9));
    wT.current = { w: 0, b: 0 };
    setWTurns({ w: 0, b: 0 });
    setWMore(null);
    setWRoll(null);
    setCPair(null);
    setCMine(null);
    setCOpp(null);
    setCRes(null);
    setCStat({ same: 0, both: 0 });
    setMinePick([]);
    setMineSets({ w: null, b: null });
    setPhase(mine ? 'setup' : choice ? 'turn' : quiz ? 'ask' : 'move');
  };
  /* ---------------- Event tickets: every game (and every rematch) costs the mode's price ---------------- */
  const tickets = useTickets();
  const [noTickets, setNoTickets] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const pass = route.query.get('t');
  // online (rooms): nothing is taken until the game really starts — the first move of either player (owner, 12 Dec 2026)
  const charged = useRef(false);
  /** the pass of the game on screen and its payment: the result is reported with it (weekly points) */
  const gamePass = useRef<string | null>(null);
  const paid = useRef<Promise<boolean>>(Promise.resolve(false));
  const pay = (p: string) => {
    gamePass.current = serverPass(p);
    return (paid.current = online ? enterWithPass(mode, p) : enterWithPass(mode, p, level));
  };
  useEffect(() => {
    if (!online || charged.current || game.history.length < 1) return;
    charged.current = true;
    void pay(`room:${online.code}:${online.seed}`);
  }, [online, mode, game.history.length]);
  useEffect(() => {
    if (online) return;
    if (!pass) {
      navigate('/event'); // games start only from the Event hub (that is where the ticket is shown)
      return;
    }
    void pay(pass).then((ok) => !ok && setNoTickets(true));
  }, [mode, pass, online]);
  const restart = async () => {
    if (!(await pay(newPass()))) {
      setNoTickets(true);
      return;
    }
    reset();
  };

  const counts = countPieces(game.board);
  const over = phase === 'over';
  const res = game.result;
  const forfeit = gone === 'opp' && res.status === 'playing'; // the opponent left
  const iLeft = gone === 'me' && res.status === 'playing'; // I was away too long
  const won = forfeit || (res.status === 'won' && res.winner === HUMAN);
  /** points for the weekly rating: the server counts one result for one paid game */
  const [gain, setGain] = useState<Gain | null>(null);
  const loss = iLeft || (res.status === 'won' && res.winner !== HUMAN);
  useEffect(() => {
    setGain(null);
    const p = gamePass.current;
    if (!over || !p) return;
    let here = true;
    void paid.current.then((ok) => (ok ? reportResult(p, won ? 'win' : loss ? 'loss' : 'draw') : null)).then((g) => here && setGain(g));
    return () => {
      here = false;
    };
  }, [over]);
  const lim = LIMITS[mode] ?? 0;
  const plyLeft = Math.max(0, lim - game.history.length);
  const TITLES: Record<EventMode, TKey> = { quiz: 'ev.quizTitle', kings: 'ev.kingsTitle', bomb: 'ev.bombTitle', fog: 'ev.fogTitle', reverse: 'ev.reverseTitle', trivia: 'tv.title', choice: 'ch.title', wheel: 'wh.title', mine: 'mn.title' };

  const oppName = online?.oppName ?? '';
  const status = over
    ? ''
    : trivia
      ? phase === 'secret'
        ? iHold
          ? t('tv.sWaitGuess', { a: oppName })
          : t('tv.sGuess')
        : phase === 'guess'
          ? iHold
            ? t('tv.sJudge', { a: oppName })
            : tGuess !== null && tGuess < 0
              ? t('tv.sTimeUp')
              : t('tv.sWaitJudge', { a: oppName })
          : phase === 'reveal' && tRes
            ? tRes.g < 0 && !tRes.ok
              ? iHold
                ? t('tv.sOppMissed', { a: oppName })
                : t('tv.sTimeUpMiss')
              : tRes.ok
                ? iHold
                  ? t('tv.sOppGot', { a: oppName })
                  : t('tv.sYouGot')
                : iHold
                  ? t('tv.sOppMissed', { a: oppName })
                  : t('tv.sYouMissed')
            : mover === HUMAN
              ? t('ev.yourMove')
              : t('ev.oppMoves')
      : mine
      ? mineNews
        ? t(mineNews === HUMAN ? 'mn.boomMine' : 'mn.boomTheirs')
        : phase === 'setup'
          ? myMinesSet
            ? t('mn.wait', { a: oppName || t('ev.bot') })
            : t('mn.pick', { n: minePick.length })
          : game.turn === HUMAN
            ? t(nearMines(game.board, HUMAN, mineSets[BOT] ?? []).length ? 'mn.near' : 'ev.yourMove')
            : t(online ? 'ev.oppMoves' : 'ev.botMoves')
      : wheel
      ? phase === 'spin' || phase === 'next'
        ? t(asker === HUMAN ? 'ch.turnYou' : 'ch.turnOpp', { a: oppName || t('ev.bot') })
        : phase === 'king'
          ? t(asker === HUMAN ? 'wh.kingPick' : 'wh.kingWait', { a: oppName || t('ev.bot') })
          : armed
            ? t('ev.bombAim')
            : game.turn === HUMAN
              ? t(wMore?.c === HUMAN ? (wMore.left === 2 ? 'wh.first' : 'wh.second') : 'ev.yourMove')
              : t(online ? 'ev.oppMoves' : 'ev.botMoves')
      : choice
      ? phase === 'turn' || phase === 'next'
        ? t(asker === HUMAN ? 'ch.turnYou' : 'ch.turnOpp', { a: oppName || t('ev.bot') })
        : phase === 'ask'
        ? cMine === null
          ? t('ch.sPick')
          : t('ch.sWait', { a: oppName || t('ev.bot') })
        : phase === 'reveal'
          ? t(asker === HUMAN ? (cRes && choiceMoves(cRes) ? 'ch.sYouMove' : 'ch.sYouLose') : cRes && choiceMoves(cRes) ? 'ch.sOppMoves' : 'ch.sOppLoses', { a: oppName || t('ev.bot') })
          : mover === HUMAN
            ? t('ev.yourMove')
            : t(online ? 'ev.oppMoves' : 'ev.botMoves')
      : quiz
      ? phase === 'ask'
        ? asker === HUMAN
          ? t('ev.qYours')
          : t(online ? 'ev.qOpps' : 'ev.qBots')
        : phase === 'reveal'
          ? qOk
            ? asker === HUMAN
              ? t('ev.qYouRight')
              : t(online ? 'ev.qOppRight' : 'ev.qBotRight')
            : asker === HUMAN
              ? t(online ? 'ev.qYouWrongOpp' : 'ev.qYouWrong')
              : t(online ? 'ev.qOppWrong' : 'ev.qBotWrong')
          : mover === HUMAN
            ? t('ev.yourMove')
            : t(online ? 'ev.oppMoves' : 'ev.botMoves')
      : armed
        ? t('ev.bombAim')
        : game.turn === HUMAN
          ? t(mode === 'reverse' ? 'ev.reverseHint' : 'ev.yourMove')
          : t(online ? 'ev.oppMoves' : 'ev.botMoves');

  const bar = (who: 'bot' | 'me') => {
    const isMe = who === 'me';
    const king = isMe ? meKing : oppKing;
    const color = isMe ? HUMAN : BOT;
    const active = !over && !(mine && phase === 'setup') && (choice ? (phase === 'move' ? mover : asker) === color : quiz || trivia ? phase === 'move' && mover === color : game.turn === color);
    return (
      <div className={`ev-bar ${active ? 'is-active' : ''} ${king ? 'wk-gold' : ''}`}>
        {isMe ? <Avatar name={me?.username ?? t('common.you')} seed={me?.avatar} size={34} userId={me?.id} /> : online ? <Avatar name={online.oppName} size={34} /> : <span className="ev-bot-ava">🤖</span>}
        <span className="ev-bar-name">
          <b className="ev-bar-who"><span>{isMe ? (me?.username ?? t('common.you')) : (online?.oppName ?? t('ev.bot'))}</span>{king && <KingMark small={mode === 'bomb' || wheel || choice || mine} />}</b>
          <small>
            {t('ev.pieces', { n: counts[color] })}
            {(quiz || trivia) && <> · ✔ {num(isMe ? score.me : score.bot)}</>}
            {mine && mineSets[color] && <> · <EvIcon n="mine" /> {minesLeft(color)}</>}
            {wheel && <> · 🎡 {Math.max(0, every - wTurns[color])}{bombs[color] > 0 && <> · <EvIcon n="bomb" /></>}</>}
            {mode === 'bomb' && <> · <EvIcon n="bomb" /> {bombs[color] ? '1' : `${kills[color] % 2}/2`}</>}
          </small>
        </span>
        {mode === 'bomb' && bombNews === color && <span className="ev-bomb-new">{t('ev.bombGot')}</span>}
        {isMe && (mode === 'bomb' || wheel) && bombs[HUMAN] > 0 && !over && (
          <button type="button" className={`ev-bomb-btn ${armed ? 'is-armed' : ''}`} disabled={!myTurn} onClick={() => setArmed((v) => !v)}>
            <EvIcon n="bomb" /> {t(armed ? 'ev.bombCancel' : 'ev.bombUse')}
          </button>
        )}
        {active && (choice || wheel || mine) && <span className="ch-chip">{t(phase === 'move' ? 'ch.chipMove' : 'ch.chipTurn')}</span>}
        {active && <span className="ev-bar-dot" aria-hidden="true" />}
      </div>
    );
  };

  /** whose turn it is, with his picture (choice) */
  const turnFace = (size: number) =>
    asker === HUMAN ? (
      <Avatar name={me?.username ?? t('common.you')} seed={me?.avatar} size={size} userId={me?.id} />
    ) : online ? (
      <Avatar name={online.oppName} size={size} />
    ) : (
      <span className="ev-bot-ava" style={{ width: size, height: size, fontSize: size * 0.55 }}>🤖</span>
    );

  if (noTickets)
    return (
      <div className={`page ev-game ev-${mode}`}>
        <OutOfTickets open={!shopOpen} onClose={() => navigate('/event')} onShop={() => setShopOpen(true)} />
        <TicketShop
          open={shopOpen}
          onClose={async () => {
            setShopOpen(false);
            if (await pay(newPass())) {
              setNoTickets(false);
              reset();
            }
          }}
        />
      </div>
    );

  const musicBtn = (
    <button type="button" className={`icon-btn ev-music ${music ? 'is-on' : ''}`} onClick={() => setMusic((v) => !v)} aria-label={t('ev.music')} aria-pressed={music}>
      {music ? <LuMusic /> : <LuMusic2 />}
    </button>
  );
  const tools = online ? (
    <span className="ev-tools">
      {musicBtn}
      <EventChat online={online} />
    </span>
  ) : (
    musicBtn
  );
  const silentNode = online && !over && silent !== null && (
    <p className="ev-silent" role="status">
      {silent === 'offline' ? t('ev.offline') : t('ev.oppSilent', { a: oppName, n: silent })}
    </p>
  );

  // vs the bot the ticket is taken at once, online with the first move
  const guardNode = <LeaveGuard active={!over && (!!online || (!!pass && !trivia))} text={t(!online ? 'lv.bot' : game.history.length ? 'lv.opp' : 'lv.free', { a: oppName })} />;

  const overNode = over && (

        <div className="ev-over">
          <div className="ev-over-card">
            <span className="ev-over-ico">{res.status === 'draw' ? '🤝' : won ? '🏆' : '🙂'}</span>
            <strong>{res.status === 'draw' ? t('ev.draw') : won ? t('ev.win') : t(online ? 'ev.lossOpp' : 'ev.loss')}</strong>
            {forfeit && <span className="ev-over-sub ev-over-why">{t('ev.oppGone', { a: oppName })}</span>}
            {iLeft && <span className="ev-over-sub ev-over-why">{t('ev.iGone')}</span>}
            {(quiz || trivia) && <span className="ev-over-sub">{t(online ? 'ev.answersOpp' : 'ev.answers', { me: score.me, bot: score.bot })}</span>}
            {choice && cStat.both > 0 && (
              <span className="ch-final">
                <b>🤝 {Math.round((cStat.same / cStat.both) * 100)}%</b>
                <small>{t('ch.final', { a: cStat.same, b: cStat.both })}</small>
              </span>
            )}
            {(mode === 'kings' || mode === 'reverse' || mode === 'bomb' || wheel) && <span className="ev-over-sub">{t(online ? 'ev.piecesLeftOpp' : 'ev.piecesLeft', { me: counts[HUMAN], bot: counts[BOT] })}</span>}
            <WeekGain gain={gain} />
            <div className="ev-over-btns">
              {online ? (
                <button type="button" className="btn btn-primary" onClick={() => navigate(`/event/room?mode=${mode}${wheel ? `&every=${every}` : ''}&r=${newPass()}`)}>
                  <LuRotateCcw /> {t('rm.newRoom')}
                </button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={restart}>
                  <LuRotateCcw /> {t('ev.again')} · <TicketIcon size={22} /> {TICKET_COST[mode]}
                </button>
              )}
              <small className="ev-over-sub">{t('tk.have', { n: tickets })}</small>
              <button type="button" className="btn btn-ghost" onClick={() => navigate('/event')}>
                {t('ev.toEvents')}
              </button>
            </div>
          </div>
        </div>
  );

  if (trivia) {
    const secs = Math.ceil(left / 1000);
    const clock = `0:${String(Math.max(0, secs)).padStart(2, '0')}`;
    const asking = phase === 'secret' || phase === 'guess';
    const card = (isMe: boolean) => {
      const color = isMe ? HUMAN : BOT;
      // who acts now: the guesser picks (secret), the holder judges (guess), then the mover moves
      const holderIsThis = isMe ? iHold : !iHold;
      const acting = !over && ((phase === 'secret' && !holderIsThis) || (phase === 'guess' && holderIsThis) || (phase === 'move' && mover === color));
      const what = phase === 'secret' ? t('tv.cGuesses') : phase === 'guess' ? t('tv.cMarks') : t('tv.cMoves');
      const name = isMe ? (me?.username ?? t('common.you')) : oppName;
      return (
        <div className={`tv2-pl ${isMe ? 'is-me' : 'is-opp'} ${acting ? 'is-acting' : ''}`}>
          <span className="tv2-ava">
            {isMe ? <Avatar name={name} seed={me?.avatar} size={38} userId={me?.id} /> : <Avatar name={name} size={38} />}
            <i className="tv2-online" aria-hidden="true" />
          </span>
          <span className="tv2-pl-text">
            <b>{name}</b>
            <small>
              {t('ev.pieces', { n: counts[color] })} · ✔ {num(isMe ? score.me : score.bot)}
            </small>
            <span className={`tv2-chip ${acting ? 'is-on' : ''}`}>
              {acting ? (
                asking ? (
                  <>
                    {phase === 'secret' ? '🎯' : '⚖️'} <em>⏱ {clock}</em>
                  </>
                ) : (
                  what
                )
              ) : (
                t('tv.cWaits')
              )}
            </span>
          </span>
        </div>
      );
    };
    return (
      <div className="page ev-game ev-trivia tv2">
        {guardNode}
        <div className="tv2-head">
          <button type="button" className="icon-btn" onClick={leave} aria-label={t('ev.back')}>
            <LuArrowLeft />
          </button>
          <span className="tv2-title">
            <img src="event/m-trivia.webp" alt="" aria-hidden="true" />
            <span>
              <strong>{t('tv.title')}</strong>
              <small>{t('tv.sub')}</small>
            </span>
          </span>
          {tools}
        </div>

        {silentNode}
        <div className="tv2-players">
          {card(true)}
          <span className="tv2-vs" aria-hidden="true">VS</span>
          {card(false)}
        </div>

        <div className="ev-board tv2-board">
          <Board
            board={shownBoard}
            ids={shownIds}
            flipped={HUMAN === 'b'}
            selected={selected}
            targets={targets}
            pathMarks={prefix}
            mustMove={mustMove}
            hint={null}
            lastMove={shownLast}
            showLegal
            disabled={!myTurn}
            shake={shake}
            onSquare={onSquare}
          />
        </div>

        <section ref={qPanel} className={`tv2-q ${tq && (asking || phase === 'reveal') ? '' : 'is-idle'} ${iHold ? 'is-about-me' : 'is-about-opp'}`} aria-live="polite">
          <span className="tv2-q-badge" aria-hidden="true">?</span>
          {tq && (asking || phase === 'reveal') ? (
            <>
              <p className="tv2-q-who">{iHold ? t('tv.aboutYou') : t('tv.aboutOpp', { a: oppName })}</p>
              <p className="tv2-q-text">{tq.q}</p>
              <div className="tv2-opts">
                {tq.o.map((o, i) => {
                  const reveal = phase === 'reveal' && tRes;
                  const cls = reveal ? (i === tRes!.g ? (tRes!.ok ? 'is-right' : 'is-wrong') : '') : tGuess === i ? 'is-picked' : '';
                  const can = phase === 'secret' && !iHold && tGuess === null;
                  return (
                    <button key={i} type="button" className={`tv2-opt ${cls}`} disabled={!can} onClick={() => pickGuess(i)}>
                      <span className="tv2-opt-l" aria-hidden="true">{'ABCD'[i]}</span>
                      <span className="tv2-opt-t">{o}</span>
                      {cls === 'is-right' && <LuCheck className="tv2-opt-i" aria-hidden="true" />}
                      {cls === 'is-wrong' && <LuX className="tv2-opt-i" aria-hidden="true" />}
                      {cls === 'is-picked' && <LuCheck className="tv2-opt-i" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
              {phase === 'secret' && iHold ? (
                <div className="tv2-q-foot">
                  <button type="button" className="tv-swap" onClick={swapQ} disabled={tk >= SWAPS_PER_TURN}>
                    🎲 {t('tv.swap', { n: SWAPS_PER_TURN - tk })}
                  </button>
                  <small>⏳ {status}</small>
                </div>
              ) : phase === 'guess' && iHold && tGuess !== null && tGuess >= 0 ? (
                <div className="tv2-judge">
                  <p className="tv2-judge-q">
                    {t('tv.picked', { a: oppName })} <b>{'ABCD'[tGuess]}) {tq.o[tGuess]}</b>
                    <em>⏱ {clock}</em>
                  </p>
                  <div className="tv2-judge-btns">
                    <button type="button" className="tv2-yes" onClick={() => judge(true)}>
                      <LuCheck aria-hidden="true" /> {t('tv.right')}
                    </button>
                    <button type="button" className="tv2-no" onClick={() => judge(false)}>
                      <LuX aria-hidden="true" /> {t('tv.wrong')}
                    </button>
                  </div>
                </div>
              ) : (
                <p className={`tv2-q-status ${phase === 'reveal' && tRes ? (tRes.ok ? 'is-ok' : 'is-miss') : ''}`}>{status}</p>
              )}
            </>
          ) : (
            <p className="tv2-q-status is-big">{status}</p>
          )}
        </section>

        <div className="tv2-strip">
          <span>{t('tv.qNo', { n: Math.max(1, qn.current) })}</span>
          <span className="tv2-dots" aria-hidden="true">
            {tHist.slice(-8).map((h, i) => (
              <i key={i} className={`${h.ok ? 'ok' : 'miss'} ${h.mine ? 'mine' : ''}`} />
            ))}
            {asking && <i className="now" />}
          </span>
          <span className="tv2-tk">
            <TicketIcon size={20} /> {TICKET_COST.trivia}
          </span>
        </div>
        {overNode}
      </div>
    );
  }

  return (
    <div className={`page ev-game ev-${mode}`}>
      {guardNode}
      <div className="ev-top">
        <button type="button" className="icon-btn" onClick={leave} aria-label={t('ev.back')}>
          <LuArrowLeft />
        </button>
        <span className="ev-top-title">{t(TITLES[mode])}</span>
        {tools}
      </div>

      {silentNode}
      {bar('bot')}
      <div className={`ev-board ${armed ? 'is-armed' : ''} ${boom ? 'is-boom' : ''}`}>
        <Board
          board={shownBoard}
          ids={shownIds}
          flipped={HUMAN === 'b'}
          selected={selected}
          targets={targets}
          pathMarks={prefix}
          mustMove={mustMove}
          hint={null}
          lastMove={shownLast}
          fog={mode === 'fog' ? fogged : undefined}
          bombTargets={bombTargets}
          showLegal
          mines={mine ? (mineSets[HUMAN] ?? minePick) : undefined}
          warn={mine && !over ? nearMines(game.board, HUMAN, mineSets[BOT] ?? []) : undefined}
          disabled={!myTurn && !kingPick && !mineSetup}
          shake={shake}
          onSquare={onSquare}
        />
        {quiz && (phase === 'ask' || phase === 'reveal') && q && (
          <div className={`ev-q ${asker === HUMAN ? 'is-mine' : 'is-theirs'}`} role="dialog" aria-live="polite">
            <p className="ev-q-who">{asker === HUMAN ? t('ev.qForYou') : t(online ? 'ev.qForOpp' : 'ev.qForBot')}</p>
            <div className="ev-q-time" aria-hidden="true">
              <span style={{ width: `${phase === 'ask' ? (left / ASK_MS) * 100 : 0}%` }} />
            </div>
            <p className="ev-q-text">{q.q}</p>
            <div className="ev-q-opts">
              {q.options.map((o, i) => {
                const reveal = phase === 'reveal';
                const cls = reveal && i === q.answer ? 'is-right' : reveal && pick === i ? 'is-wrong' : '';
                return (
                  <button key={i} type="button" className={`ev-q-opt ${cls}`} disabled={asker !== HUMAN || pick !== null || phase !== 'ask'} onClick={() => answer(i)}>
                    <span>{o}</span>
                    {cls === 'is-right' && <LuCheck aria-hidden="true" />}
                    {cls === 'is-wrong' && <LuX aria-hidden="true" />}
                    {asker === BOT && reveal && pick === i && <span className="ev-q-bot">{online ? '👤' : '🤖'}</span>}
                  </button>
                );
              })}
            </div>
            {phase === 'reveal' && (pick === null || pick < 0) && <p className="ev-q-note">⏱ {t('ev.qTimeout')}</p>}
          </div>
        )}
        {wheel && phase === 'spin' && (
          <div className="wh-q" role="dialog" aria-live="polite" aria-label={t('wh.title')}>
            <p className={`ch-who ${asker === HUMAN ? 'is-mine' : ''}`}>
              {turnFace(26)}
              <span>{t(asker === HUMAN ? 'ch.turnYou' : 'ch.turnOpp', { a: oppName || t('ev.bot') })}</span>
            </p>
            <FateWheel key={sn.current} result={wStep === 'wait' ? null : (wRoll?.id ?? null)} label={t('wh.title')} />
            {wStep === 'result' && wRoll ? (
              <p className={`wh-res ${wRoll.id === 'skip' || wRoll.id === 'gift' ? 'is-bad' : ''}`}>
                <EvIcon n={wRoll.id} /> {t(`wh.${wRoll.id}` as TKey)}
              </p>
            ) : asker === HUMAN && wStep === 'wait' ? (
              <button type="button" className="wh-btn" onClick={spin}>
                {t('wh.spin')}
              </button>
            ) : (
              <p className="wh-res is-wait">{wStep === 'spinning' ? t('wh.spinning') : t('wh.oppSpins', { a: oppName || t('ev.bot') })}</p>
            )}
          </div>
        )}
        {choice && phase === 'turn' && (
          <div className={`ch-turn ${asker === HUMAN ? 'is-mine' : ''}`} role="status">
            <span className="ch-turn-face">{turnFace(72)}</span>
            <strong>{t(asker === HUMAN ? 'ch.turnYou' : 'ch.turnOpp', { a: oppName || t('ev.bot') })}</strong>
            <small>{t(asker === HUMAN ? 'ch.turnYouS' : 'ch.turnOppS')}</small>
          </div>
        )}
        {choice && cPair && (phase === 'ask' || phase === 'reveal') && (
          <div className={`ch-q ${phase === 'reveal' ? (cRes === 'match' ? 'is-match' : cRes === 'differ' ? 'is-differ' : 'is-late') : ''}`} role="dialog" aria-live="polite" aria-label={`${cPair[0].t} ${t('ch.or')} ${cPair[1].t}`}>
            <p className={`ch-who ${asker === HUMAN ? 'is-mine' : ''}`}>
              {turnFace(26)}
              <span>{asker === HUMAN ? t('ch.forYou') : t('ch.forOpp', { a: oppName || t('ev.bot') })}</span>
            </p>
            <div className="ch-cards">
              {cPair.map((s, i) => {
                const reveal = phase === 'reveal';
                const mineHere = cMine === i;
                const oppHere = reveal && cOpp === i;
                return (
                  <button
                    key={i}
                    type="button"
                    className={`ch-card ch-${i} ${mineHere ? 'is-picked' : ''} ${reveal && !mineHere && !oppHere ? 'is-off' : ''}`}
                    disabled={phase !== 'ask' || cMine !== null}
                    aria-pressed={mineHere}
                    onClick={() => choose(i)}
                  >
                    {s.img ? <img className="ch-img" src={`event/c-${s.img}.webp`} alt="" /> : <span className="ch-emoji" aria-hidden="true">{s.e}</span>}
                    <b>{s.t}</b>
                    <span className="ch-tags">
                      {mineHere && <i className="is-me">{t('common.you')}</i>}
                      {oppHere && <i>{oppName || '🤖'}</i>}
                    </span>
                  </button>
                );
              })}
              <span className="ch-or" aria-hidden="true">{phase === 'reveal' ? (cRes === 'match' ? '🤝' : cRes === 'differ' ? '✖' : '⏱') : t('ch.or')}</span>
            </div>
            {phase === 'reveal' ? (
              (
              <p className="ch-res">
                {t(cRes === 'match' ? 'ch.match' : cRes === 'differ' ? 'ch.differ' : 'ch.late')}
                <small>{status}</small>
              </p>
            )
            ) : (
              <div className="ev-q-time" aria-hidden="true">
                <span style={{ width: `${Math.min(100, (left / CHOICE_MS) * 100)}%` }} />
              </div>
            )}
          </div>
        )}
      </div>
      {mineSetup && (
        <div className="mn-setup">
          <div className="ev-q-time" aria-hidden="true">
            <span style={{ width: `${Math.min(100, (left / MINE_SETUP_MS) * 100)}%` }} />
          </div>
          <p>{t('mn.setup')}</p>
          <div>
            <button type="button" className="ev2-friend" onClick={() => setMinePick(fillMines(baseOf(HUMAN), []))}>
              🎲 {t('mn.random')}
            </button>
            <button type="button" className="ev-play" disabled={minePick.length < MINES} onClick={() => setMyMines(minePick)}>
              {t('mn.ready')} {minePick.length}/{MINES}
            </button>
          </div>
        </div>
      )}
      {bar('me')}

      <p className={`ev-status ${myTurn ? 'is-you' : ''} ${mineNews ? 'is-boom' : ''}`} role="status">
        {thinking && !mineNews ? t('ev.botThinking') : status}
        {choice && !over && cStat.both > 0 && <span className="ev-plies"> · 🤝 {cStat.same}/{cStat.both}</span>}
        {lim > 0 && !over && <span className="ev-plies"> · {t('ev.pliesLeft', { n: Math.ceil(plyLeft / 2) })}</span>}
      </p>

      {overNode}
    </div>
  );
}
