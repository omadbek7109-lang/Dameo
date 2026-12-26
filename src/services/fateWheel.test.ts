import { describe, expect, test } from 'bun:test';
import { countPieces, initialState, legalMoves, type Cell } from '../engine/index.ts';
import { applyGift, applyKing, bestMan, checkRoll, cleanEvery, FATES, giftSquares, menOf, possibleFates, rollFate, withTurn } from './fateWheel.ts';

const at = (m: Record<number, number>, turn: 'w' | 'b' = 'w') => {
  const board = new Array(64).fill(0) as Cell[];
  for (const k in m) board[+k] = m[k] as Cell;
  return { ...initialState(), board, turn };
};
describe("Taqdir G'ildiragi", () => {
  test('at the start: a gift has no free square on the full back rows', () => {
    expect(giftSquares(initialState(), 'w')).toEqual([]);
    expect(possibleFates(initialState(), 'w', false)).toEqual(['double', 'king', 'bomb', 'skip', 'lucky']);
  });
  test('gift: one more piece for the opponent, on his side, and the spinner can still move', () => {
    const s = at({ 40: 1, 1: -1 });
    const sq = giftSquares(s, 'w');
    expect(sq.length).toBe(11);
    for (const q of sq) {
      const n = applyGift(s, 'w', q);
      expect(countPieces(n.board)).toEqual({ ...countPieces(s.board), b: 2 });
      expect(legalMoves(n).length).toBeGreaterThan(0);
    }
  });
  test('king and turn changes', () => {
    const s = at({ 40: 1, 26: 1, 1: -1 });
    expect(bestMan(s, 'w')).toBe(26);
    expect(applyKing(s, 'w', 26).board[26]).toBe(2);
    expect(menOf(applyKing(s, 'w', 26), 'w')).toEqual([40]);
    expect(withTurn(s, 'b').turn).toBe('b');
    expect(applyKing(at({ 1: -1, 40: 1 }, 'b'), 'b', 1).board[1]).toBe(-2);
  });
  test('no king without men, no second bomb, no bomb on the last piece', () => {
    const s = at({ 40: 2, 1: -1 });
    expect(possibleFates(s, 'w', false)).not.toContain('king');
    expect(possibleFates(s, 'w', false)).not.toContain('bomb');
    expect(possibleFates(at({ 40: 1, 1: -1, 3: -1 }), 'w', true)).not.toContain('bomb');
  });
  test('impossible results from the other phone become a normal move', () => {
    const s = at({ 40: 1, 1: -1 });
    expect(checkRoll(s, 'w', false, 'gift', 40)).toEqual({ id: 'lucky', sq: -1 });
    expect(checkRoll(s, 'w', false, 'hack', 3)).toEqual({ id: 'lucky', sq: -1 });
    expect(checkRoll(s, 'w', false, 'gift', 3)).toEqual({ id: 'gift', sq: 3 });
  });
  test('3, 5 or 8 moves; anything else is 3', () => {
    expect([3, 5, 8, '5', '8'].map(cleanEvery)).toEqual([3, 5, 8, 5, 8]);
    expect([undefined, null, 0, 4, 'x'].map(cleanEvery)).toEqual([3, 3, 3, 3, 3]);
  });
  test('all six come up about equally often', () => {
    const s = at({ 40: 1, 42: 1, 1: -1, 3: -1 });
    const n: Record<string, number> = {};
    for (let i = 0; i < 6000; i++) n[rollFate(s, 'w', false).id] = (n[rollFate(s, 'w', false).id] ?? 0) + 1;
    for (const f of FATES) expect(n[f.id]).toBeGreaterThan(800);
  });
});
