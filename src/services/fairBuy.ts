/**
 * Buying at the Winter Fair (server: 0080_winter_fair.sql).
 *  - coins: fair_buy charges the wallet and hands the item over in one transaction;
 *  - Stars: the server makes an order and an XTR invoice (Edge Function `payments`, action 'fair'); the item is handed over
 *    ONLY when the bot receives `successful_payment` (fair_payment_complete). Then we wait for it.
 * Window, prices and "already owned" are checked on the server.
 */
import { backendConfigured } from './config.ts';
import { db, getSession } from './supabase.ts';
import { tg } from './telegram.ts';

/** a fair item, a profile picture (services/avatars.ts) or a numbered board (0104): all are sold by the same order system */
export interface Buyable {
  kind: 'board' | 'frame' | 'piece' | 'avatar';
  id: string;
}

const live = () => backendConfigured && !!getSession()?.access_token;

export type FairBuyError = 'cancelled' | 'pending' | 'failed' | 'no_telegram' | 'closed' | 'owned' | 'no_coins' | 'sold_out';
export type FairBuyResult = { ok: true } | { ok: false; error: FairBuyError };

const fail = (error: FairBuyError): FairBuyResult => ({ ok: false, error });
function reason(msg: string): FairBuyError {
  if (/closed/.test(msg)) return 'closed';
  if (/owned/.test(msg)) return 'owned';
  if (/sold out/.test(msg)) return 'sold_out';
  if (/insufficient/.test(msg)) return 'no_coins';
  return 'failed';
}

export async function buyFairCoins(o: Buyable): Promise<FairBuyResult> {
  if (!live()) return fail('failed');
  try {
    await db.rpc('fair_buy', { p_kind: o.kind, p_id: o.id });
    return { ok: true };
  } catch (e) {
    return fail(reason(String((e as Error)?.message ?? e)));
  }
}

const owns = (o: Buyable) => db.rpc<string[]>('fair_mine').then((l) => l.includes(`${o.kind}:${o.id}`));

export async function buyFairStars(o: Buyable, lang: 'uz' | 'en'): Promise<FairBuyResult> {
  if (!tg?.openInvoice || !live()) return fail('no_telegram');
  const inv = await db
    .invokeFunction<{ ok: boolean; link?: string; error?: string }>('payments', { action: 'fair', kind: o.kind, id: o.id, lang })
    .catch((e: unknown) => ({ ok: false, link: undefined, error: String((e as Error)?.message ?? e) }));
  if (!inv?.ok || !inv.link) return fail(reason(String(inv?.error ?? '')));
  const status = await new Promise<string>((res) => tg!.openInvoice!(inv.link!, (st) => res(st)));
  if (status === 'cancelled') return fail('cancelled');
  if (status === 'failed') return fail('failed');
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    if (await owns(o).catch(() => false)) return { ok: true };
  }
  return fail('pending');
}
