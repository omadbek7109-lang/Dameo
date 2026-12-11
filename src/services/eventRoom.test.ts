import { describe, expect, test } from 'bun:test';
import { cleanCode, isRoomCode, newRoomCode } from './eventRoom.ts';

describe('Event room codes', () => {
  test('new codes are 5 easy-to-read characters', () => {
    for (let i = 0; i < 200; i++) {
      const c = newRoomCode();
      expect(isRoomCode(c)).toBe(true);
      expect(/[01OIL]/.test(c)).toBe(false);
    }
  });
  test('typed codes are cleaned: lower case, spaces, extra characters', () => {
    expect(cleanCode(' k7m 2q ')).toBe('K7M2Q');
    expect(cleanCode('ab-cd-ef')).toBe('ABCDE');
    expect(isRoomCode('ABCD')).toBe(false);
    expect(isRoomCode('ABCD0')).toBe(false);
  });
});
