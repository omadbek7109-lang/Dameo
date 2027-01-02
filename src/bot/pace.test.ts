import { expect, test } from 'bun:test';
import { initialState } from '../engine/rules.ts';
import { botPause } from './pace.ts';

test('the bot never answers at once and never makes the player wait long', () => {
  const s = initialState();
  const open = Array.from({ length: 300 }, () => botPause(s));
  expect(Math.min(...open)).toBeGreaterThanOrEqual(900);
  const mid = { ...s, history: Array.from({ length: 10 }, () => ({ from: 0, path: [1], captures: [] })) as unknown as typeof s.history };
  const xs = Array.from({ length: 300 }, () => botPause(mid));
  expect(Math.min(...xs)).toBeGreaterThanOrEqual(1200);
  expect(Math.max(...xs)).toBeLessThan(3600);
  expect(new Set(xs).size).toBeGreaterThan(100);
});
test('after a long capture the bot waits until the player has seen it', () => {
  const s = initialState();
  const after = (path: number[]) => botPause({ ...s, history: [{ from: 0, path, captures: [] }] as unknown as typeof s.history }, () => 0.5);
  expect(after([1, 2, 3]) - after([1])).toBe(720);
});
