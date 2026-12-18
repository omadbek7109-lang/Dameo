import { describe, expect, test } from 'bun:test';
import { commit, countPieces, initialState, legalMoves } from '../engine/rules.ts';
import type { Cell, GameState, Move } from '../engine/types.ts';
import { chooseGiveawayMove, GIVEAWAY_PLIES } from './giveaway.ts';

// bun's test() takes a timeout as 3rd argument (the sandbox type shim does not know it)
const slowTest = test as unknown as (name: string, fn: () => void, timeoutMs: number) => void;
const rng = (s: number) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
type Player = (s: GameState, r: () => number) => Move;
const hard: Player = (s, r) => chooseGiveawayMove(s, 'hard', { maxNodes: 4000, random: r })!;
const medium: Player = (s, r) => chooseGiveawayMove(s, 'medium', { random: r })!;
const easy: Player = (s, r) => chooseGiveawayMove(s, 'easy', { random: r })!;
/** the bot until Dec 2026: one move ahead */
const old: Player = (s, r) =>
  legalMoves(s)
    .map((m) => ({ m, v: Math.max(0, ...legalMoves(commit(s, m)).map((x) => x.captures.length)) * 10 - m.captures.length * 3 + r() * 4 }))
    .sort((a, b) => b.v - a.v)[0].m;

/** +1 = white wins by the giveaway rules */
function play(w: Player, b: Player, seed: number): number {
  const r = rng(seed);
  let s = initialState();
  for (let i = 0; i < 4; i++) s = commit(s, legalMoves(s)[Math.floor(r() * legalMoves(s).length)]);
  while (s.result.status === 'playing' && s.history.length < GIVEAWAY_PLIES) s = commit(s, (s.turn === 'w' ? w : b)(s, r));
  if (s.result.status === 'won') return s.result.winner === 'w' ? -1 : 1;
  const n = countPieces(s.board);
  return Math.sign(n.b - n.w);
}
const score = (a: Player, b: Player, n: number) => {
  let wins = 0;
  for (let i = 0; i < n; i++) if ((i % 2 ? -play(b, a, 77 + i) : play(a, b, 77 + i)) > 0) wins++;
  return wins;
};

describe('Teskari shashka bot', () => {
  slowTest('each level beats the one below, and hard always beats the old bot', () => {
    expect(score(hard, old, 12)).toBe(12);
    expect(score(hard, medium, 20)).toBeGreaterThanOrEqual(13);
    expect(score(medium, easy, 20)).toBeGreaterThanOrEqual(13);
  }, 60_000);
  test('gives its last piece away when it can', () => {
    const board = new Array(64).fill(0) as Cell[];
    board[1 * 8 + 2] = -1; // black man c7 … white waits on row 3: stepping next to it forces the capture
    board[3 * 8 + 2] = 1;
    board[7 * 8 + 0] = 1;
    const s: GameState = { ...initialState(), board, turn: 'b', seen: {} };
    const next = commit(s, chooseGiveawayMove(s, 'hard', { maxNodes: 4000 })!);
    expect(legalMoves(next).length > 0 && legalMoves(next).every((m) => m.captures.length === 1)).toBe(true);
  });
});
