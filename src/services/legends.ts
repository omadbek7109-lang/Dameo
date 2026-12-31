/**
 * Afsonalar (Legends) — from the server (migration 0071: prestige, prestige_board).
 * The board is small (only players who reached Level 100), so it is loaded once and kept here; legendOf() answers
 * synchronously for badges after names, and useLegends() re-renders when the board arrives or changes.
 * Rules: ./prestige.ts (the server mirrors them).
 */
import { useEffect, useState } from 'react';
import type { Player } from '../types/models.ts';
import { db } from './supabase.ts';
import { backendConfigured } from './config.ts';
import { LEGEND_RATING, type PrestigeState } from './prestige.ts';

/** Players who own a hand-drawn Afsona frame (the number → artwork). Others get the drawn-in-code frame. */
export const LEGEND_ART: Record<number, string> = { 1: 'frames/afsona-001.webp' };
/** Personal frames given to one player by id. cx, cy, r: the avatar circle in the square art (fractions of its width). */
export const LEGEND_ART_BY_ID: Record<string, { src: string; cx: number; cy: number; r: number }> = {
  // Gofur1984: blue and gold, his name is part of the picture
  '32db0b34-9dc0-4001-8711-a94aa6688d49': { src: 'frames/afsona-gofur.webp', cx: 0.5007, cy: 0.4949, r: 0.303 },
  // Nazir_Aka_1101: emerald and gold, "Nazir Aka" on the ribbon
  '959f198e-739f-4a25-a714-4e628fb819aa': { src: 'frames/afsona-nazir.webp', cx: 0.5007, cy: 0.4949, r: 0.303 },
  // TRONY: ruby and gold (shows by itself once he reaches Level 100)
  'b7f78b24-82db-42d1-8017-1d4d26f80310': { src: 'frames/afsona-trony.webp', cx: 0.5007, cy: 0.4949, r: 0.303 },
  // Xurshid: turquoise (feruza) and gold
  'a3d80120-d934-49cb-8810-fbdd02fbad60': { src: 'frames/afsona-xurshid.webp', cx: 0.5007, cy: 0.4949, r: 0.303 },
};

export interface LegendEntry {
  player: Player;
  state: PrestigeState;
}

interface ServerLegend {
  user_id: string;
  username: string;
  avatar: string;
  rating: number;
  legend_no: number;
  legend_at: number;
  level: number;
  points: number;
  cur_streak: number;
  best_streak: number;
  top10: number;
  active30: number;
  season_top3: boolean;
}
interface ServerBoard {
  legends: ServerLegend[];
  closest: Array<{ user_id: string; username: string; avatar: string; rating: number }>;
}

const EVENT = 'dameo:legends';
let legends: LegendEntry[] = [];
let closest: Player[] = [];
let byId = new Map<string, PrestigeState>();
let loadedAt = 0;
let loading: Promise<void> | null = null;

const player = (id: string, username: string, avatar: string, rating: number): Player => ({
  id, username, avatar, rating, wins: 0, losses: 0, draws: 0, lastSeen: 0,
});
/** the server sends counts; the rules code wants lists — fill them so gateProgress() reads the right numbers */
const toState = (s: ServerLegend): PrestigeState => {
  const day = (k: number) => new Date(Date.now() - k * 86_400_000 + 5 * 3_600_000).toISOString().slice(0, 10);
  return {
    legendNo: s.legend_no,
    legendAt: s.legend_at,
    level: s.level,
    points: s.points,
    curStreak: s.cur_streak,
    bestStreak: s.best_streak,
    top10Beaten: Array.from({ length: s.top10 }, (_, i) => `top10-${i}`),
    activeDays: Array.from({ length: s.active30 }, (_, i) => day(i)),
    seasonTop3: s.season_top3,
  };
};

export function loadLegends(force = false): Promise<void> {
  if (!backendConfigured) return Promise.resolve();
  if (!force && Date.now() - loadedAt < 60_000) return Promise.resolve();
  if (!loading)
    loading = db
      .rpc<ServerBoard>('prestige_board')
      .then((b) => {
        legends = (b?.legends ?? []).map((s) => ({ player: player(s.user_id, s.username, s.avatar, s.rating), state: toState(s) }));
        closest = (b?.closest ?? []).map((p) => player(p.user_id, p.username, p.avatar, p.rating));
        byId = new Map(legends.map((e) => [e.player.id, e.state]));
        loadedAt = Date.now();
        window.dispatchEvent(new Event(EVENT));
      })
      .catch(() => undefined)
      .finally(() => (loading = null));
  return loading;
}

export function legendOf(playerId: string | null | undefined): PrestigeState | null {
  return (playerId && byId.get(playerId)) || null;
}
export const isLegend = (p: Pick<Player, 'id' | 'rating'>) => !!legendOf(p.id) || p.rating >= LEGEND_RATING;

/** Legends sorted by Prestige level, then PO, then the Afsona number (the server sorts the same way). */
export const legendBoard = (_pool?: Player[]): LegendEntry[] => legends;
/** The highest-rated players who are not Afsonas yet. */
export const closestToLegend = (_pool?: Player[], n = 5): Player[] => closest.slice(0, n);

/** re-render when the board arrives; loads it on first use */
export function useLegends(): number {
  const [v, setV] = useState(loadedAt);
  useEffect(() => {
    const on = () => setV(loadedAt);
    window.addEventListener(EVENT, on);
    void loadLegends();
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return v;
}
