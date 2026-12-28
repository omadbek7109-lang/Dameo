/**
 * "Seyf" — owner, 28 Dec 2026: the first Event game that is not checkers. Both players lock a 4-digit code (any digits,
 * repeats allowed) and take turns guessing the other's; after each guess only two numbers are shown: digits in place, and
 * digits that are in the code but elsewhere. First to open the safe wins; if the player who started opens it, the other one
 * gets one last try (both open → draw). Once per game each, 100 DAMEO Coins each: Lupa (one digit) and
 * "2x yurish" (the opponent misses his next turn).
 *
 * This file has the rules and the match itself (no React). Online there is no server: a code never leaves its owner's phone,
 * his phone answers the guesses. The codes are fixed by a hash at the start and shown at the end, so a wrong answer is found out.
 */
export type Side = 'me' | 'op';
export type SeyfLevel = 'easy' | 'medium' | 'hard';
export interface Guess {
  c: string;
  a: number;
  b: number;
}
/** 45 s: players found 30 too short to compare their guesses (owner, 29 Dec) */
export const TURN_MS = 45_000;
export const SETUP_MS = 60_000;
export const HOLD_MS = 1_700;
/** Lupa and 2x yurish: once per game each, in every game, 100 DAMEO Coins each (owner, 28 Dec) */
export const POWER_PRICE = 100;
export const isCode = (v: unknown): v is string => typeof v === 'string' && /^\d{4}$/.test(v);
export const other = (s: Side): Side => (s === 'me' ? 'op' : 'me');

const ALL = Array.from({ length: 10_000 }, (_, i) => String(i).padStart(4, '0'));
export const randomCode = (r: () => number = Math.random) => ALL[Math.floor(r() * ALL.length)];

/** a = right digit in the right place, b = the digit is in the code but elsewhere (each digit counted as often as it occurs) */
export function score(guess: string, code: string): { a: number; b: number } {
  const left: Record<string, number> = {};
  let a = 0;
  let b = 0;
  for (let i = 0; i < 4; i++) {
    if (guess[i] === code[i]) a++;
    else left[code[i]] = (left[code[i]] ?? 0) + 1;
  }
  for (let i = 0; i < 4; i++)
    if (guess[i] !== code[i] && left[guess[i]] > 0) {
      left[guess[i]]--;
      b++;
    }
  return { a, b };
}

export interface Hint {
  i: number;
  d: string;
}
/** the codes that fit all these answers */
export const fitting = (log: Guess[], hint: Hint | null = null) =>
  ALL.filter(
    (x) =>
      (!hint || x[hint.i] === hint.d) &&
      log.every((g) => {
        const s = score(g.c, x);
        return s.a === g.a && s.b === g.b;
      }),
  );
/** places whose digit the answers do not settle yet: Lupa opens only these, so nobody pays for what he can work out */
export function unknownPlaces(log: Guess[]): number[] {
  const c = fitting(log);
  return [0, 1, 2, 3].filter((i) => c.some((x) => x[i] !== c[0][i]));
}

/** easy remembers only its last two guesses and never uses Lupa or 2x (owner, 28 Dec: a little easier), medium forgets a random one, hard uses all and picks a guess that splits well */
export function botGuess(log: Guess[], level: SeyfLevel, hint: Hint | null, r: () => number = Math.random): string {
  const at = (n: number) => Math.floor(r() * n);
  const skip = at(log.length);
  const known = level === 'easy' ? log.slice(-2) : level === 'medium' && log.length > 1 ? log.filter((_, i) => i !== skip) : log;
  const c = fitting(known, hint).filter((x) => !log.some((g) => g.c === x));
  let best = c[at(c.length)];
  if (level === 'hard' && log.length && c.length > 2) {
    let bestV = Infinity;
    for (let k = 0; k < 40; k++) {
      const x = c[at(c.length)];
      const m: Record<number, number> = {};
      for (let j = 0; j < 150; j++) {
        const s = score(x, c[c.length > 150 ? at(c.length) : j % c.length]);
        m[s.a * 5 + s.b] = (m[s.a * 5 + s.b] ?? 0) + 1;
      }
      const v = Object.values(m).reduce((t, n) => t + n * n, 0);
      if (v < bestV) {
        bestV = v;
        best = x;
      }
    }
  }
  return best;
}

