import { expect, test } from 'bun:test';
import { mergeTop100, type RankedPlayer } from './leaderboard.ts';

const mk = (id: string, rating: number, rank: number): RankedPlayer => ({ id, username: id, avatar: '', rating, wins: 0, losses: 0, draws: 0, lastSeen: 0, rank });
const L = [mk('mercury', 11100, 1)];
const N = Array.from({ length: 150 }, (_, i) => mk(`p${i + 1}`, 5000 - i, i + 1));
/** like the server: only its own top 100, filtered by the search */
const server = (s = '') => async (o: number, n: number) => {
  const l = N.filter((p) => p.rank <= 100 && p.username.includes(s));
  return { rows: l.slice(o, o + n), total: l.length };
};
const all = async (tops: RankedPlayer[], pageSize = 10) => {
  const out: RankedPlayer[] = [];
  for (let page = 0; page < 100 / pageSize; page++) out.push(...(await mergeTop100({ search: '', page, pageSize }, tops, server())).rows);
  return out;
};

test('Top 100: the Afsona is #1, the normal #1 becomes #2, 100 rows with no gap or repeat', async () => {
  const r = await all(L);
  expect(r.length).toBe(100);
  expect(r[0].id).toBe('mercury');
  expect(r[1].id).toBe('p1');
  expect(r[99].id).toBe('p99');
  expect(r.map((p) => p.rank)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
  expect(new Set(r.map((p) => p.id)).size).toBe(100);
});
test('more Afsonas than a page, none, and total', async () => {
  const many = Array.from({ length: 13 }, (_, i) => mk(`l${i}`, 11100, i + 1));
  const r = await all(many);
  expect(r.map((p) => p.rank)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
  expect(r[13].id).toBe('p1');
  expect((await all([]))[0].id).toBe('p1');
  expect((await mergeTop100({ search: '', page: 0, pageSize: 10 }, L, server())).total).toBe(100);
});
test('search keeps the Top-100 places', async () => {
  expect((await mergeTop100({ search: 'MERC', page: 0, pageSize: 10 }, L, server('merc'))).rows.map((p) => p.rank)).toEqual([1]);
  const r = await mergeTop100({ search: 'p5', page: 0, pageSize: 20 }, L, server('p5'));
  expect(r.rows[0]).toMatchObject({ id: 'p5', rank: 6 });
});
