/**
 * 🎁 "Yangi yil qutisi" (New Year box): a player opens a box, friends write sealed wishes through its link, and every
 * letter opens on 31 December 2026 at 23:59 (Tashkent). The server decides the moment: before it the letter text never
 * leaves the database, only the count does.
 *
 * SQL functions of the signed-in player: supabase/migrations/0086_newyear_box.sql.
 */
import { isBlockedText } from './chatFilter.ts';
import { readJSON, writeJSON } from './localStore.ts';
import { db } from './supabase.ts';
import { botUsername, DAMEO_BOT, openTelegramUrl, tg } from './telegram.ts';

const TASHKENT = 5 * 3600_000;
export const NY_OPENS_AT = Date.UTC(2026, 11, 31, 23, 59) - TASHKENT;
/** the bottom-bar button stays a few days, so everyone has time to read; then the Shop comes back */
export const NY_ENDS_AT = Date.UTC(2027, 0, 4) - TASHKENT;
export const nyBoxSeason = (now = Date.now()) => now < NY_ENDS_AT;

export interface NyLetter {
  id: number;
  body: string;
  from: string | null;
  /** the handwriting the author picked, 0–3 (boxScene FONTS) */
  style: number;
  /** the owner reported it; it stays in the box (0096) */
  rep: boolean;
}
export interface NyBox {
  code: string | null;
  name: string | null;
  count: number;
  open: boolean;
  /** only after the opening */
  letters: NyLetter[] | null;
  opensAt: number;
  /** server clock minus phone clock, ms */
  skew: number;
}
export interface NyInfo {
  name: string;
  mine: boolean;
  open: boolean;
  /** this player has already written to this box (one letter per box) */
  wrote: boolean;
  count: number;
}
export type NyErr = 'auth' | 'closed' | 'notfound' | 'self' | 'empty' | 'long' | 'blocked' | 'once' | 'limit' | 'full' | 'restricted' | 'net';
export class NyError extends Error {
  constructor(public kind: NyErr) {
    super(`ny:${kind}`);
  }
}

/* ------------------------------------------------------------------ server calls */
const KINDS: NyErr[] = ['auth', 'closed', 'notfound', 'self', 'empty', 'long', 'blocked', 'once', 'limit', 'full', 'restricted'];
const toErr = (msg: string) => new NyError(KINDS.find((k) => msg.includes(`ny:${k}`)) ?? 'net');

/** Reading is safe to repeat: a sleeping server or a weak network gets two more tries before the player sees an error. */
async function read<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await call<T>(fn, args);
    } catch (e) {
      if (i >= 2 || (e as NyError).kind !== 'net') throw e;
      await new Promise((ok) => setTimeout(ok, 1200 * (i + 1)));
    }
  }
}
async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  try {
    return await db.rpc<T>(fn, args, { timeoutMs: 15_000 });
  } catch (e) {
    throw toErr(String((e as Error)?.message ?? e));
  }
}

/* ------------------------------------------------------------------ my box */
const SEEN_KEY = 'dameo.ny.box';
export const NY_EVENT = 'dameo:ny-box';
/** the last known state, for the bottom-bar badge (no request on every page) */
export const nyCached = () => readJSON<{ made: boolean; count: number } | null>(SEEN_KEY, null);

