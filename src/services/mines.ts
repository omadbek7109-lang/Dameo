/**
 * "Sirli mina" — owner, 24 Dec 2026 (second version the same day: mines lie on squares, not on pieces). Before the game each
 * player secretly marks 3 dark squares of his own base (his three back rows). An enemy piece that stops on one of them or
 * passes over it (a king sliding, any piece jumping) explodes and that mine is used up; own pieces are safe. A piece standing
 * diagonally next to an enemy mine (a king: with one on an open diagonal) gets a warning sign: near, but not where.
 */
import { countPieces, legalMoves, type Cell, type Color, type GameState } from '../engine/index.ts';

export const MINES = 3;
export const MINE_SETUP_MS = 30_000;

/** the dark squares of a side's three back rows */
export const baseOf = (c: Color): number[] =>
  Array.from({ length: 64 }, (_, i) => i).filter((i) => (Math.floor(i / 8) + (i % 8)) % 2 === 1 && (c === 'w' ? i >= 40 : i < 24));

/** the first of these mines that a move touches: every square it passes over or stops on, the captured pieces' squares too; -1 = none */
export function mineOnPath(from: number, path: number[], mines: number[]): number {
  let at = from;
  for (const to of path) {
    const dr = Math.sign((to >> 3) - (at >> 3));
    const dc = Math.sign((to % 8) - (at % 8));
    while (at !== to) {
      at += dr * 8 + dc;
      if (mines.includes(at)) return at;
    }
  }
  return -1;
}

/** pieces of `c` that a mine is near to: diagonally next to a man, on a king's diagonals up to his own piece */
export function nearMines(board: Cell[], c: Color, mines: number[]): number[] {
  const own = (i: number) => (c === 'w' ? board[i] > 0 : board[i] < 0);
  return board
    .map((_, i) => i)
    .filter((i) => {
      if (!own(i)) return false;
      const reach = Math.abs(board[i]) === 2 ? 7 : 1;
      return [[-1, -1], [-1, 1], [1, -1], [1, 1]].some(([dr, dc]) => {
        for (let k = 1; k <= reach; k++) {
          const y = (i >> 3) + dr * k;
          const x = (i % 8) + dc * k;
          if (y < 0 || y > 7 || x < 0 || x > 7 || own(y * 8 + x)) return false;
          if (mines.includes(y * 8 + x)) return true;
        }
        return false;
      });
    });
}

/** fills a choice up to 3 with random squares of the base */
export function fillMines(own: number[], picked: number[], r: () => number = Math.random): number[] {
  const out = picked.filter((x, i) => own.includes(x) && picked.indexOf(x) === i).slice(0, MINES);
  const rest = own.filter((x) => !out.includes(x));
  while (out.length < MINES && rest.length) out.push(rest.splice(Math.floor(r() * rest.length), 1)[0]);
  return out;
}
/** mines that came from the other phone: exactly 3 different squares of his base, or null */
export function cleanMines(own: number[], v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length !== MINES) return null;
  const xs = v.map(Number);
  return new Set(xs).size === MINES && xs.every((x) => own.includes(x)) ? xs : null;
}

/**
 * `s` is the state after the move of `by`, whose piece ended on `sq` and touched an enemy mine on its way: that piece is gone.
 * Taking the last enemy piece still wins the game, even if the move touched a mine.
 */
export function explode(s: GameState, sq: number, by: Color): GameState {
  const foe: Color = by === 'w' ? 'b' : 'w';
  const board = s.board.slice() as Cell[];
  board[sq] = 0;
  const n = countPieces(board);
  if (n[foe] === 0) return s.result.status === 'won' ? s : { ...s, result: { status: 'won', winner: by, reason: 'no-moves' } };
  const next: GameState = { ...s, board, turn: foe, quietPlies: 0, seen: {}, result: { status: 'playing' } };
  if (n[by] === 0) return { ...next, result: { status: 'won', winner: foe, reason: 'no-moves' } };
  if (!legalMoves(next).length) return { ...next, result: { status: 'won', winner: by, reason: 'no-moves' } };
  return next;
}
