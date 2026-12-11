import { describe, expect, test } from 'bun:test';
import { botAnswer, FIXED_COUNT, questionDeck, rng } from './quiz.ts';

describe('Savolli shashka questions', () => {
  test('every question: 3 distinct options, the answer index points at one of them', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const next = questionDeck(seed);
      for (let i = 0; i < 80; i++) {
        const q = next();
        expect(q.options.length).toBe(3);
        expect(new Set(q.options).size).toBe(3);
        expect(q.answer).toBeGreaterThanOrEqual(0);
        expect(q.answer).toBeLessThan(3);
        expect(q.q.length).toBeGreaterThan(4);
      }
    }
  });

  test('generated answers are right', () => {
    const next = questionDeck(7);
    for (let i = 0; i < 400; i++) {
      const q = next();
      const m = q.q.match(/^(\d+) ([+−×:]) (\d+) = \?$/);
      if (!m) continue;
      const a = +m[1];
      const b = +m[3];
      const v = m[2] === '+' ? a + b : m[2] === '−' ? a - b : m[2] === '×' ? a * b : a / b;
      expect(q.options[q.answer]).toBe(String(v));
    }
  });

  test('no repeats inside one game', () => {
    const next = questionDeck(3);
    const ids = Array.from({ length: 60 }, () => next().id);
    expect(new Set(ids).size).toBe(60);
    expect(FIXED_COUNT).toBeGreaterThan(50);
  });

  test('the bot is right about as often as its level says, and never instant', () => {
    const next = questionDeck(11);
    const r = rng(5);
    let right = 0;
    for (let i = 0; i < 600; i++) {
      const q = next();
      const a = botAnswer(q, 'medium', r);
      expect(a.ms).toBeGreaterThanOrEqual(2400);
      if (a.pick === q.answer) right++;
    }
    expect(right / 600).toBeGreaterThan(0.6);
    expect(right / 600).toBeLessThan(0.8);
  });
});
