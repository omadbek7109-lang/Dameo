import { describe, expect, test } from 'bun:test';
import { LAYOUT, eraseAt, insertAt, wantsCapital } from './gameKeys.ts';

describe('game keyboard', () => {
  test('types at the caret and over a selection, within the limit', () => {
    expect(insertAt('salm', 3, 3, 'o', 200)).toEqual({ text: 'salom', caret: 4 });
    expect(insertAt('salom', 0, 5, "g'", 200)).toEqual({ text: "g'", caret: 2 });
    expect(insertAt('abc', 3, 3, 'd', 3)).toBeNull();
  });
  test('erases one whole character, emoji included', () => {
    expect(eraseAt('abc', 2, 2)).toEqual({ text: 'ac', caret: 1 });
    expect(eraseAt('a❤️', 3, 3)).toEqual({ text: 'a', caret: 1 });
    expect(eraseAt('a🔥b', 3, 3)).toEqual({ text: 'ab', caret: 1 });
    expect(eraseAt('abc', 0, 2)).toEqual({ text: 'c', caret: 0 });
    expect(eraseAt('abc', 0, 0)).toEqual({ text: 'abc', caret: 0 });
  });
  test('capital letter at the start of a sentence', () => {
    expect(wantsCapital('')).toBe(true);
    expect(wantsCapital('Salom! ')).toBe(true);
    expect(wantsCapital('Salom ')).toBe(false);
  });
  test('both alphabets are complete', () => {
    const all = (p: 'abc' | 'cyr' | 'sym') => LAYOUT[p].flat().map((k) => (typeof k === 'string' ? k : k.k));
    for (const c of 'abcdefghijklmnopqrstuvwxyz') expect(all('abc')).toContain(c);
    // the owner took ', o' and g' off the letters page; the apostrophe stays on ?123
    for (const c of ["'", "o'", "g'"]) expect(all('abc')).not.toContain(c);
    expect(all('sym')).toContain("'");
    for (const c of 'абвгдеёжзийклмнопрстуфхцчшщъьыэюяўқғҳ') expect(all('cyr')).toContain(c);
  });
});
