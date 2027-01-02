import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { COSMETIC_ART, EMOJI_ART, FRAME_FIT, FRAME_MASK, MAX_LEVEL } from './core.ts';
import { TITLE_NAME } from '../../components/PassArt.tsx';

/** Season 03 rewards live in the database (0106); every picture and cosmetic they name must be known to the app. */
const sql = readFileSync('supabase/migrations/0106_pass_season3.sql', 'utf8');
const rows = [...sql.matchAll(/^ {2}\(3,(\d+),'(free|elite)','(\w+)','([^']+)',.*?'(pass\/[\w-]+\.webp)'/gm)].map((m) => ({ level: +m[1], track: m[2], kind: m[3], value: m[4], art: m[5] }));

test('Season 03: one free and one Premium reward per level, all art and names exist', () => {
  expect(rows.length).toBe(MAX_LEVEL * 2);
  expect(new Set(rows.map((r) => `${r.track}${r.level}`)).size).toBe(MAX_LEVEL * 2);
  for (const r of rows) {
    expect(existsSync(`public/${r.art}`)).toBe(true);
    if (r.kind === 'emoji') expect(existsSync(`public/${EMOJI_ART[r.value]}`)).toBe(true);
    if (r.kind === 'frame' || r.kind === 'background') expect(existsSync(`public/${COSMETIC_ART[r.value]}`)).toBe(true);
    if (r.kind === 'frame') expect(!!FRAME_FIT[r.value] && existsSync(`public/${FRAME_MASK[r.value]}`)).toBe(true);
    if (r.kind === 'title') expect(!!TITLE_NAME[r.value]).toBe(true);
  }
  for (const k of ['', '-w', '-wk', '-b', '-bk']) expect(existsSync(`public/stones/s3-ice-fire${k}.webp`)).toBe(true);
});
