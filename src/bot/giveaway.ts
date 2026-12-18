/**
 * Bot for "Teskari shashka" (giveaway checkers): the side that has no move — no pieces left, or blocked — WINS, and after
 * 80 plies (or on a draw by repetition) the side with fewer pieces wins. Captures are mandatory, so the game is about
 * forcing the opponent to take: it needs a real search. (Until Dec 2026 the bot looked one move ahead at every level.)
 *
 *  - easy:   2 plies, every fourth move random
 *  - medium: 3 plies, a little randomness among near-equal moves
 *  - hard:   iterative deepening + alpha-beta + transposition table within a time budget, captures never cut in the middle
 */
import { applyToBoard, legalMovesFor } from '../engine/rules.ts';
import type { Cell, Color, GameState, Move } from '../engine/types.ts';
import type { Difficulty } from './ai.ts';

export const GIVEAWAY_PLIES = 80;
const WIN = 100_000;
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

export interface GiveawayWeights {
  man: number;
  king: number;
  /** per legal move of the side to move */
  mob: number;
  /** per row a man has advanced */
  adv: number;
}
/** found by self-play (240 games each, 19 Dec 2026): freedom of movement is worth a lot (≈ 64% against mob 0), king value and advancement nothing */
export const WEIGHTS: GiveawayWeights = { man: 100, king: 100, mob: 8, adv: 0 };

export interface GiveawayOptions {
  timeMs?: number;
  /** stop after this many positions instead of by the clock (tests: the same result on any machine) */
  maxNodes?: number;
  random?: () => number;
  weights?: GiveawayWeights;
}

/** > 0 = good for `me`, i.e. I have less left than the opponent */
function evaluate(board: Cell[], me: Color, mobility: number, w: GiveawayWeights): number {
  let s = 0; // black's burden minus white's
  for (let i = 0; i < 64; i++) {
    const c = board[i];
    if (c === 0) continue;
    if (c === 1) s -= w.man + w.adv * (7 - (i >> 3));
    else if (c === -1) s += w.man + w.adv * (i >> 3);
    else if (c === 2) s -= w.king;
    else s += w.king;
  }
  return (me === 'w' ? s : -s) + w.mob * mobility;
}

const count = (board: Cell[], me: Color) => {
  let mine = 0;
  let his = 0;
  for (let i = 0; i < 64; i++) {
    const c = board[i];
    if (c !== 0) (c > 0 === (me === 'w') ? mine++ : his++);
  }
  return { mine, his };
};

/* position hash: two 32-bit halves → one safe integer */
const Z = (() => {
  let s = 0x2545f491;
  const t = new Uint32Array(64 * 5 * 2 + 4);
  for (let i = 0; i < t.length; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    t[i] = s >>> 0;
  }
  return t;
})();
function hashOf(board: Cell[], color: Color): number {
  let a = Z[color === 'w' ? 640 : 642];
  let b = Z[color === 'w' ? 641 : 643];
  for (let i = 0; i < 64; i++) {
    const c = board[i];
    if (c === 0) continue;
    const k = (i * 5 + c + 2) * 2;
    a ^= Z[k];
    b ^= Z[k + 1];
  }
  return (a >>> 0) * 2097152 + (b & 0x1fffff);
}
const keyOf = (m: Move) => m.from * 4096 + m.to * 64 + m.path.length * 8 + Math.min(7, m.captures.length);

interface Entry {
  d: number;
  v: number;
  f: 0 | 1 | 2; // exact, lower, upper bound
  m: number;
}

class Search {
  nodes = 0;
  aborted = false;
  tt = new Map<number, Entry>();
  constructor(
    private deadline: number,
    private maxNodes: number,
    /** plies left until the game is stopped and counted */
    private left: number,
    private w: GiveawayWeights,
  ) {}

