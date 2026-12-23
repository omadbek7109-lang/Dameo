import { describe, expect, test } from 'bun:test';
import { blockedCount, h53, isBlockedText, normalizeTokens } from './chatFilter.ts';

describe('chat word filter', () => {
  test('normalization: Cyrillic, apostrophes, digits inside words, x/q, spaced letters, repeats', () => {
    expect(normalizeTokens("Qo'shiq")).toEqual(['koshik']);
    expect(normalizeTokens('Салом')).toEqual(['salom']);
    expect(normalizeTokens('d4m3o')).toEqual(['dameo']);
    expect(normalizeTokens('3 daqiqa')).toEqual(['dakika']);
    expect(normalizeTokens('d a m e o')).toEqual(['dameo']);
    expect(normalizeTokens('salooooom')).toEqual(['salom']);
    expect(normalizeTokens('Xush')).toEqual(['hush']);
    expect(normalizeTokens('Köt kòt kõt')).toEqual(['kot', 'kot', 'kot']);
    expect(normalizeTokens('Ўйин йўқ')).toEqual(['oyin', 'yok']);
  });
  test('the list ships as hashes only', () => {
    expect(blockedCount()).toBeGreaterThan(200);
  });
  test('a hashed word is found in all its spellings (sample word built from a test-only set)', () => {
    const set = new Set([h53('E:dameo'), h53('P:shashka'), h53('C:zik'), h53('P:pul ber')]);
    expect(isBlockedText('DAMEO', set)).toBe(true);
    expect(isBlockedText('d.a.m.e.o', set)).toBe(true);
    expect(isBlockedText('д а м е о', set)).toBe(true);
    expect(isBlockedText('dameoni', set)).toBe(false); // E = the whole word only
    expect(isBlockedText('shashkachi', set)).toBe(true); // P = word start
    expect(isBlockedText('abziqcd', set)).toBe(true); // C = inside the word
    expect(isBlockedText('pul bering', set)).toBe(true); // phrase start
    expect(isBlockedText('pul yoq, bering', set)).toBe(false);
  });
  test('ordinary messages pass', () => {
    const ok = [
      'Salom hammaga 👋', "Kim 5 daqiqalikka o'ynaydi? 🔥", "eshitdim, zo'r ekan", "Yaxshi o'yin edi, rahmat! 🤝", 'itlar huradi',
      'amal qildim', 'jala quyyapti', 'kotiba', 'Nigora', 'skin oldim', 'Nigeria', 'bugun 3 ta yutdim', 'kanalga qo\'shildim',
      "kanalga obuna bo'ldim", "pul yo'q", 'DAMEO Pass oldim', 'seksiya', 'skibidi', 'skype', 'pashol', 'sxema', 'qotib qoldim',
      'ammo', 'skamya', 'blyudo', 'debyut', 'Afsona ramkasini ko\'rdingizmi? 👑', 'Bir o\'yin? Men Level 4 man', 'Hammaga omad! 🍀',
      "Mol-mulking ko'paysin", 'Мол-мулк ва барака', "Onangni asra", 'Chumolidek mehnatkash', "Hayvonot bog'i", 'Seni oldinda baxt kutyapti', 'I am proud of you', 'Good luck, make it happen',
    ];
    for (const m of ok) expect(isBlockedText(m)).toBe(false);
  });
});
