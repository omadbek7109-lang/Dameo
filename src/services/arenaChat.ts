/**
 * Arena chat: one public room for all players (server: migration 0069, arena_chat_*).
 * Rules (the server enforces them too): slow mode 1 message / 10 s, max 200 characters (2000 with line breaks for the owner and chosen accounts, 0090), no links / @usernames,
 * no bank card numbers, no repeats; swear words / insults / begging / channel ads are stopped in the app before
 * sending (./chatFilter.ts — the list ships only as hashes). 3 reports from different players hide a message.
 * A message can carry an Event room invite (code + mode): the chat shows a button that opens the room.
 * Own messages can be changed for 24 hours and "… yozmoqda" is shown while somebody writes (0097).
 * New messages arrive live on the public Realtime topic 'achat'; a slow poll covers missed ones.
 */
import { db, subscribeBroadcast, type Subscription } from './supabase.ts';
import { readJSON, writeJSON } from './localStore.ts';
import type { TicketMode } from './eventTickets.ts';

export interface ArenaMsg {
  id: string;
  kind: 'text' | 'system';
  userId: string | null;
  name: string;
  avatar?: string;
  rating: number;
  /** a DAMEO moderator account: "Moderator" is shown instead of the level (server: 0091) */
  mod?: boolean;
  body: string;
  at: number;
  replyTo?: { name: string; body: string; user_id?: string } | null;
  /** the author changed the text later */
  edited?: boolean;
  /** an Event room invite attached by the author */
  invite?: { code: string; mode: TicketMode; open?: boolean } | null;
}

export const SLOW_MS = 10_000;
export const MAX_LEN = 200;
const KEEP = 100;
const REPORTED_KEY = 'dameo.arenaChat.reported';

const LINK = /(https?:\/\/|www\.|t\.me\/|\b[a-z0-9-]+\.(uz|com|ru|net|org|me|io|app|xyz)\b|@[a-z0-9_]{4,})/i;
export const hasLink = (s: string) => LINK.test(s);
/** links without @names: for the accounts that may write long messages and address players by name (0090) */
export const hasUrl = (s: string) => LINK.test(s.replace(/@[a-z0-9_]{4,}/gi, ' '));
/** how long my message may be (the server decides and checks it again); 200 when it does not answer */
export const myLimit = () => db.rpc<number>('arena_chat_limit').then((n) => Math.max(MAX_LEN, Number(n) || 0), () => MAX_LEN);
/** bank card numbers (16 digits, also with spaces/dashes/dots) are never sent — no begging for money */
const CARD = /(?:\d[\s.-]*){15}\d/;
export const hasCardNumber = (s: string) => CARD.test(s.replace(/[ -‏ ]/g, ' '));

interface ServerMsg {
  id: number;
  user_id: string;
  name: string;
  avatar: string;
  rating: number;
  mod?: boolean;
  edited?: boolean;
  body: string;
  at: number;
  invite_code: string | null;
  invite_mode: string | null;
  invite_open?: boolean | null;
  reply: { name: string; body: string; user_id?: string } | null;
}
const fromServer = (m: ServerMsg): ArenaMsg => ({
  id: String(m.id),
  kind: 'text',
  userId: m.user_id,
  name: m.name,
  avatar: m.avatar,
  rating: m.rating,
  mod: m.mod === true,
  body: m.body,
  at: m.at,
  replyTo: m.reply,
  edited: m.edited === true,
  invite: m.invite_code && m.invite_mode ? { code: m.invite_code, mode: m.invite_mode as TicketMode, open: !!m.invite_open } : null,
});

export async function loadRecent(after = 0): Promise<ArenaMsg[]> {
  const rows = await db.rpc<ServerMsg[]>('arena_chat_recent', { p_after: after, p_limit: 60 });
  return (rows ?? []).filter(Boolean).map(fromServer);
}

/** the newest visible message (Arena home card preview); null when the chat is empty or offline */
export async function loadLast(): Promise<ArenaMsg | null> {
  try {
    const rows = await db.rpc<ServerMsg[]>('arena_chat_recent', { p_after: 0, p_limit: 1 });
    const hidden = reportedIds();
    const list = (rows ?? []).filter(Boolean).map(fromServer).filter((m) => !hidden.has(m.id));
    return list[list.length - 1] ?? null;
  } catch {
    return null;
  }
}

/** merge new messages into the list (by id, in order), keeping the last KEEP */
export function mergeMessages(list: ArenaMsg[], more: ArenaMsg[]): ArenaMsg[] {
  if (more.length === 0) return list;
  const map = new Map(list.map((m) => [m.id, m]));
  for (const m of more) map.set(m.id, m);
  return [...map.values()].sort((a, b) => Number(a.id) - Number(b.id)).slice(-KEEP);
}

export type SendError = 'slow' | 'link' | 'card' | 'duplicate' | 'muted' | 'restricted' | 'length' | 'invite' | 'bad' | 'failed';
export async function sendMessage(
  body: string,
  replyId: string | null,
  invite?: { code: string; mode: TicketMode } | null,
  max = MAX_LEN,
): Promise<{ ok: true; message: ArenaMsg } | { ok: false; error: SendError; waitMs?: number }> {
  try {
    const r = await db.rpc<{ ok: boolean; message?: ServerMsg; error?: SendError; wait_ms?: number }>('arena_chat_send', {
      p_body: body.slice(0, max),
      p_reply: replyId && /^\d+$/.test(replyId) ? Number(replyId) : null,
      p_code: invite?.code ?? null,
      p_mode: invite?.mode ?? null,
    });
    if (r.ok && r.message) return { ok: true, message: fromServer(r.message) };
    return { ok: false, error: r.error ?? 'failed', waitMs: r.wait_ms };
  } catch {
    return { ok: false, error: 'failed' };
  }
}