  run(board: Cell[], color: Color, depth: number, alpha: number, beta: number, ply: number): number {
    if (++this.nodes > this.maxNodes || ((this.nodes & 255) === 0 && Date.now() > this.deadline)) this.aborted = true;
    if (this.aborted) return 0;
    const moves = legalMovesFor(board, color);
    if (moves.length === 0) return WIN - ply; // nothing to move: I have won
    if (ply >= this.left) {
      const n = count(board, color);
      return n.mine === n.his ? 0 : n.mine < n.his ? WIN - ply : ply - WIN;
    }
    const forced = moves[0].captures.length > 0;
    if (depth <= 0 && !(forced && ply < 40)) return evaluate(board, color, moves.length, this.w);
    // the count at the end depends on the plies left: close to it, results must not be shared between different plies
    const useTT = ply + depth < this.left;
    let key = 0;
    let first = -1;
    const alpha0 = alpha;
    if (useTT) {
      key = hashOf(board, color);
      const e = this.tt.get(key);
      if (e) {
        first = e.m;
        if (e.d >= depth && Math.abs(e.v) < WIN / 2) {
          if (e.f === 0) return e.v;
          if (e.f === 1 && e.v > alpha) alpha = e.v;
          else if (e.f === 2 && e.v < beta) beta = e.v;
          if (alpha >= beta) return e.v;
        }
      }
    }
    if (first >= 0 && moves.length > 1) {
      const i = moves.findIndex((m) => keyOf(m) === first);
      if (i > 0) [moves[0], moves[i]] = [moves[i], moves[0]];
    }
    // a single forced move costs no depth: long chains of forced captures are exactly what decides this game
    const nd = moves.length === 1 && ply < 40 ? depth : depth - 1;
    let best = -Infinity;
    let bestKey = -1;
    for (const m of moves) {
      const v = -this.run(applyToBoard(board, m), other(color), nd, -beta, -alpha, ply + 1);
      if (this.aborted) return 0;
      if (v > best) {
        best = v;
        bestKey = keyOf(m);
      }
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    if (useTT) {
      if (this.tt.size > 400_000) this.tt.clear();
      this.tt.set(key, { d: depth, v: best, f: best <= alpha0 ? 2 : best >= beta ? 1 : 0, m: bestKey });
    }
    return best;
  }

  /** every root move with its exact score (or at most `margin` below the best: enough to pick among near-equals) */
  root(board: Cell[], color: Color, moves: Move[], depth: number, margin: number): Array<{ m: Move; v: number }> | null {
    const out: Array<{ m: Move; v: number }> = [];
    let best = -Infinity;
    for (const m of moves) {
      const v = -this.run(applyToBoard(board, m), other(color), depth - 1, -Infinity, -(best - margin), 1);
      if (this.aborted) return null;
      out.push({ m, v });
      if (v > best) best = v;
    }
    return out.sort((a, b) => b.v - a.v);
  }
}

/** depth reached by the last hard search (tests, tuning) */
export const lastSearch = { depth: 0, nodes: 0, value: 0 };

export function chooseGiveawayMove(s: GameState, level: Difficulty, o: GiveawayOptions = {}): Move | null {
  const rnd = o.random ?? Math.random;
  const w = o.weights ?? WEIGHTS;
  const moves = legalMovesFor(s.board, s.turn);
  if (moves.length <= 1) return moves[0] ?? null;
  const left = Math.max(1, GIVEAWAY_PLIES - s.history.length);
  const near = (r: Array<{ m: Move; v: number }>, margin: number) => {
    const c = r.filter((x) => r[0].v - x.v <= margin);
    return c[Math.floor(rnd() * c.length)].m;
  };
  if (level === 'easy') {
    if (rnd() < 0.25) return moves[Math.floor(rnd() * moves.length)];
    return near(new Search(Infinity, Infinity, left, w).root(s.board, s.turn, moves, 2, 20)!, 20);
  }
  if (level === 'medium') {
    const r = new Search(Date.now() + 1000, o.maxNodes ?? Infinity, left, w).root(s.board, s.turn, moves, 3, 12);
    return r ? near(r, 12) : moves[0];
  }
  const search = new Search(o.maxNodes ? Infinity : Date.now() + (o.timeMs ?? 1100), o.maxNodes ?? Infinity, left, w);
  const opening = s.history.length < 8; // not the same game every time
  let done = moves.map((m) => ({ m, v: 0 }));
  for (let depth = 2; depth <= 60; depth++) {
    const r = search.root(s.board, s.turn, done.map((x) => x.m), depth, opening ? 8 : 0);
    if (!r) break;
    done = r;
    Object.assign(lastSearch, { depth, nodes: search.nodes, value: r[0].v });
    if (Math.abs(r[0].v) > WIN / 2 && (r[0].v > 0 || depth > 12)) break; // decided
  }
  return opening && Math.abs(done[0].v) < WIN / 2 ? near(done, 8) : done[0].m;
}