/* ------------------------------------------------ rules ------------------------------------------------ */
export interface SeyfState {
  turn: Side;
  first: Side;
  log: Record<Side, Guess[]>;
  lupa: Record<Side, Hint | null>;
  x2: Record<Side, boolean>;
  /** this side misses its next turn */
  lock: Record<Side, boolean>;
  /** the starter opened the safe; the other side has its last try */
  solved: Side | null;
  result: Side | 'draw' | null;
}
export const newState = (first: Side): SeyfState => ({
  turn: first,
  first,
  log: { me: [], op: [] },
  lupa: { me: null, op: null },
  x2: { me: false, op: false },
  lock: { me: false, op: false },
  solved: null,
  result: null,
});
function pass(s: SeyfState): SeyfState {
  const o = other(s.turn);
  return s.lock[o] ? { ...s, lock: { ...s.lock, [o]: false } } : { ...s, turn: o };
}
export function afterGuess(s: SeyfState, g: Guess): SeyfState {
  const w = s.turn;
  const n: SeyfState = { ...s, log: { ...s.log, [w]: [...s.log[w], g] } };
  if (g.a === 4) {
    if (w === s.first && !s.solved) return { ...n, solved: w, lock: { me: false, op: false }, turn: other(w) };
    return { ...n, result: s.solved ? 'draw' : w };
  }
  return s.solved ? { ...n, result: s.solved } : pass(n);
}
export const afterTimeout = (s: SeyfState): SeyfState => (s.solved ? { ...s, result: s.solved } : pass(s));
export const canX2 = (s: SeyfState, w: Side) => s.turn === w && !s.x2[w] && !s.solved && !s.result;
export const afterX2 = (s: SeyfState): SeyfState => ({ ...s, x2: { ...s.x2, [s.turn]: true }, lock: { ...s.lock, [other(s.turn)]: true } });

/* --------------------------------- a link that loses nothing --------------------------------- */
interface RoomLike {
  send(event: string, payload?: Record<string, unknown>): void;
  on(cb: (event: string, payload: any) => void): () => void;
}
export interface Link {
  send(e: Record<string, unknown>): void;
  close(): void;
}
/** numbered messages over the room's broadcast: in order, once each, sent again until the other phone has them */
export function reliable(room: RoomLike, cb: (e: any) => void, every = 1500): Link {
  const out: Array<{ e: Record<string, unknown>; at: number }> = [];
  const early = new Map<number, unknown>();
  let got = 0;
  const off = room.on((ev, p) => {
    if (ev === 'sy') {
      const k = Number(p.k);
      if (k > got && k < got + 100) early.set(k, p.e);
      while (early.has(got + 1)) {
        const e = early.get(++got);
        early.delete(got);
        cb(e);
      }
    } else if (ev === 'sk') {
      for (let k = Math.max(0, Number(p.got) || 0); k < out.length; k++)
        if (Date.now() - out[k].at >= every) {
          out[k].at = Date.now();
          room.send('sy', { k: k + 1, e: out[k].e });
        }
    }
  });
  const id = setInterval(() => room.send('sk', { got }), every);
  return {
    send(e) {
      out.push({ e, at: Date.now() });
      room.send('sy', { k: out.length, e });
    },
    close() {
      off();
      clearInterval(id);
    },
  };
}

