import { describe, expect, test } from 'bun:test';
import { applyGame, counts, gateProgress, legendTag, newLegend, pointsFor, settle, TIERS, TOTAL_PO, type CountedGame, type PrestigeState } from './prestige.ts';

const T0 = Date.UTC(2026, 11, 8, 10);
const DAY = 86_400_000;
const g = (over: Partial<CountedGame> = {}): CountedGame => ({ result: 'win', vsHuman: true, moves: 40, opponentId: 'o1', opponentRank: 120, pairGamesToday: 1, ts: T0, ...over });

describe('prestige rules', () => {
  test('six levels, 20 500 PO in total', () => {
    expect(TIERS.map((t) => t.need)).toEqual([500, 1000, 2000, 3500, 5500, 8000]);
    expect(TOTAL_PO).toBe(20_500);
  });

  test('which games count', () => {
    expect(counts(g())).toBe(true);
    expect(counts(g({ vsHuman: false }))).toBe(false); // bots, virtual players
    expect(counts(g({ moves: 11 }))).toBe(false);
    expect(counts(g({ moves: 12 }))).toBe(true);
    expect(counts(g({ pairGamesToday: 5 }))).toBe(true);
    expect(counts(g({ pairGamesToday: 6 }))).toBe(false);
  });

  test('points: win 2, win over top-30 4, loss −1 (−2 from level IV on), draw 0', () => {
    expect(pointsFor(g(), 0)).toBe(2);
    expect(pointsFor(g({ opponentRank: 30 }), 0)).toBe(4);
    expect(pointsFor(g({ opponentRank: 31 }), 0)).toBe(2);
    expect(pointsFor(g({ result: 'loss' }), 3)).toBe(-1);
    expect(pointsFor(g({ result: 'loss' }), 4)).toBe(-2);
    expect(pointsFor(g({ result: 'draw' }), 5)).toBe(0);
    expect(pointsFor(g({ moves: 5 }), 0)).toBe(0);
  });

  test('a loss never goes below 0 and never drops a level', () => {
    const s: PrestigeState = { ...newLegend(1, T0), level: 2, points: 1 };
    const r = applyGame(s, g({ result: 'loss' }));
    expect(r.state.level).toBe(2);
    expect(r.state.points).toBe(0);
    expect(r.delta).toBe(-1);
    const r2 = applyGame(r.state, g({ result: 'loss' }));
    expect(r2.state.points).toBe(0);
    expect(r2.delta).toBe(0);
  });

  test('Titan: 500 PO, no extra condition', () => {
    let s = { ...newLegend(1, T0), points: 498 };
    const r = applyGame(s, g());
    expect(r.promotedTo).toBe(1);
    expect(r.state.level).toBe(1);
    expect(r.state.points).toBe(0);
    s = r.state;
    expect(gateProgress(s, TIERS[1].gate, T0)).toEqual({ gate: 'streak10', done: false, have: 1, want: 10 });
  });

  test('Imperator waits for a 10-win streak even with enough PO', () => {
    let s: PrestigeState = { ...newLegend(1, T0), level: 1, points: 1_200, curStreak: 0, bestStreak: 4 };
    s = settle(s, T0);
    expect(s.level).toBe(1); // PO is there, the streak is not
    for (let i = 0; i < 9; i++) s = applyGame(s, g({ opponentId: `o${i}` })).state;
    expect(s.level).toBe(1);
    const r = applyGame(s, g({ opponentId: 'o9' }));
    expect(r.promotedTo).toBe(2);
    expect(r.state.points).toBe(1_200 + 20 - 1_000);
  });

  test('a loss or a draw breaks the streak; uncounted games do not', () => {
    let s = newLegend(1, T0);
    s = applyGame(s, g()).state;
    s = applyGame(s, g({ vsHuman: false, result: 'loss' })).state;
    s = applyGame(s, g()).state;
    expect(s.curStreak).toBe(2);
    s = applyGame(s, g({ result: 'draw' })).state;
    expect(s.curStreak).toBe(0);
    expect(s.bestStreak).toBe(2);
  });

  test('Abadiy: three different top-10 players beaten', () => {
    let s: PrestigeState = { ...newLegend(1, T0), level: 2, points: 2_000 };
    s = applyGame(s, g({ opponentRank: 3, opponentId: 'a' })).state;
    s = applyGame(s, g({ opponentRank: 3, opponentId: 'a' })).state; // same player again
    s = applyGame(s, g({ opponentRank: 9, opponentId: 'b' })).state;
    expect(s.level).toBe(2);
    expect(s.top10Beaten).toEqual(['a', 'b']);
    const r = applyGame(s, g({ opponentRank: 10, opponentId: 'c' }));
    expect(r.promotedTo).toBe(3);
  });

  test('Samoviy: 20 active days within 30', () => {
    let s: PrestigeState = { ...newLegend(1, T0), level: 3, points: 3_500 };
    for (let d = 0; d < 19; d++) s = applyGame(s, g({ result: 'draw', ts: T0 + d * DAY })).state;
    expect(s.level).toBe(3);
    expect(gateProgress(s, 'active20of30', T0 + 18 * DAY).have).toBe(19);
    const r = applyGame(s, g({ result: 'draw', ts: T0 + 19 * DAY }));
    expect(r.promotedTo).toBe(4);
    // days older than 30 stop counting
    expect(gateProgress(r.state, 'active20of30', T0 + 60 * DAY).have).toBe(0);
  });

  test('Mutlaq needs a season Top-3 finish; the top level earns nothing more', () => {
    let s: PrestigeState = { ...newLegend(1, T0), level: 5, points: 8_000 };
    s = settle(s, T0);
    expect(s.level).toBe(5);
    s = settle({ ...s, seasonTop3: true }, T0);
    expect(s.level).toBe(6);
    expect(s.points).toBe(0);
    const r = applyGame(s, g({ opponentRank: 1 }));
    expect(r.delta).toBe(0);
    expect(r.state.level).toBe(6);
  });

  test('legend tag', () => {
    expect(legendTag(1)).toBe('#001');
    expect(legendTag(42)).toBe('#042');
    expect(legendTag(1234)).toBe('#1234');
  });
});
