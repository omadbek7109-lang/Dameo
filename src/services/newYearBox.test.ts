import { expect, test } from 'bun:test';
import { NY_COVER_EVERY, NY_OPENS_AT, nyCoverKind } from './newYearBox.ts';

test('the reminder window: who sees what', () => {
  const now = NY_OPENS_AT - 86_400_000;
  expect(nyCoverKind({ code: null, count: 0 }, true, now)).toBe('new');
  expect(nyCoverKind({ code: null, count: 0 }, false, now)).toBe(null); // no game played yet
  expect(nyCoverKind({ code: 'ABCDEFGH', count: 0 }, false, now)).toBe('send');
  expect(nyCoverKind({ code: 'ABCDEFGH', count: 2 }, true, now)).toBe('send');
  expect(nyCoverKind({ code: 'ABCDEFGH', count: 3 }, true, now)).toBe(null);
  expect(nyCoverKind({ code: 'ABCDEFGH', count: 0 }, true, NY_OPENS_AT)).toBe(null);
  expect(NY_COVER_EVERY).toBe(5 * 3600_000);
});
