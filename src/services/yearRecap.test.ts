import { describe, expect, test } from 'bun:test';
import { achievementsOf, recapSeason, titleOf, winPct, type YearRecap } from './yearRecap.ts';

const base: YearRecap = { name: 'A', rating: 1200, legend: false, games: 30, wins: 12, losses: 16, draws: 2, moves: 700, minutes: 150, days: 9, opponents: 12, part: 'day', streak: 2, peak: 1240, bestDay: 2, beaten: 6, dayFirsts: 0, weekFirsts: 0, rival: null };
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
  test('the card shows the rarest achievements first, and only real ones', () => {
    expect(achievementsOf(r({})).map((s) => s.key)).toEqual(['beaten', 'wins', 'hours']);
    expect(achievementsOf(r({ streak: 9, bestDay: 11, peak: 1840 })).map((s) => s.key)).toEqual(['streak', 'bestDay', 'beaten']);
    expect(achievementsOf(r({ weekFirsts: 1, dayFirsts: 2, streak: 9 })).map((s) => s.key)).toEqual(['week', 'day', 'streak']);
    expect(achievementsOf(r({ games: 3, wins: 0, beaten: 0, minutes: 9 })).map((s) => s.key)).toEqual(['moves', 'days']);
    expect(winPct(r({ games: 0, wins: 0 }))).toBe(0);
  });
});
