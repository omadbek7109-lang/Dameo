import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { AVATAR_PICS, COUPLES, SINGLES, avatarIdOf, avatarImg, avatarSeed, onSale } from './avatars.ts';

describe('ready-made profile pictures', () => {
  test('every picture exists in both sizes; a couple is cheaper than two singles', () => {
    for (const p of AVATAR_PICS) for (const small of [false, true]) expect(existsSync(`public/${avatarImg(p.id, small)}`)).toBe(true);
    for (const c of COUPLES) {
      const apart = c.pics.map((id) => SINGLES.find((s) => s.id === id)!);
      expect(c.stars).toBeLessThan(apart.reduce((n, s) => n + s.stars, 0));
      expect(c.coins).toBeLessThan(apart.reduce((n, s) => n + s.coins, 0));
    }
  });
  test('seed: only known pictures count', () => {
    expect(avatarIdOf(avatarSeed('boss'))).toBe('boss');
    expect(avatarIdOf('ava:../x')).toBe(null);
    expect(avatarIdOf('210:1234')).toBe(null);
  });
  test('the server has the same offers, pictures and prices', () => {
    const sql = readFileSync('supabase/migrations/0103_avatars.sql', 'utf8');
    for (const o of [...COUPLES, ...SINGLES]) {
      const row = sql.split('\n').find((l) => l.includes(`('avatar', '${o.id}',`))!;
      expect(row.replace(/\s+/g, ' ')).toContain(`'${o.en}', ${o.stars}, ${o.coins}, '{${o.pics.join(',')}}'`);
    }
  });
  test('only what the server sells is shown, with its prices', () => {
    const s = { offers: [{ id: 'boss', stars: 25, coins: 7000 }], owned: [], own: null };
    expect(onSale(SINGLES, s).map((o) => [o.id, o.stars, o.coins])).toEqual([['boss', 25, 7000]]);
    expect(onSale(COUPLES, s)).toEqual([]);
  });
});
