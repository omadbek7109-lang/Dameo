import { describe, expect, test } from 'bun:test';
import { recapSeason, storyStats, titleOf, winPct, type YearRecap } from './yearRecap.ts';

const base: YearRecap = { name: 'A', rating: 1200, legend: false, games: 30, wins: 12, losses: 16, draws: 2, moves: 700, minutes: 150, days: 9, opponents: 12, part: 'day', streak: 2, peak: 1240, better: 40, rival: null };
const r = (p: Partial<YearRecap>) => ({ ...base, ...p });

describe('2026-yil yakuni', () => {
  test('dates: 31 December 00:00 – 10 January, Tashkent', () => {
    expect(recapSeason(Date.parse('2026-12-30T23:59:00+05:00'))).toBe(false);
    expect(recapSeason(Date.parse('2026-12-31T00:00:00+05:00'))).toBe(true);
    expect(recapSeason(Date.parse('2027-01-10T23:59:00+05:00'))).toBe(true);
    expect(recapSeason(Date.parse('2027-01-11T00:00:00+05:00'))).toBe(false);
  });
  test('titles', () => {
    expect(titleOf(r({ legend: true, streak: 20 }))).toBe('legend');
    expect(titleOf(r({ streak: 10 }))).toBe('streak');
    expect(titleOf(r({ games: 4, part: 'night' }))).toBe('new');
    expect(titleOf(r({ wins: 21 }))).toBe('master');
    expect(titleOf(r({ games: 400, wins: 200 }))).toBe('tireless');
    expect(titleOf(r({ part: 'night' }))).toBe('night');
    expect(titleOf(r({ wins: 16 }))).toBe('calm');
    expect(titleOf(r({}))).toBe('iron');
  });
  test('the picture never shows a weak win rate', () => {
    expect(storyStats(r({})).map((s) => s.key)).toEqual(['peak', 'wins', 'hours']);
    expect(storyStats(r({ wins: 20, streak: 6 })).map((s) => s.key)).toEqual(['pct', 'streak', 'peak']);
    expect(storyStats(r({ wins: 20, streak: 6, better: 92 }))[0]).toEqual({ key: 'top', value: 8 });
    expect(storyStats(r({ better: 100 }))[0].value).toBe(1);
    expect(storyStats(r({ games: 3, wins: 0, peak: 1200, minutes: 9, opponents: 1 })).length).toBe(2);
    expect(winPct(r({ games: 0, wins: 0 }))).toBe(0);
  });
});