function box(r: any): NyBox {
  const b: NyBox = {
    code: r?.code ?? null,
    name: r?.name ?? null,
    count: Number(r?.count ?? 0),
    open: r?.open === true,
    letters: Array.isArray(r?.letters)
      ? r.letters.map((l: any) => ({ id: Number(l.id), body: isBlockedText(String(l.body)) ? '' : String(l.body), from: l.from ?? null, style: Number(l.style ?? 0), rep: l.rep === true }))
      : null,
    opensAt: Date.parse(r?.opens_at) || NY_OPENS_AT,
    skew: (Date.parse(r?.now) || Date.now()) - Date.now(),
  };
  writeJSON(SEEN_KEY, { made: !!b.code, count: b.count });
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(NY_EVENT));
  return b;
}
/** set once the "your box is open" window was shown */
export const NY_COVER_OPEN_KEY = 'dameo.ny.cover.open';
/** the reminder window on the Arena (NewYearCover): when it was last shown, or the box page last opened */
const COVER_KEY = 'dameo.ny.cover.at';
export const NY_COVER_EVERY = 5 * 3600_000; // owner, 25 Dec 2026
export const nyCoverSeen = (): void => {
  writeJSON(COVER_KEY, Date.now());
};
export const nyCoverDue = (now = Date.now()) => {
  const at = readJSON<number>(COVER_KEY, 0);
  return now - at >= NY_COVER_EVERY || at > now; // a phone clock that was set back must not hide it for long
};
/** what the window says; null: nothing to remind of. `played`: a newcomer sees the game first */
export function nyCoverKind(b: Pick<NyBox, 'code' | 'count'>, played: boolean, now = Date.now()): 'new' | 'send' | null {
  if (now >= NY_OPENS_AT) return null;
  if (b.code) return b.count < 3 ? 'send' : null;
  return played ? 'new' : null;
}
export const nyMyBox = async () => box(await read('ny_box'));
export const nyCreate = async () => box(await call('ny_box_create'));

/* ------------------------------------------------------------------ a friend's box */
export const nyInfo = (code: string) => read<NyInfo>('ny_box_info', { p_code: code });
export async function nySend(code: string, body: string, anon: boolean, style: number): Promise<number> {
  if (isBlockedText(body)) throw new NyError('blocked');
  const r = await call<{ count: number }>('ny_letter_send', { p_code: code, p_body: body, p_anon: anon, p_style: style });
  return Number(r?.count ?? 1);
}
export const nyReport = (id: number) => call<void>('ny_letter_report', { p_id: id });

/* ------------------------------------------------------------------ links */
const CODE = /^[A-Z0-9]{8}$/;
export const nyCode = (s: string | null | undefined) => {
  const c = (s ?? '').trim().toUpperCase();
  return CODE.test(c) ? c : null;
};
/** t.me/<bot>?startapp=quti_<CODE> → the code */
export function startBoxCode(param = tg?.initDataUnsafe?.start_param ?? ''): string | null {
  return /^quti_/i.test(param) ? nyCode(param.slice(5)) : null;
}
/** t.me/<bot>?startapp=quti (no code, for channel posts and ads) → my own box: "Quti yaratish", or the box if it is made */
export const startMyBox = (param = tg?.initDataUnsafe?.start_param ?? '') => /^quti$/i.test(param);
/**
 * The link opens the writing page at once (owner, 23 Dec 2026: with the bot's Start in between too few people would
 * write). Needs the bot's Main Mini App switched on in BotFather. Links with ?start=quti_ still work through the bot.
 * The right to message the writer is asked after the letter is sent (nyAllowWrite), a "no" changes nothing.
 */
export function nyLink(code: string): string {
  return `https://t.me/${botUsername() || DAMEO_BOT}?${direct ? 'startapp' : 'start'}=quti_${code}`;
}
/**
 * Is the bot's Main Mini App on? The server says so with every card. Until it answers, the last known answer, and at
 * first "no": a link through the bot's Start always works, a startapp link only while the Main Mini App is on.
 */
const DIRECT_KEY = 'dameo.ny.direct';
let direct = readJSON<boolean>(DIRECT_KEY, false) === true;

/**
 * The picture card (photo, text and a "write a wish" button) that the player sends to a chat. The server saves it at
 * Telegram for this player (newyear-notify, action "card") and Telegram gives an id for WebApp.shareMessage (8.0+).
 * Without it (older Telegram, no answer) the plain text with the link is sent.
 */
