import { describe, expect, test } from 'bun:test';
import { SWAPS_PER_TURN, TRIVIA_Q, triviaAt, triviaOrder } from './triviaQuestions.ts';

describe('Meni qanchalar bilasan? questions', () => {
  test('150 different questions with 4 different answers', () => {
    expect(TRIVIA_Q.length).toBeGreaterThanOrEqual(150);
    expect(new Set(TRIVIA_Q.map((q) => q.q)).size).toBe(TRIVIA_Q.length);
    for (const q of TRIVIA_Q) expect(new Set(q.o).size).toBe(4);
  });
  test('no repeats for 50 turns even when everything is swapped twice', () => {
    for (let seed = 1; seed < 30; seed++) {
      const order = triviaOrder(seed);
      const seen = new Set<string>();
      for (let qn = 1; qn <= 50; qn++) for (let k = 0; k <= SWAPS_PER_TURN; k++) seen.add(triviaAt(order, qn, k).q);
      expect(seen.size).toBe(150);
      expect(triviaAt(order, 400, 2).q.length).toBeGreaterThan(3); // a very long game still has questions
    }
  });
  test('a phone with the older app: only the first 30, in the older order', () => {
    const order = triviaOrder(123, 1);
    expect(order.length).toBe(30);
    for (let qn = 1; qn <= 60; qn++) for (let k = 0; k <= 2; k++) expect(triviaAt(order, qn, k)).toBe(TRIVIA_Q[order[(qn - 1 + k * 11) % 30]]);
  });
});
