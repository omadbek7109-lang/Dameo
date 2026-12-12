/**
 * "Reytingni 1200 ga qaytarish" (0076): below 1200 → back to 1200 for 25 Telegram Stars, once every 30 days.
 * The server makes the order + XTR invoice (Edge Function `payments`, action 'rating_reset'); the rating changes ONLY
 * when the bot receives `successful_payment` (rating_reset_complete). Then we wait for it.
 */
import { backendConfigured } from './config.ts';
import { db, getSession } from './supabase.ts';
import { tg } from './telegram.ts';

export interface RatingResetInfo {
  rating: number;
  target: number;
  price: number;
  eligible: boolean;
  next_at: string | null;
}
export const RATING_RESET_PRICE = 25;
export const RATING_RESET_TARGET = 1200;

const live = () => backendConfigured && !!getSession()?.access_token;
export const ratingResetInfo = () => db.rpc<RatingResetInfo | null>('rating_reset_info');

export type RatingResetResult =
  | { ok: true; rating: number }
  | { ok: false; error: 'cancelled' | 'pending' | 'failed' | 'no_telegram' | 'too-soon' | 'not-below'; nextAt?: string | null };

export async function buyRatingReset(lang: 'uz' | 'en' = 'uz'): Promise<RatingResetResult> {
  if (!tg?.openInvoice || !live()) return { ok: false, error: 'no_telegram' };
  const inv = await db
    .invokeFunction<{ ok: boolean; link?: string; error?: string }>('payments', { action: 'rating_reset', lang })
    .catch((e: unknown) => ({ ok: false, error: /too-soon/.test(String(e)) ? 'too-soon' : /not-below/.test(String(e)) ? 'not-below' : 'failed' }));
  if (!inv?.ok || !('link' in inv) || !inv.link) {
    const err = (inv as { error?: string })?.error;
    if (err === 'too-soon' || err === 'not-below') {
      const info = await ratingResetInfo().catch(() => null);
      return { ok: false, error: err, nextAt: info?.next_at ?? null };
    }
    return { ok: false, error: 'failed' };
  }
  const link = inv.link;
  const status = await new Promise<string>((res) => tg!.openInvoice!(link, (st) => res(st)));
  if (status === 'cancelled') return { ok: false, error: 'cancelled' };
  if (status === 'failed') return { ok: false, error: 'failed' };
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const info = await ratingResetInfo().catch(() => null);
    if (info && info.rating >= RATING_RESET_TARGET) return { ok: true, rating: info.rating };
  }
  return { ok: false, error: 'pending' };
}
