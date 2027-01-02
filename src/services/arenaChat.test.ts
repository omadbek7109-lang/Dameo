import { expect, test } from 'bun:test';
import { answersMe, unseenReplies, type ArenaMsg } from './arenaChat.ts';

const m = (id: number, userId: string, to?: string): ArenaMsg => ({ id: String(id), kind: 'text', userId, name: userId, rating: 1200, body: 'x', at: id, replyTo: to ? { name: to, body: 'y' } : null });
const me = { id: 'me', username: 'Ali' };

test('the @ button counts only new answers to me that I have not seen', () => {
  const list = [m(5, 'a', 'Ali'), m(11, 'a', 'Ali'), m(12, 'a', 'Vali'), m(13, 'me', 'Ali'), m(14, 'b', 'Ali'), m(15, 'b')];
  expect(unseenReplies(list, me, { base: 10, ids: [] })).toEqual(['11', '14']);
  expect(unseenReplies(list, me, { base: 10, ids: ['11'] })).toEqual(['14']);
  expect(unseenReplies(list, me, null)).toEqual([]);
  expect(unseenReplies(list, null, { base: 0, ids: [] })).toEqual([]);
});

test('an answer is mine by the account, even after a changed name', () => {
  const a = { ...m(1, 'a'), replyTo: { name: 'Eski ism', body: 'y', user_id: 'me' } };
  const b = { ...m(2, 'a'), replyTo: { name: 'Ali', body: 'y', user_id: 'boshqa' } };
  expect(answersMe(a, me)).toBe(true);
  expect(answersMe(b, me)).toBe(false);
});
