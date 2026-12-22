/**
 * DAMEO computer opponent.
 *
 *  - easy:   mostly random legal moves, occasionally a 1-ply greedy choice.
 *  - medium: negamax + alpha-beta, depth 3, with a little randomness among
 *            near-equal moves so games differ.
 *  - hard:   iterative-deepening negamax + alpha-beta with a transposition table, move ordering and
 *            a capture-extension, limited by a time budget (default 700 ms). On top of that (Dec 2026):
 *              · an opening book (./book.ts, built offline by scripts/build-book.ts with long searches) for the
 *                first moves, so the bot does not spend its short think on the opening and plays sound lines;
 *              · endgame knowledge: kings on the main diagonal, known draws (1 king v 1, 2 kings v 1, a lone king
 *                holding the main diagonal v 3), 3 kings v 1 off the diagonal as a win, men run for the crown, and a
 *                much deeper search when few pieces are left.
 */
import { applyToBoard, colorOf, isKing, legalMovesFor, positionKey, rc } from '../engine/rules.ts';
import type { Cell, Color, GameState, Move } from '../engine/types.ts';
import { BOOK } from './book.ts';

export type Difficulty = 'easy' | 'medium' | 'hard';
export interface BotOptions {
  timeMs?: number;
  /** injectable RNG for deterministic tests */
  random?: () => number;
  /** use the opening book (hard only; default true) */
  book?: boolean;
}

const MAN = 100;
const KING = 320;
const WIN = 100000;

/** the main diagonal a1–h8 ("bolshak"): squares with row + column = 7 */
const onMainDiagonal = (i: number) => {
  const [r, c] = rc(i);
  return r + c === 7;
};

export function evaluate(board: Cell[], me: Color): number {
  let wMen = 0;
  let bMen = 0;
  let wKings = 0;
  let bKings = 0;
  for (const cell of board) {
    if (cell === 1) wMen++;
    else if (cell === -1) bMen++;
    else if (cell === 2) wKings++;
    else if (cell === -2) bKings++;
  }
  const total = wMen + bMen + wKings + bKings;
  const endgame = total <= 8;
  const sign = me === 'w' ? 1 : -1;

  // ---- kings only: known results of Russian draughts ----
  if (wMen === 0 && bMen === 0) {
    const loneOnDiag = (king: Cell) => board.some((c, i) => c === king && onMainDiagonal(i));
    if (wKings === 1 && bKings === 1) return 0;
    if ((wKings === 2 && bKings === 1) || (wKings === 1 && bKings === 2)) return 0; // 2 kings can't force a lone king
    if (wKings === 3 && bKings === 1) return loneOnDiag(-2) ? 0 : sign * (900 + mainDiagHold(board, 2));
    if (wKings === 1 && bKings === 3) return loneOnDiag(2) ? 0 : -sign * (900 + mainDiagHold(board, -2));
  }

  let score = 0;
  for (let i = 0; i < 64; i++) {
    const cell = board[i];
    if (cell === 0) continue;
    const color = colorOf(cell)!;
    const [r, c] = rc(i);
    let v: number;
    if (isKing(cell)) {
      v = KING;
      // kings like the centre and the main diagonal (in the endgame the main diagonal decides wins and draws)
      v += 6 - (Math.abs(3.5 - r) + Math.abs(3.5 - c));
      if (r + c === 7) v += endgame ? 22 : 6;
    } else {
      const progress = color === 'w' ? 7 - r : r; // 0..7
      v = MAN + progress * (endgame ? 9 : 5); // in the endgame a man runs for the crown
      if (progress === 0 && !endgame) v += 12; // back-row guard (until the endgame)
      if (c >= 2 && c <= 5 && progress >= 2 && progress <= 5) v += 3; // centre
      if (endgame && progress === 6) v += 15; // one step from the crown
    }
    score += color === me ? v : -v;
  }
  // material ahead in the endgame: trading down is good for the side ahead
  if (endgame) {
    const wMat = wMen * MAN + wKings * KING;
    const bMat = bMen * MAN + bKings * KING;
    const lead = me === 'w' ? wMat - bMat : bMat - wMat;
    if (lead >= MAN) score += Math.round(((16 - total) * lead) / 60);
    else if (lead <= -MAN) score -= Math.round(((16 - total) * -lead) / 60);
  }
  return score;
}

