/**
 * Event tickets (🎟) — kept on the server (migrations 0068/0069: event_tickets, event_me, event_enter).
 *
 * Rules agreed with the owner (11 Dec 2026):
 *  - every new player gets 5 free tickets once; there is no daily free ticket;
 *  - tickets are sold only for real money (Telegram Stars here, or so'm via @dameo_moderator — never inside the app),
 *    never for DAMEO Coins; DAMEO Pass Season 02 also gives some (Free Lv 6: 10, Premium Lv 4: 40);
 *  - packs: 50 = 2 900 so'm / 12 ⭐, 100 = 5 900 so'm / 25 ⭐ (main pack), 250 = 11 900 so'm / 50 ⭐ ("Eng foydali");
 *  - a game costs 1–2 tickets depending on the mode; "Meni qanchalar bilasan?" (online only) 5 from EACH player;
 *  - Event games give no coins and no rating (prizes come only from DAMEO itself, never from ticket money).
 * The server charges once per game pass, so a reload or a re-join never charges twice.
 */
import { useEffect, useState } from 'react';
import { db, getSession } from './supabase.ts';
import { backendConfigured } from './config.ts';
import { tg } from './telegram.ts';

export const TICKETS_EVENT = 'dameo:tickets';
export const START_TICKETS = 5;

export type TicketMode = 'quiz' | 'kings' | 'bomb' | 'fog' | 'reverse' | 'trivia' | 'choice' | 'wheel' | 'mine' | 'seyf';
export const TICKET_COST: Record<TicketMode, number> = { kings: 1, reverse: 1, quiz: 2, bomb: 2, fog: 2, trivia: 5, choice: 2, wheel: 2, mine: 2, seyf: 2 };

export interface TicketPack {
  id: 'p50' | 'p100' | 'p250';
  tickets: number;
  som: number;
  stars: number;
  best?: boolean;
  main?: boolean;
}
/** the server's _ticket_pack() has the same numbers */
export const TICKET_PACKS: TicketPack[] = [
  { id: 'p50', tickets: 50, som: 2_900, stars: 12 },
  { id: 'p100', tickets: 100, som: 5_900, stars: 25, main: true },
  { id: 'p250', tickets: 250, som: 11_900, stars: 50, best: true },
];

const live = () => backendConfigured && !!getSession()?.access_token;

let balance: number | null = null;
function setBalance(n: number) {
  balance = n;
  window.dispatchEvent(new Event(TICKETS_EVENT));
}

let loading: Promise<number> | null = null;
/** asks the server for my tickets (the first visit makes the wallet with the 5 free ones) */
export function refreshTickets(): Promise<number> {
  if (!live()) {
    if (balance === null) setBalance(START_TICKETS);
    return Promise.resolve(balance ?? START_TICKETS);
  }
  if (!loading)
    loading = db
      .rpc<{ tickets: number }>('event_me')
      .then((r) => {
        setBalance(r.tickets);
        return r.tickets;
      })
      .finally(() => (loading = null));
  return loading;
}

export const ticketBalance = () => balance ?? 0;
/** before the first answer from the server, let the player try (the server decides when the game starts) */
export const canPlay = (mode: TicketMode) => balance === null || balance >= TICKET_COST[mode];

export function newPass(): string {
  return Math.random().toString(36).slice(2, 10);
}

/** the pass as the server keeps it (event_entries.pass) */
export const serverPass = (pass: string) => (pass.startsWith('room:') ? pass : `b:${pass}`).slice(0, 64);

/**
 * Pays for one game. pass: the one-time id from the hub (vs the bot) or 'room:<CODE>:<player>' (online).
 * lvl: the bot's level — written down with the ticket, the weekly points depend on it (0094).
 * true = paid now or already paid for this pass; false = not enough tickets (or the server said no).
 */
export async function enterWithPass(mode: TicketMode, pass: string, lvl?: string): Promise<boolean> {
  const p = serverPass(pass);
  if (!live()) {
    // no server (demo build): free test play
    return true;
  }
  try {
    const r = await db.rpc<{ ok: boolean; tickets?: number; error?: string }>('event_enter', { p_mode: mode, p_pass: p, ...(lvl ? { p_lvl: lvl } : {}) });
    if (typeof r.tickets === 'number') setBalance(r.tickets);
    return r.ok;
  } catch {
    return false;
  }
}

/** Seyf's Lupa / 2x yurish (100 DAMEO Coins, once per game each — asking again for the same game is free) */
export async function payPower(pass: string, kind: 'lupa' | 'x2'): Promise<'ok' | 'coins' | 'failed'> {
  if (!live()) return 'ok';
  try {
    const r = await db.rpc<{ ok: boolean; error?: string }>('event_power', { p_pass: serverPass(pass), p_kind: kind });
    return r.ok ? 'ok' : r.error === 'coins' ? 'coins' : 'failed';
  } catch {
    return 'failed';
  }
}

export type BuyPackResult = { ok: true; tickets: number } | { ok: false; error: 'cancelled' | 'pending' | 'failed' | 'no_telegram' };
/**
 * Buy a pack with Telegram Stars: the server makes an order and an XTR invoice (Edge Function `payments`, action 'tickets');
 * the tickets are added ONLY when the bot receives `successful_payment` (ticket_payment_complete). Then we wait for them.
 */
export async function buyPack(id: TicketPack['id'], lang: 'uz' | 'en' = 'uz'): Promise<BuyPackResult> {
  if (!tg?.openInvoice || !live()) return { ok: false, error: 'no_telegram' };
  const before = balance ?? (await refreshTickets().catch(() => 0));
  const inv = await db.invokeFunction<{ ok: boolean; link?: string }>('payments', { action: 'tickets', pack: id, lang }).catch(() => null);
  if (!inv?.ok || !inv.link) return { ok: false, error: 'failed' };
  const status = await new Promise<string>((res) => tg!.openInvoice!(inv.link!, (st) => res(st)));
  if (status === 'cancelled') return { ok: false, error: 'cancelled' };
  if (status === 'failed') return { ok: false, error: 'failed' };
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const n = await refreshTickets().catch(() => before);
    if (n > before) return { ok: true, tickets: n };
  }
  return { ok: false, error: 'pending' };
}

/** live ticket count (loads from the server on first use; updates after every game / purchase) */
export function useTickets(): number {
  const [n, setN] = useState(ticketBalance);
  useEffect(() => {
    const on = () => setN(ticketBalance());
    window.addEventListener(TICKETS_EVENT, on);
    void refreshTickets().catch(() => undefined);
    return () => window.removeEventListener(TICKETS_EVENT, on);
  }, []);
  return n;
}