/** live: new messages and hidden ones ('achat' topic) */
export function onChat(
  onMsg: (m: ArenaMsg) => void,
  onHide: (id: string) => void,
  onStatus?: (open: boolean) => void,
  onRoomClosed?: (code: string) => void,
  onEdit?: (m: ArenaMsg) => void,
  onTyping?: (who: { id: string; name: string }) => void,
): Subscription {
  return subscribeBroadcast(
    'achat',
    (ev, p) => {
      if (ev === 'msg' && p?.id) onMsg(fromServer(p as ServerMsg));
      else if (ev === 'hide' && p?.id) onHide(String(p.id));
      else if (ev === 'room' && p?.code) onRoomClosed?.(String(p.code));
      else if (ev === 'edit' && p?.id) onEdit?.(fromServer(p as ServerMsg));
      else if (ev === 'typing' && p?.id) onTyping?.({ id: String(p.id), name: String(p.name ?? '') });
    },
    (s) => onStatus?.(s === 'open'),
  );
}

/* ---------------------------------------------------------------- answers to me: the @ button stays until I see them */
const SEEN_KEY = 'dameo.arenaChat.seenReplies';
/** everything up to `base` is old; `ids` = newer answers I have already seen */
export interface SeenReplies { base: number; ids: string[] }
export const loadSeen = (): SeenReplies | null => readJSON<SeenReplies | null>(SEEN_KEY, null);
export const saveSeen = (s: SeenReplies): SeenReplies => {
  const kept = { base: s.base, ids: s.ids.slice(-200) };
  writeJSON(SEEN_KEY, kept);
  return kept;
};
/** an answer to my message (by the account; by the name while the server does not send it, before 0098) */
export const answersMe = (m: ArenaMsg, me: { id: string; username: string }): boolean =>
  !!m.replyTo && m.userId !== me.id && (m.replyTo.user_id ? m.replyTo.user_id === me.id : m.replyTo.name === me.username);
/** the answers to me that I have not seen yet, oldest first */
export const unseenReplies = (list: ArenaMsg[], me: { id: string; username: string } | null | undefined, seen: SeenReplies | null): string[] =>
  !me || !seen
    ? []
    : list.filter((m) => answersMe(m, me) && Number(m.id) > seen.base && !seen.ids.includes(m.id)).map((m) => m.id);

/** ids of unseen answers for the Arena home card; the first time everything up to `newest` counts as old */
export async function unseenAnswerIds(newest: string | null): Promise<string[]> {
  const seen = loadSeen();
  if (!seen) {
    if (newest) saveSeen({ base: Number(newest), ids: [] });
    return [];
  }
  const hidden = reportedIds();
  const ids = await db.rpc<number[]>('arena_chat_answers', { p_after: seen.base }).catch(() => []);
  return (ids ?? []).map(String).filter((id) => !seen.ids.includes(id) && !hidden.has(id));
}

export const reportedIds = () => new Set(readJSON<string[]>(REPORTED_KEY, []));
export async function reportMessage(id: string): Promise<void> {
  const s = reportedIds();
  s.add(id);
  writeJSON(REPORTED_KEY, [...s].slice(-200));
  if (/^\d+$/.test(id)) await db.rpc('arena_chat_report', { p_id: Number(id) }).catch(() => undefined);
}

/** my own message: gone for everyone */
export async function deleteMessage(id: string): Promise<boolean> {
  if (!/^\d+$/.test(id)) return false;
  const r = await db.rpc<{ ok: boolean }>('arena_chat_delete', { p_id: Number(id) }).catch(() => ({ ok: false }));
  return r.ok;
}

/** my own message with another text (up to 24 hours old; the server checks the text like a new one) */
export const EDIT_MS = 24 * 3_600_000;
export const canEdit = (m: ArenaMsg, now = Date.now()) => !m.invite && now - m.at < EDIT_MS - 60_000;
export async function editMessage(id: string, body: string, max = MAX_LEN): Promise<{ ok: true; message: ArenaMsg } | { ok: false; error: SendError }> {
  if (!/^\d+$/.test(id)) return { ok: false, error: 'failed' };
  try {
    const r = await db.rpc<{ ok: boolean; message?: ServerMsg; error?: SendError }>('arena_chat_edit', { p_id: Number(id), p_body: body.slice(0, max) });
    return r.ok && r.message ? { ok: true, message: fromServer(r.message) } : { ok: false, error: r.error ?? 'failed' };
  } catch {
    return { ok: false, error: 'failed' };
  }
}

/** "I am writing": at most one signal per 4 s; stops asking for good if the server does not know it */
const TYPING_MS = 4_000;
/** a name leaves the header when no new signal came for this long */
export const TYPING_TTL = 6_500;
let typingAt = 0;
let typingOff = false;
export function sendTyping(now = Date.now()): void {
  if (typingOff || now - typingAt < TYPING_MS) return;
  typingAt = now;
  db.rpc('arena_chat_typing').catch(() => (typingOff = true));
}

/** an invite is good for 3 minutes (the server closes the room then) */
export const inviteOpen = (m: ArenaMsg, now = Date.now()) => !!m.invite?.open && now - m.at < 3 * 60_000;

/** moderators: hide a message for everyone */
export const hideMessage = (id: string, reason: string) => db.rpc('admin_arena_chat_hide', { p_id: Number(id), p_reason: reason });

export const onlineCount = () => db.rpc<number>('arena_chat_online').catch(() => 0);
