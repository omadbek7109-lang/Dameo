/**
 * The chat's own on-screen keyboard: key layouts and text editing (no DOM here, see components/GameKeyboard.tsx).
 * A key is the text it types, or an action starting with '#'.
 */
export type KbPage = 'abc' | 'cyr' | 'sym' | 'emoji';
export type Key = string | { k: string; w?: number };

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const chars = (s: string) => [...s];

export const LAYOUT: Record<Exclude<KbPage, 'emoji'>, Key[][]> = {
  abc: [
    DIGITS,
    chars('qwertyuiop'),
    chars("asdfghjkl'"),
    [{ k: '#shift', w: 1.5 }, ...chars('zxcvbnm'), { k: '#back', w: 1.5 }],
    [{ k: '#sym', w: 1.4 }, { k: '#cyr', w: 1.2 }, "o'", "g'", { k: ' ', w: 2.4 }, { k: ',', w: 0.8 }, { k: '.', w: 0.8 }, { k: '#send', w: 1.4 }],
  ],
  cyr: [
    chars('ўқғҳёъ?!,.'),
    chars('йцукенгшщзх'),
    chars('фывапролджэ'),
    [{ k: '#shift', w: 1.3 }, ...chars('ячсмитьбю'), { k: '#back', w: 1.3 }],
    [{ k: '#sym', w: 1.6 }, { k: '#abc', w: 1.6 }, { k: ' ', w: 5 }, { k: '#send', w: 1.8 }],
  ],
  sym: [
    DIGITS,
    chars('?!.,:;-()"'),
    chars("+=*/%&#_'~"),
    [{ k: '#cyr', w: 1.5 }, ...chars('<>[]№°…'), { k: '#back', w: 1.5 }],
    [{ k: '#abc', w: 1.6 }, { k: '#emoji', w: 1.6 }, { k: ' ', w: 5 }, { k: '#send', w: 1.8 }],
  ],
};

export const EMOJI = [
  '👋', '🔥', '😎', '😅', '🤝', '💪', '👑', '🏆', '😂', '😁', '😊', '😍', '🥳', '🤩', '😉', '🙂',
  '🤔', '😮', '😢', '😭', '😡', '😴', '🙈', '🤗', '👍', '👎', '👏', '🙏', '✌️', '👀', '⚡', '🎯',
  '🎁', '🎉', '⭐', '✨', '❤️', '💙', '🧡', '💯', '❄️', '⛄', '🎄', '🌋', '🍀', '🚀', '⏰', '♟️',
];

export interface Edit { text: string; caret: number }

/** type `s` over the selection [from, to); null when it would not fit into `max` */
export function insertAt(text: string, from: number, to: number, s: string, max: number): Edit | null {
  const next = text.slice(0, from) + s + text.slice(to);
  return next.length > max ? null : { text: next, caret: from + s.length };
}

const splitter: { segment(s: string): Iterable<{ segment: string }> } | null =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new (Intl as any).Segmenter(undefined, { granularity: 'grapheme' }) : null;

/** ⌫: the selection, or one whole character before the caret (an emoji is one character) */
export function eraseAt(text: string, from: number, to: number): Edit {
  if (to > from) return { text: text.slice(0, from) + text.slice(to), caret: from };
  if (from === 0) return { text, caret: 0 };
  const head = text.slice(0, from);
  const parts = splitter ? [...splitter.segment(head)].map((x) => x.segment) : [...head];
  const cut = from - parts[parts.length - 1].length;
  return { text: text.slice(0, cut) + text.slice(to), caret: cut };
}

/** a new sentence starts with a capital letter */
export const wantsCapital = (before: string) => /(^|[.!?…]\s+)$/.test(before);
