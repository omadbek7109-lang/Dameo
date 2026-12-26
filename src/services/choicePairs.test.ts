import { describe, expect, test } from 'bun:test';
import { ART_COUNT, CHOICE_PAIRS, choiceAt, choiceMoves, choiceOrder, choiceResult, cleanPick } from './choicePairs.ts';

describe('Ikki Tanlov', () => {
  test('pairs: two different things, short enough for a card, no pair twice', () => {
    const seen = new Set<string>();
    for (const [a, b] of CHOICE_PAIRS) {
      expect(a.t).not.toBe(b.t);
      expect(a.e).not.toBe(b.e);
      expect(Math.max(a.t.length, b.t.length)).toBeLessThan(20);
      const key = [a.t, b.t].sort().join('|');
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
    expect(CHOICE_PAIRS.length).toBeGreaterThan(100);
  });
  test('both phones see the same pairs, and nothing repeats before all were shown', () => {
    const a = choiceOrder(12345);
    expect(choiceOrder(12345)).toEqual(a);
    expect(new Set(a).size).toBe(CHOICE_PAIRS.length);
    expect(choiceAt(a, CHOICE_PAIRS.length + 1)).toBe(choiceAt(a, 1));
  });
  test('pictures: every listed pair exists with two pictures, and a game starts with one', () => {
    expect(CHOICE_PAIRS.filter(([a, b]) => a.img && b.img).length).toBe(ART_COUNT);
    expect(ART_COUNT).toBe(32);
    for (const s of [1, 7, 99]) expect(choiceAt(choiceOrder(s), 1)[0].img).toBeTruthy();
  });
  test('who moves', () => {
    expect(choiceResult(0, 0)).toBe('match');
    expect(choiceResult(1, 0)).toBe('differ');
    expect(choiceResult(-1, 0)).toBe('late');
    expect(choiceResult(-1, -1)).toBe('late');
    expect(choiceResult(1, -1)).toBe('free'); // silence of the opponent cannot block the move
    expect(['match', 'free'].every((r) => choiceMoves(r as any))).toBe(true);
    expect(['differ', 'late'].some((r) => choiceMoves(r as any))).toBe(false);
  });
  test('a strange pick from the other phone counts as no pick', () => {
    for (const v of [2, '1', null, undefined, NaN, -5]) expect(cleanPick(v)).toBe(-1);
    expect(cleanPick(1)).toBe(1);
  });
});
