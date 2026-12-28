/**
 * Weekly rating of the Event games and the title "Hafta qiroli" — kept on the server (migration 0094).
 * Monday to Sunday, Tashkent time. A win against the bot: easy 1, medium 2, hard 3 points; a friend online 3; a draw 1; a loss 0.
 * No daily limit; with the same player only the first 5 games of a day count. One paid game gives one result, once.
 * The first place of the week wears the title for the next week: his whole player row is gold (components/WeekKing.tsx).
 */
import { useEffect, useState } from 'react';
import { backendConfigured } from './config.ts';
import { db, getSession } from './supabase.ts';

/** the server's event_result() has the same numbers */
export const BOT_POINTS = { easy: 1, medium: 2, hard: 3 } as const;
export const FRIEND_POINTS = 3;
export const DRAW_POINTS = 1;
export const FRIEND_GAMES = 5;

export type GameResult = 'win' | 'draw' | 'loss';
export interface Gain {
  points: number;
  total: number;
  /** why a game gave nothing: limit (5 games with this friend today), again (the page was reloaded) … */
  why: string | null;
}

export interface WeekRow {
  id: string;
  name: string;
  avatar: string;
  points: number;
  wins: number;
  rank: number;
}
export interface Week {
  endsAt: number;
  players: number;
  me: { points: number; today: number; wins: number; rank: number | null };
  top: WeekRow[];
  last: { id: string; name: string; avatar: string; points: number } | null;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** a finished game, by the pass its ticket was taken with. Tried again when the connection is bad; the server counts it once. */
export async function reportResult(pass: string, result: GameResult): Promise<Gain | null> {
  if (!backendConfigured || !getSession()?.access_token) return null;
  for (const pause of [0, 1500, 4000, 9000]) {
    if (pause) await wait(pause);
    try {
      const r = await db.rpc<{ ok: boolean; points?: number; total?: number; why?: string | null }>('event_result', { p_pass: pass.slice(0, 64), p_result: result });
      return r.ok ? { points: Number(r.points ?? 0), total: Number(r.total ?? 0), why: r.why ?? null } : null;
    } catch {
      /* again */
    }
  }
  return null;
}

export async function loadWeek(): Promise<Week> {
  const t0 = Date.now();
  const r = await db.rpc<{ ends_at: number; now: number; players: number; me: Week['me'] | null; top: WeekRow[]; last: Week['last'] }>('event_week');
  // the server's clock, not the phone's
  return { endsAt: t0 + (Number(r.ends_at) - Number(r.now)), players: r.players, me: r.me ?? { points: 0, today: 0, wins: 0, rank: null }, top: r.top ?? [], last: r.last ?? null };
}

/* ---------------------------------------------------------------- the title */
const EVENT = 'dameo:weekking';
let king: string | null = null;
let times: Record<string, number> = {};
let loadedAt = 0;
let until = Infinity;
let loading: Promise<void> | null = null;

export function loadTitle(): Promise<void> {
  if (!backendConfigured) return Promise.resolve();
  if (Date.now() - loadedAt < 10 * 60_000 && Date.now() < until) return Promise.resolve();
  if (!loading)
    loading = db
      .rpc<{ king: string | null; ends_at: number; times: Record<string, number> }>('event_title')
      .then((r) => {
        king = r?.king ?? null;
        times = r?.times ?? {};
        loadedAt = Date.now();
        // right after midnight on Monday the new winner is not written yet: ask again a little later, not at every render
        until = Math.max(Number(r?.ends_at) || Infinity, Date.now() + 60_000);
        window.dispatchEvent(new Event(EVENT));
      })
      .catch(() => {
        loadedAt = Date.now() - 9 * 60_000; // no connection, or a server without 0094: again in a minute
      })
      .finally(() => (loading = null));
  return loading;
}
export const weekKing = () => king;
export const kingTimes = (userId: string) => times[userId] ?? 0;

/** the id of the player who wears "Hafta qiroli" now; re-renders when it arrives or changes */
export function useWeekKing(): string | null {
  const [v, setV] = useState(king);
  useEffect(() => {
    const on = () => setV(king);
    window.addEventListener(EVENT, on);
    on();
    void loadTitle();
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return v;
}