export async function seal(code: string, salt: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${code}:${salt}`));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/* ------------------------------------------------ the match ------------------------------------------------ */
export type SeyfPhase = 'set' | 'wait' | 'play' | 'over';
/** a line for the player: i18n key + parameters */
export interface Msg {
  k: string;
  p?: Record<string, string | number>;
}
export type SeyfSound = 'key' | 'turn' | 'hit' | 'miss' | 'open' | 'win' | 'loss' | 'draw' | 'power';
export interface MatchOpts {
  /** online: the room, and whether I start */
  room?: RoomLike;
  first: Side;
  level?: SeyfLevel;
  /** both codes are locked: takes the tickets (asks the server); false → the game does not start */
  pay(): boolean | Promise<boolean>;
  /** Lupa opened a digit for me / 2x yurish used: takes the coins */
  payPower?(k: 'lupa' | 'x2'): void;
  change(): void;
  sound(s: SeyfSound): void;
  /** tests run faster */
  speed?: number;
}

export class SeyfMatch {
  phase: SeyfPhase = 'set';
  s: SeyfState;
  myCode = '';
  opCode = '';
  input = '';
  msg: Msg = { k: 'sf.set' };
  /** an answer is on screen; nobody moves */
  hold = false;
  deadline = 0;
  /** the opponent left / his phone answered wrongly */
  gone = false;
  cheat = false;
  unpaid = false;
  private salt = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  private opSeal: string | null = null;
  private pending: string | null = null;
  private lupaAsked = false;
  private inbox: any[] = [];
  private link: Link | null = null;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private clock: ReturnType<typeof setTimeout> | undefined;
  private dead = false;

  constructor(private o: MatchOpts) {
    this.s = newState(o.first);
    if (o.room) {
      this.link = reliable(
        o.room,
        (e) => {
          if (this.dead || !e || typeof e !== 'object') return;
          this.inbox.push(e);
          this.pump();
        },
        1500 / (o.speed ?? 1),
      );
      this.offTyping = o.room.on((ev, p) => ev === 'ty' && this.onTyping(p));
      this.setClock(SETUP_MS, () => this.lock(randomCode()));
    }
  }
  get online() {
    return !!this.o.room;
  }
  get myTurn() {
    return this.phase === 'play' && this.s.turn === 'me' && !this.hold && !this.pending;
  }
  destroy() {
    this.dead = true;
    this.stopClock();
    this.timers.forEach(clearTimeout);
    this.link?.close();
    this.offTyping?.();
  }

  private later(ms: number, f: () => void) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      if (!this.dead && this.phase !== 'over') f();
    }, ms / (this.o.speed ?? 1));
    this.timers.add(id);
  }
  private stopClock() {
    clearTimeout(this.clock);
    this.deadline = 0;
  }
  private setClock(ms: number, f?: () => void) {
    this.stopClock();
    const real = ms / (this.o.speed ?? 1);
    this.deadline = Date.now() + real;
    if (f) this.clock = setTimeout(() => !this.dead && f(), real);
  }

  /* ---- the opponent sees my guess digit by digit, as with the bot (owner, 29 Dec). Never the code I lock at the start.
     Not over `reliable`: a lost digit does not matter, each message carries everything typed so far. ---- */
  private keys = 0;
  private seenKeys = 0;
  private opTyping: { n: number; c: string } | null = null;
  private offTyping: (() => void) | undefined;
  private guesses = () => this.s.log.me.length + this.s.log.op.length;
  private typing() {
    if (this.phase === 'play' && this.s.turn === 'me') this.o.room?.send('ty', { n: this.guesses(), k: ++this.keys, c: this.input });
  }
  private onTyping(p: any) {
    if (this.dead || !p || !(Number(p.k) > this.seenKeys) || typeof p.c !== 'string' || !/^\d{0,4}$/.test(p.c)) return;
    this.seenKeys = Number(p.k);
    this.opTyping = { n: Number(p.n), c: p.c }; // (while the last answer is still on my screen it waits for turn())
    if (this.phase !== 'play' || this.s.turn !== 'op' || this.hold || this.opTyping.n !== this.guesses()) return;
    if (p.c.length > this.input.length) this.o.sound('key');
    this.input = p.c;
    this.o.change();
  }

  /* ---- my buttons ---- */
  type(d: string) {
    if (!(this.phase === 'set' || this.myTurn) || this.input.length >= 4) return;
    this.input += d;
    this.typing();
    this.o.sound('key');
    this.o.change();
  }
  erase() {
    if (!(this.phase === 'set' || this.myTurn)) return;
    this.input = this.input.slice(0, -1);
    this.typing();
    this.o.change();
  }
  random() {
    if (this.phase !== 'set') return;
    this.input = randomCode();
    this.o.change();
  }
  ok() {
    if (!isCode(this.input)) return;
    if (this.phase === 'set') return this.lock(this.input);
    if (!this.myTurn) return;
    this.stopClock();
    this.pending = this.input;
    if (this.link) {
      this.msg = { k: 'sf.checking' };
      this.link.send({ t: 'g', c: this.pending });
      this.o.change();
    } else this.answered(score(this.pending, this.opCode));
  }
  canX2() {
    // while Lupa is on its way its coins are not taken yet: wait, so one balance is never spent twice
    return this.myTurn && canX2(this.s, 'me') && !(this.lupaAsked && !this.s.lupa.me);
  }
  useX2() {
    if (!this.canX2()) return;
    this.o.payPower?.('x2');
    this.s = afterX2(this.s);
    this.link?.send({ t: 'x' });
    this.msg = { k: 'sf.x2Me' };
    this.o.sound('power');
    this.o.change();
  }
  canLupa() {
    return this.myTurn && !this.s.lupa.me && !this.lupaAsked;
  }
  lupaUseful() {
    return unknownPlaces(this.s.log.me).length > 0;
  }
  sayLupaUseless() {
    this.msg = { k: 'sf.lupaNoNeed' };
    this.o.change();
  }
  useLupa() {
    if (!this.canLupa()) return;
    const u = unknownPlaces(this.s.log.me);
    if (!u.length) return;
    const i = u[Math.floor(Math.random() * u.length)];
    this.lupaAsked = true;
    if (this.link) this.link.send({ t: 'l', i });
    else this.gotDigit(i, this.opCode[i]);
  }
  private gotDigit(i: number, d: string) {
    if (this.phase !== 'play' || this.s.lupa.me) return;
    this.o.payPower?.('lupa');
    this.s = { ...this.s, lupa: { ...this.s.lupa, me: { i, d } } };
    if (this.myTurn) this.input = '';
    this.typing();
    this.msg = { k: 'sf.lupaMe', p: { n: i + 1, d } };
    this.o.sound('power');
    this.o.change();
  }

  /* ---- start ---- */
  private lock(code: string) {
    if (this.phase !== 'set') return;
    this.stopClock();
    this.myCode = code;
    this.input = '';
    this.phase = 'wait';
    this.msg = { k: 'sf.wait' };
    this.o.sound('hit');
    if (!this.link) {
      this.opCode = randomCode();
      return this.start();
    }
    this.o.change();
    seal(code, this.salt)
      .catch(() => '') // no WebCrypto (not https): play without the check
      .then((h) => {
        if (this.dead) return;
        this.link!.send({ t: 's', h });
        if (this.opSeal !== null) this.start();
        else this.mySent = true;
      });
  }
  private mySent = false;
  private paying = false;
  private start() {
    if (this.phase !== 'wait' || this.paying) return;
    const go = (ok: boolean) => {
      this.paying = false;
      if (this.dead || this.phase !== 'wait') return;
      if (!ok) {
        this.unpaid = true;
        this.o.change();
        return;
      }
      this.phase = 'play';
      this.turn({ k: this.s.turn === 'me' ? 'sf.youStart' : 'sf.oppStarts' });
    };
    const r = this.o.pay();
    if (typeof r === 'boolean') return go(r);
    this.paying = true; // his first messages wait in the inbox meanwhile
    void r.then(go);
  }

  /** tickets were bought meanwhile */
  retryPay() {
    this.unpaid = false;
    this.start();
  }

  /* ---- turns ---- */
  private turn(msg: Msg) {
    this.hold = false;
    this.input = '';
    this.pending = null;
    this.msg = msg;
    if (this.s.turn === 'me') {
      this.o.sound('turn');
      this.setClock(TURN_MS, () => this.myTimeout());
    } else {
      if (this.opTyping?.n === this.guesses()) this.input = this.opTyping.c;
      this.setClock(TURN_MS);
      if (!this.link) this.later(1500 + Math.random() * 1800, () => this.bot());
    }
    this.o.change();
    this.pump();
  }
  private myTimeout() {
    if (!this.myTurn) return;
    this.link?.send({ t: 't' });
    this.timeout();
  }
  private timeout() {
    const was = this.s.turn;
    const n = afterTimeout(this.s);
    this.s = n;
    if (n.result) return this.finish();
    this.turn(n.turn === was ? { k: was === 'me' ? 'sf.again' : 'sf.oppAgain' } : { k: was === 'me' ? 'sf.timeMe' : 'sf.timeOpp' });
  }
  private answered(r: { a: number; b: number }) {
    const c = this.pending ?? '';
    const w = this.s.turn;
    const n = afterGuess(this.s, { c, ...r });
    this.stopClock();
    this.pending = null;
    this.hold = true;
    this.input = c;
    this.s = { ...this.s, log: n.log };
    this.msg = { k: w === 'me' ? 'sf.resMe' : 'sf.resOpp', p: { c, a: r.a, b: r.b } };
    this.o.sound(r.a === 4 ? 'open' : r.a + r.b ? 'hit' : 'miss');
    this.o.change();
    this.later(HOLD_MS, () => {
      this.s = { ...n, lupa: this.s.lupa };
      if (n.result) return this.finish();
      if (n.solved) return this.turn({ k: n.solved === 'me' ? 'sf.lastOpp' : 'sf.lastMe' });
      this.turn({ k: n.turn === w ? (w === 'me' ? 'sf.again' : 'sf.oppAgain') : n.turn === 'me' ? 'sf.yourTurn' : 'sf.oppTurn' });
    });
  }
  private finish() {
    this.stopClock();
    this.phase = 'over';
    this.hold = false;
    this.input = '';
    this.link?.send({ t: 'v', c: this.myCode, s: this.salt });
    this.o.sound(this.s.result === 'me' ? 'win' : this.s.result === 'draw' ? 'draw' : 'loss');
    this.o.change();
    this.pump();
  }
  /** the opponent left before the end */
  left() {
    if (this.phase === 'over' || this.dead) return;
    this.gone = true;
    this.stopClock();
    this.phase = 'over';
    this.hold = false;
    this.s = { ...this.s, result: 'me' };
    this.o.sound('win');
    this.o.change();
  }

  /* ---- messages of the other phone, one by one, never while an answer is on screen ---- */
  private pump() {
    while (this.inbox.length && !this.dead) {
      const e = this.inbox[0];
      const his = this.phase === 'play' && this.s.turn === 'op' && !this.hold;
      if (e.t === 's') {
        this.inbox.shift();
        if (this.opSeal !== null) continue;
        this.opSeal = typeof e.h === 'string' ? e.h : '';
        if (this.mySent) this.start();
      } else if (e.t === 'v') {
        if (this.phase !== 'over') return;
        this.inbox.shift();
        if (isCode(e.c)) void this.check(e.c, String(e.s));
      } else if (this.phase === 'over') this.inbox.shift();
      else if (e.t === 'd') {
        if (this.hold) return;
        this.inbox.shift();
        if (this.lupaAsked && [0, 1, 2, 3].includes(e.i) && /^\d$/.test(String(e.d))) this.gotDigit(e.i, String(e.d));
      } else if (e.t === 'r') {
        if (!this.pending || this.s.turn !== 'me' || this.hold) return;
        this.inbox.shift();
        const a = Number(e.a);
        const b = Number(e.b);
        if (a >= 0 && b >= 0 && a + b <= 4) this.answered({ a, b });
      } else if (!his) return;
      else {
        this.inbox.shift();
        if (e.t === 'g' && isCode(e.c)) {
          const r = score(e.c, this.myCode);
          this.link?.send({ t: 'r', ...r });
          this.pending = e.c;
          this.answered(r);
        } else if (e.t === 't') this.timeout();
        else if (e.t === 'x' && canX2(this.s, 'op')) {
          this.s = afterX2(this.s);
          this.msg = { k: 'sf.x2Opp' };
          this.o.sound('power');
          this.o.change();
        } else if (e.t === 'l' && !this.s.lupa.op && [0, 1, 2, 3].includes(e.i)) {
          const d = this.myCode[e.i];
          this.s = { ...this.s, lupa: { ...this.s.lupa, op: { i: e.i, d } } };
          this.link?.send({ t: 'd', i: e.i, d });
          this.msg = { k: 'sf.lupaOpp' };
          this.o.sound('power');
          this.o.change();
        }
      }
    }
  }
  /** his code is open now: was it the locked one, and were all his answers right? */
  private async check(code: string, salt: string) {
    this.opCode = code;
    const h = this.opSeal ? await seal(code, salt).catch(() => this.opSeal) : this.opSeal;
    const l = this.s.lupa.me;
    const honest =
      h === this.opSeal &&
      (!l || code[l.i] === l.d) &&
      this.s.log.me.every((g) => {
        const r = score(g.c, code);
        return r.a === g.a && r.b === g.b;
      });
    if (!honest && !this.gone) {
      this.cheat = true;
      this.s = { ...this.s, result: 'me' };
    }
    if (!this.dead) this.o.change();
  }

  /* ---- bot ---- */
  private bot() {
    const lvl = this.o.level ?? 'medium';
    const G = this.s.log.op;
    const powers = lvl !== 'easy';
    if (powers && !this.s.lupa.op && G.length >= (lvl === 'hard' ? 3 : 5)) {
      const i = Math.floor(Math.random() * 4);
      this.s = { ...this.s, lupa: { ...this.s.lupa, op: { i, d: this.myCode[i] } } };
      this.msg = { k: 'sf.lupaOpp' };
      this.o.sound('power');
      this.o.change();
      return this.later(1900, () => this.bot());
    }
    if (powers && canX2(this.s, 'op') && G.length >= 2 && Math.random() < 0.3) {
      this.s = afterX2(this.s);
      this.msg = { k: 'sf.x2Opp' };
      this.o.sound('power');
      this.o.change();
      return this.later(1900, () => this.bot());
    }
    const c = botGuess(G, lvl, this.s.lupa.op);
    const press = (n: number) => {
      if (n > 4) {
        this.pending = c;
        return this.answered(score(c, this.myCode));
      }
      this.input = c.slice(0, n);
      this.o.sound('key');
      this.o.change();
      this.later(n === 4 ? 500 : 350 + Math.random() * 400, () => press(n + 1));
    };
    press(1);
  }
}
