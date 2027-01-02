import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { seasonAt } from './pass/core.ts';
import { ICE_FIRE_FROM, ICE_FIRE_TO, PASS_S3_FROM, isIceFire, isWinter } from './season.ts';

const at = (s: string) => Date.parse(s);

test('Pass Season 03 has the dates the look and the banner go by', () => {
  const s = seasonAt(at('2027-01-10T12:00:00+05:00'));
  expect(s.n).toBe(3);
  expect(s.start).toBe(at(PASS_S3_FROM));
  expect(at(ICE_FIRE_FROM)).toBeLessThanOrEqual(s.start);
  expect(s.end).toBe(at(ICE_FIRE_TO));
  expect(s.theme.name_uz).toBe('Muz va Olov');
});

test('the look is on from 2 January until the season ends; the winter layer never drops out in between', () => {
  expect(isIceFire(at('2027-01-01T23:59:59+05:00'))).toBe(false);
  expect(isIceFire(at('2027-01-02T08:00:00+05:00'))).toBe(true);
  for (let d = 0; d < 22; d++) expect(isWinter(at(ICE_FIRE_FROM) + d * 86_400_000)).toBe(true);
  expect(isIceFire(at(ICE_FIRE_TO))).toBe(false);
  expect(isWinter(at(ICE_FIRE_TO))).toBe(false);
});

test('index.html draws the intro by the same two moments', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  expect(html).toContain(`Date.parse('${ICE_FIRE_FROM}')`);
  expect(html).toContain(`Date.parse('${ICE_FIRE_TO}')`);
});