let card: Promise<string | null> = Promise.resolve(null);
let cardAt = 0;
export const canCard = () => !!(tg as any)?.shareMessage && (tg as any).isVersionAtLeast?.('8.0') !== false;
async function fetchCard(lang: string): Promise<string | null> {
  // a sleeping server function or a weak connection: more tries before giving up on the picture
  for (let i = 0; i < 3; i++) {
    try {
      const r = await db.invokeFunction<{ id?: string; direct?: boolean }>('newyear-notify', { action: 'card', lang }, { timeoutMs: 12_000 });
      if (typeof r?.direct === 'boolean') writeJSON(DIRECT_KEY, (direct = r.direct));
      if (!canCard()) return null;
      if (r?.id) return r.id;
    } catch {
      /* next try */
    }
    await new Promise((ok) => setTimeout(ok, 600 * (i + 1)));
  }
  return null;
}
/** Called when the box page opens (so the card is ready before the tap) and again with the share sheet. */
export async function nyPrepare(lang: string): Promise<boolean> {
  if (Date.now() - cardAt > 5 * 60_000) {
    cardAt = Date.now();
    const mine = fetchCard(lang);
    card = mine;
    void mine.then((id) => {
      if (!id && card === mine) cardAt = 0; // failed: the next opening asks again
    });
  }
  return !!(await card);
}
/** the link was written before the server's answer: use the form that works now */
const fresh = (link: string) => link.replace(/\?start(app)?=/, direct ? '?startapp=' : '?start=');
function shareText(link: string, text: string): void {
  // Telegram puts the link first and the text under it
  const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(`\n${text}`)}`;
  if (!openTelegramUrl(url)) window.open(url, '_blank', 'noopener,noreferrer');
}
/** Telegram's own "choose a chat" window, with the card or with the text and the link */
export async function nyShare(link: string, text: string): Promise<void> {
  const id = await card;
  if (!id) return shareText(fresh(link), text);
  cardAt = 0; // a new card for the next chat
  openCard(id, () => shareText(fresh(link), text));
}
/** Shows a message prepared by the bot (WebApp.shareMessage); `plain` runs only when Telegram could not show it */
export function openCard(id: string, plain: () => void): void {
  const w = tg as any;
  // only when Telegram surely showed nothing: other errors can come after the card was already sent
  const failed = (e: { error?: string }) => {
    off();
    if (e?.error === 'UNSUPPORTED' || e?.error === 'MESSAGE_EXPIRED') plain();
  };
  const off = () => {
    w.offEvent?.('shareMessageFailed', failed);
    w.offEvent?.('shareMessageSent', off);
  };
  try {
    w.onEvent?.('shareMessageFailed', failed);
    w.onEvent?.('shareMessageSent', off);
    w.shareMessage(id);
  } catch {
    // Telegram for Android does not tell the page that the last card was sent (bugs.telegram.org/c/66081), so the SDK
    // believes its window is still open and refuses every next card. Send Telegram the same request directly.
    const view = (window as any).Telegram?.WebView;
    if (view?.postEvent) return void view.postEvent('web_app_send_prepared_message', false, { id });
    off();
    plain();
  }
}
/** The player has just let the bot write: it says hello once, so the bot is in their chat list and can be found again */
const HELLO_KEY = 'dameo.ny.hello';
function sayHello(lang: string): void {
  if (readJSON<boolean>(HELLO_KEY, false)) return;
  db.invokeFunction<{ hello?: boolean }>('newyear-notify', { action: 'hello', lang }, { timeoutMs: 12_000 }).then(
    (r) => r?.hello === true && writeJSON(HELLO_KEY, true),
    () => undefined, // not delivered: the next permission question tries again
  );
}
/**
 * The bot must be able to tell the player that the box is open, so a box needs the right to write to them. People who
 * pressed Start already gave it (no window appears); others see Telegram's own question once.
 */
export function nyAllowWrite(lang = 'uz'): Promise<boolean> {
  const w = tg as any;
  if (!w?.requestWriteAccess || w.initDataUnsafe?.user?.allows_write_to_pm || w.isVersionAtLeast?.('6.9') === false) return Promise.resolve(true);
  return new Promise((ok) => {
    try {
      w.requestWriteAccess((allowed: boolean) => {
        if (allowed === true) sayHello(lang);
        ok(allowed === true);
      });
    } catch {
      ok(true); // the client cannot ask: do not stand in the way
    }
  });
}
