/**
 * "Taqdir G'ildiragi" (Wheel of Fate) — owner, 24 Dec 2026. A player spins after every 3, 5 or 8 moves of his own
 * (white counts white's moves, black black's), at the start of his next turn, and then moves:
 *  double  two moves in a row          king  one of his men (his choice) becomes a king
 *  bomb    one bomb, used instead of a move, hits exactly the chosen piece
 *  gift    the opponent gets one more piece      skip  the turn is lost      lucky  a normal move
 * The phone of the player who spins decides the result and sends it; both phones show the same thing.
 */
import { colorOf, countPieces, legalMoves, type Cell, type Color, type GameState } from '../engine/index.ts';

export type Fate = 'double' | 'king' | 'bomb' | 'gift' | 'skip' | 'lucky';
/** clockwise from the top, with the colours of the owner's tile */
export const FATES: Array<{ id: Fate; e: string; from: string; to: string }> = [
  { id: 'double', e: '⚡', from: '#a855f7', to: '#5b1a9c' },
  { id: 'king', e: '👑', from: '#f7ce4e', to: '#b47a12' },
  { id: 'bomb', e: '💣', from: '#ef4444', to: '#8f1414' },
  { id: 'gift', e: '🎁', from: '#34c759', to: '#0f6b2c' },
  { id: 'skip', e: '😴', from: '#4f7df5', to: '#1b35a5' },
  { id: 'lucky', e: '🍀', from: '#38d3d3', to: '#0f7d86' },
];
/** own moves between two spins: whoever opens the room (or starts a bot game) chooses (owner, 24 Dec 2026) */
export const SPIN_CHOICES = [3, 5, 8] as const;
export const cleanEvery = (v: unknown): number => ((SPIN_CHOICES as readonly number[]).includes(Number(v)) ? Number(v) : 3);
export const SPIN_WAIT_MS = 10_000; // then it spins by itself
export const SPIN_MS = 4200;
export const SPIN_RESULT_MS = 2600;
export const KING_PICK_MS = 15_000;
/** a side can never grow past this */
const MAX_PIECES = 13;

const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
export interface FateRoll {
  id: Fate;
  /** gift: where the new piece appears; otherwise -1 */
  sq: number;
}

/** the state after something other than a move changed it (repetitions counted so far no longer apply) */
const changed = (s: GameState, p: Partial<GameState>): GameState => ({ ...s, ...p, quietPlies: 0, seen: {} });

/** free dark squares on the receiver's own three back rows that still leave the spinner a move */
export function giftSquares(s: GameState, by: Color): number[] {
  const to = other(by);
  if (countPieces(s.board)[to] >= MAX_PIECES) return [];
  const out: number[] = [];
  for (let i = 0; i < 64; i++) {
    const r = Math.floor(i / 8);
    if ((r + (i % 8)) % 2 !== 1 || s.board[i] !== 0 || (to === 'b' ? r > 2 : r < 5)) continue;
    if (legalMoves(applyGift(s, by, i)).length) out.push(i);
  }
  return out;
}
export function applyGift(s: GameState, by: Color, sq: number): GameState {
  const board = s.board.slice() as Cell[];
  board[sq] = (by === 'w' ? -1 : 1) as Cell;
  return changed(s, { board });
}
/** own men that may be crowned */
export const menOf = (s: GameState, c: Color): number[] => s.board.map((v, i) => (colorOf(v) === c && Math.abs(v) === 1 ? i : -1)).filter((i) => i >= 0);
export function applyKing(s: GameState, c: Color, sq: number): GameState {
  const board = s.board.slice() as Cell[];
  board[sq] = (c === 'w' ? 2 : -2) as Cell;
  return changed(s, { board });
}
/** give the turn to `c` (second move of a double, or after a skipped turn) */
export const withTurn = (s: GameState, c: Color): GameState => changed(s, { turn: c });

/** results that make sense in this position (nothing that would do nothing or end the game) */
export function possibleFates(s: GameState, by: Color, hasBomb: boolean): Fate[] {
  return FATES.map((f) => f.id).filter((id) => {
    if (id === 'king') return menOf(s, by).length > 0;
    if (id === 'bomb') return !hasBomb && countPieces(s.board)[other(by)] > 1;
    if (id === 'gift') return giftSquares(s, by).length > 0;
    if (id === 'skip') return legalMoves(withTurn(s, other(by))).length > 0;
    return true;
  });
}
export function rollFate(s: GameState, by: Color, hasBomb: boolean, r: () => number = Math.random): FateRoll {
  const xs = possibleFates(s, by, hasBomb);
  const id = xs[Math.floor(r() * xs.length)];
  if (id !== 'gift') return { id, sq: -1 };
  const free = giftSquares(s, by);
  return { id, sq: free[Math.floor(r() * free.length)] };
}
/** a result from the other phone: anything impossible here counts as a normal move */
export function checkRoll(s: GameState, by: Color, hasBomb: boolean, id: unknown, sq: unknown): FateRoll {
  const ok = possibleFates(s, by, hasBomb).find((x) => x === id);
  if (!ok || (ok === 'gift' && !giftSquares(s, by).includes(Number(sq)))) return { id: 'lucky', sq: -1 };
  return { id: ok, sq: ok === 'gift' ? Number(sq) : -1 };
}
/** the man closest to the last row (the bot's choice, and the choice when time runs out) */
export function bestMan(s: GameState, c: Color): number {
  return menOf(s, c).sort((a, b) => (c === 'w' ? a - b : b - a))[0] ?? -1;
}
