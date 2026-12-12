import { describe, expect, test } from 'bun:test';
import { initialBoard, type Cell } from '../engine/index.ts';
import { bombLanding, fogMask } from './EventGame.tsx';

describe('Event modes', () => {
  test('fog: own side clear, far enemy rows hidden at the start', () => {
    const f = fogMask(initialBoard(), 'w');
    // white starts on rows 5–7 → rows 3..7 are clear, rows 0..2 (black) are hidden
    for (let i = 0; i < 64; i++) {
      const r = Math.floor(i / 8);
      expect(f[i]).toBe(r < 3);
    }
  });
  test('fog: an enemy piece next to mine is visible', () => {
    const b = new Array(64).fill(0) as Cell[];
    b[4 * 8 + 3] = 1; // white at r4 c3
    b[2 * 8 + 1] = -1; // black two steps away
    b[0 * 8 + 1] = -1; // black four steps away
    const f = fogMask(b, 'w');
    expect(f[2 * 8 + 1]).toBe(false);
    expect(f[0 * 8 + 1]).toBe(true);
  });
  test('bomb: always hits exactly the picked piece', () => {
    for (const roll of [0, 0.05, 0.1, 0.5, 0.99]) for (const pick of [0, 0.5, 0.99]) expect(bombLanding(27, roll, pick)).toBe(27);
    expect(bombLanding(7, 0, 0)).toBe(7);
  });
});