/** 3 kings v 1: a small bonus for the strong side holding the main diagonal (keeps the lone king off it) */
function mainDiagHold(board: Cell[], king: Cell): number {
  let n = 0;
  for (let i = 0; i < 64; i++) if (board[i] === king && onMainDiagonal(i)) n++;
  return n * 30;
}

/* ---------------- transposition table (Zobrist hashing) ---------------- */
const ZOB = (() => {
  let s = 0x9e3779b9;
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
  let a = color === 'w' ? ZOB[640] : ZOB[642];
  let b = color === 'w' ? ZOB[641] : ZOB[643];
  for (let i = 0; i < 64; i++) {
    const c = board[i];
    if (c === 0) continue;
    const k = (i * 5 + (c + 2)) * 2;
    a ^= ZOB[k];
    b ^= ZOB[k + 1];
  }
  return (a >>> 0) * 2097152 + (b & 0x1fffff);
}
const moveKey = (m: Move) => m.from * 4096 + m.to * 64 + m.path.length * 8 + Math.min(7, m.captures.length);
interface TTEntry {
  d: number;
  v: number;
  /** 0 exact, 1 lower bound, 2 upper bound */
  f: 0 | 1 | 2;
  m: number;
}
type TT = Map<number, TTEntry>;
const TT_MAX = 300_000;

function orderMoves(moves: Move[], first = -1): Move[] {
  return moves
    .map((m) => ({ m, k: (moveKey(m) === first ? 1000 : 0) + m.captures.length * 10 + (m.promotes ? 8 : 0) }))
    .sort((a, b) => b.k - a.k)
    .map((x) => x.m);
}

class Searcher {
  nodes = 0;
  aborted = false;
  constructor(
    private deadline: number,
    private tt: TT | null = null,
  ) {}

  negamax(board: Cell[], color: Color, depth: number, alpha: number, beta: number, ply: number): number {
    if ((++this.nodes & 1023) === 0 && Date.now() > this.deadline) this.aborted = true;
    if (this.aborted) return 0;
    const moves = legalMovesFor(board, color);
    if (moves.length === 0) return -WIN + ply;
    // extend forced captures so we do not stop in the middle of an exchange
    if (depth <= 0 && !(moves[0].captures.length > 0 && ply < 24)) return evaluate(board, color);
    const tt = this.tt;
    let key = 0;
    let first = -1;
    const alpha0 = alpha;
    if (tt) {
      key = hashOf(board, color);
      const e = tt.get(key);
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
    let best = -Infinity;
    let bestKey = -1;
    for (const m of orderMoves(moves, first)) {
      const next = applyToBoard(board, m);
      const v = -this.negamax(next, color === 'w' ? 'b' : 'w', depth - 1, -beta, -alpha, ply + 1);
      if (this.aborted) return 0;
      if (v > best) {
        best = v;
        bestKey = moveKey(m);
      }
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    if (tt) {
      if (tt.size > TT_MAX) tt.clear();
      tt.set(key, { d: depth, v: best, f: best <= alpha0 ? 2 : best >= beta ? 1 : 0, m: bestKey });
    }
    return best;
  }
}

function scoreRoot(board: Cell[], color: Color, moves: Move[], depth: number, s: Searcher): Array<{ m: Move; v: number }> | null {
  const out: Array<{ m: Move; v: number }> = [];
  let alpha = -Infinity;
  for (const m of moves) {
    const v = -s.negamax(applyToBoard(board, m), color === 'w' ? 'b' : 'w', depth - 1, -Infinity, -alpha + 0, 1);
    if (s.aborted) return null;
    out.push({ m, v });
    if (v > alpha) alpha = v;
  }
  return out;
}

const pieceCount = (board: Cell[]) => board.reduce((n, c) => n + (c === 0 ? 0 : 1), 0);

/**
 * Hard search: every root move with its score, best first (iterative deepening with a shared transposition table).
 * With few pieces left the depth limit is much higher (the tree is small there). Used by the book builder too.
 */
export function rankMoves(board: Cell[], color: Color, timeMs: number): Array<{ m: Move; v: number; depth: number }> {
  const moves = legalMovesFor(board, color);
  if (moves.length <= 1) return moves.map((m) => ({ m, v: 0, depth: 0 }));
  const deadline = Date.now() + timeMs;
  const tt: TT = new Map();
  const maxDepth = pieceCount(board) <= 8 ? 30 : 16;
  let ordered = orderMoves(moves);
  let last: Array<{ m: Move; v: number; depth: number }> = ordered.map((m) => ({ m, v: 0, depth: 0 }));
  for (let depth = 2; depth <= maxDepth; depth++) {
    const s = new Searcher(deadline, tt);
    const scored = scoreRoot(board, color, ordered, depth, s);
    if (!scored) break; // out of time: keep the last completed depth
    scored.sort((a, b) => b.v - a.v);
    last = scored.map((x) => ({ ...x, depth }));
    ordered = scored.map((x) => x.m); // best first on the next iteration
    if (scored[0].v > WIN / 2) break; // forced win found
    if (Date.now() > deadline) break;
  }
  return last;
}

/** book move for this position, if any (moves stored as "from:path" strings, best first) */
export function bookMove(state: GameState, rnd: () => number): Move | null {
  const entry = BOOK[positionKey(state.board, state.turn)];
  if (!entry || entry.length === 0) return null;
  const pick = entry.length > 1 && rnd() < 0.3 ? entry[1 + Math.floor(rnd() * (entry.length - 1))] : entry[0];
  const legal = legalMovesFor(state.board, state.turn);
  return legal.find((m) => `${m.from}:${m.path.join('-')}` === pick) ?? legal.find((m) => `${m.from}:${m.path.join('-')}` === entry[0]) ?? null;
}

export function chooseMove(state: GameState, level: Difficulty, opts: BotOptions = {}): Move | null {
  const rnd = opts.random ?? Math.random;
  const color = state.turn;
  const moves = legalMovesFor(state.board, color);
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];

  if (level === 'easy') {
    if (rnd() < 0.7) return moves[Math.floor(rnd() * moves.length)];
    const s = new Searcher(Infinity);
    const scored = scoreRoot(state.board, color, orderMoves(moves), 1, s)!;
    scored.sort((a, b) => b.v - a.v);
    return scored[0].m;
  }

  if (level === 'medium') {
    const s = new Searcher(Date.now() + (opts.timeMs ?? 600));
    const scored = scoreRoot(state.board, color, orderMoves(moves), 3, s);
    if (!scored) return moves[Math.floor(rnd() * moves.length)];
    const top = Math.max(...scored.map((x) => x.v));
    const near = scored.filter((x) => top - x.v <= 8);
    return near[Math.floor(rnd() * near.length)].m;
  }

  // hard: opening book first, then the search
  if (opts.book !== false) {
    const b = bookMove(state, rnd);
    if (b) return b;
  }
  return rankMoves(state.board, color, opts.timeMs ?? 700)[0].m;
}

/**
 * A human-like opponent for players who are still learning (virtual players, matches.bot_skill): it looks a few moves ahead
 * like a person, prefers sensible moves, but misjudges a little and sometimes overlooks a reply. Never a random move.
 * skill 0 (just learned the rules) … 8 (a solid club player).
 */
export function noviceMove(state: GameState, skill: number, rnd: () => number = Math.random): Move | null {
  const color = state.turn;
  const moves = legalMovesFor(state.board, color);
  if (moves.length <= 1) return moves[0] ?? null;
  const k = Math.max(0, Math.min(8, Math.round(skill)));
  if (rnd() < 0.25 + k * 0.06) {
    const b = bookMove(state, rnd);
    if (b) return b;
  }
  const overlooks = rnd() < (8 - k) * 0.035 + (k === 0 ? 0.15 : 0); // doesn't see the opponent's answer this time
  const depth = overlooks ? 1 : k <= 2 ? 2 : k <= 5 ? 3 : 4;
  const noise = 6 + (8 - k) * 7; // how far a move's value is misjudged (a man = 100)
  const other: Color = color === 'w' ? 'b' : 'w';
  const s = new Searcher(Date.now() + 350);
  let best: Move | null = null;
  let bestV = -Infinity;
  for (const m of orderMoves(moves)) {
    // full window: every move needs its real value, not just a bound
    const v = -s.negamax(applyToBoard(state.board, m), other, depth - 1, -Infinity, Infinity, overlooks ? 24 : 1);
    if (s.aborted) break;
    const felt = v + (rnd() + rnd() + rnd() - 1.5) * 2 * noise;
    if (felt > bestV) {
      bestV = felt;
      best = m;
    }
  }
  return best ?? moves[Math.floor(rnd() * moves.length)];
}

/** Suggest a move for the human (used by the "hint" button). */
export function hintFor(state: GameState): Move | null {
  return chooseMove(state, 'hard', { timeMs: 350 });
}
