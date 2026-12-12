/**
 * DAMEO Afsona + Prestige (beta).
 *
 * - A player whose rating reaches LEGEND_RATING (11 100) becomes an "Afsona" (Legend) with a numbered title
 *   (#001, #002, …). From then on the profile level stays at Level 100 forever — rated games no longer move it.
 * - Afsonas then climb a separate Prestige ladder (6 levels). Prestige points (PO) come only from counted
 *   live games against real players: win +2, win over a top-30 player +4, loss −1 (−2 while climbing to V and VI),
 *   draw 0. Not counted: bots / virtual players, games under 12 moves, more than 5 games a day with one opponent.
 * - Each level needs its own PO (500 → 8 000) plus a skill condition. A reached level is never lost; losses only
 *   take PO inside the current level (never below 0).
 *
 * Pure rules, no I/O: the server (draft: supabase/drafts/prestige.sql) must mirror them.
 */

export const LEGEND_RATING = 11_100;
export const PRESTIGE_MAX = 6;
export const MIN_MOVES = 12;
export const PAIR_DAILY_LIMIT = 5;
export const TOP_BONUS_RANK = 30;

export type Gate = 'none' | 'streak10' | 'beatTop10x3' | 'active20of30' | 'streak20' | 'seasonTop3';

export interface PrestigeTier {
  level: number; // 1..6
  key: 'titan' | 'imperator' | 'abadiy' | 'samoviy' | 'oliy' | 'mutlaq';
  /** PO needed inside this level */
  need: number;
  gate: Gate;
}

export const TIERS: PrestigeTier[] = [
  { level: 1, key: 'titan', need: 500, gate: 'none' },
  { level: 2, key: 'imperator', need: 1_000, gate: 'streak10' },
  { level: 3, key: 'abadiy', need: 2_000, gate: 'beatTop10x3' },
  { level: 4, key: 'samoviy', need: 3_500, gate: 'active20of30' },
  { level: 5, key: 'oliy', need: 5_500, gate: 'streak20' },
  { level: 6, key: 'mutlaq', need: 8_000, gate: 'seasonTop3' },
];

export const TOTAL_PO = TIERS.reduce((a, t) => a + t.need, 0); // 20 500

export interface PrestigeState {
  /** Afsona number (1 = the first player ever to reach Level 100) */
  legendNo: number;
  /** epoch ms when the player became an Afsona */
  legendAt: number;
  /** reached Prestige level, 0..6 (0 = Afsona, no Prestige yet) */
  level: number;
  /** PO collected inside the current level (toward the next one) */
  points: number;
  curStreak: number;
  /** best win streak of counted games since becoming an Afsona */
  bestStreak: number;
  /** distinct top-10 players beaten (ids) */
  top10Beaten: string[];
  /** Tashkent calendar days (YYYY-MM-DD) with at least one counted game, newest last (kept ≤ 60) */
  activeDays: string[];
  /** set by the season-end job when the player finished a season in the Top 3 */
  seasonTop3: boolean;
}

export interface CountedGame {
  result: 'win' | 'loss' | 'draw';
  /** live game against a real player (not a bot or virtual player) */
  vsHuman: boolean;
  moves: number;
  opponentId: string;
  /** opponent's leaderboard rank before the game (null = unknown) */
  opponentRank: number | null;
  /** how many games with this opponent today, this one included (Tashkent day) */
  pairGamesToday: number;
  ts: number;
}

export const newLegend = (legendNo: number, at: number): PrestigeState => ({
  legendNo,
  legendAt: at,
  level: 0,
  points: 0,
  curStreak: 0,
  bestStreak: 0,
  top10Beaten: [],
  activeDays: [],
  seasonTop3: false,
});

/** Tashkent (UTC+5, no DST) calendar day */
export const tashkentDay = (ts: number) => new Date(ts + 5 * 3_600_000).toISOString().slice(0, 10);

export const counts = (g: CountedGame) => g.vsHuman && g.moves >= MIN_MOVES && g.pairGamesToday <= PAIR_DAILY_LIMIT;

/** PO for one game, given the Prestige level the player has already reached */
export function pointsFor(g: CountedGame, reached: number): number {
  if (!counts(g)) return 0;
  if (g.result === 'win') return g.opponentRank !== null && g.opponentRank <= TOP_BONUS_RANK ? 4 : 2;
  if (g.result === 'loss') return reached >= 4 ? -2 : -1;
  return 0;
}

export const nextTier = (s: Pick<PrestigeState, 'level'>): PrestigeTier | null => TIERS[s.level] ?? null;

export function activeDaysIn30(s: Pick<PrestigeState, 'activeDays'>, now: number): number {
  const from = tashkentDay(now - 29 * 86_400_000);
  return new Set(s.activeDays.filter((d) => d >= from)).size;
}

export interface GateProgress {
  gate: Gate;
  done: boolean;
  have: number;
  want: number;
}

export function gateProgress(s: PrestigeState, gate: Gate, now: number): GateProgress {
  switch (gate) {
    case 'none':
      return { gate, done: true, have: 0, want: 0 };
    case 'streak10':
      return { gate, done: s.bestStreak >= 10, have: Math.min(10, s.bestStreak), want: 10 };
    case 'streak20':
      return { gate, done: s.bestStreak >= 20, have: Math.min(20, s.bestStreak), want: 20 };
    case 'beatTop10x3':
      return { gate, done: s.top10Beaten.length >= 3, have: Math.min(3, s.top10Beaten.length), want: 3 };
    case 'active20of30': {
      const n = activeDaysIn30(s, now);
      return { gate, done: n >= 20, have: Math.min(20, n), want: 20 };
    }
    case 'seasonTop3':
      return { gate, done: s.seasonTop3, have: s.seasonTop3 ? 1 : 0, want: 1 };
  }
}

/** Promote while the PO and the condition of the next level are both met (carry-over PO stays). */
export function settle(s: PrestigeState, now: number): PrestigeState {
  let out = s;
  for (;;) {
    const tier = nextTier(out);
    if (!tier || out.points < tier.need || !gateProgress(out, tier.gate, now).done) break;
    out = { ...out, level: tier.level, points: out.points - tier.need };
  }
  if (out.level >= PRESTIGE_MAX) out = { ...out, points: 0 };
  return out;
}

export interface ApplyResult {
  state: PrestigeState;
  delta: number;
  promotedTo: number | null;
}

/** Applies one finished game. Uncounted games change nothing. */
export function applyGame(s: PrestigeState, g: CountedGame): ApplyResult {
  if (!counts(g)) return { state: s, delta: 0, promotedTo: null };
  const delta = s.level >= PRESTIGE_MAX ? 0 : pointsFor(g, s.level);
  const curStreak = g.result === 'win' ? s.curStreak + 1 : 0;
  const day = tashkentDay(g.ts);
  const activeDays = s.activeDays.includes(day) ? s.activeDays : [...s.activeDays, day].slice(-60);
  const top10Beaten =
    g.result === 'win' && g.opponentRank !== null && g.opponentRank <= 10 && !s.top10Beaten.includes(g.opponentId)
      ? [...s.top10Beaten, g.opponentId]
      : s.top10Beaten;
  const next: PrestigeState = {
    ...s,
    points: Math.max(0, s.points + delta),
    curStreak,
    bestStreak: Math.max(s.bestStreak, curStreak),
    activeDays,
    top10Beaten,
  };
  const settled = settle(next, g.ts);
  // delta = PO actually earned or lost by this game (a loss can't take more than the level holds)
  return { state: settled, delta: Math.max(-s.points, delta) || 0, promotedTo: settled.level > s.level ? settled.level : null };
}

/** 0..1 progress of the PO bar toward the next level (1 at the top level) */
export function levelProgress(s: Pick<PrestigeState, 'level' | 'points'>): number {
  const tier = nextTier(s);
  return tier ? Math.min(1, s.points / tier.need) : 1;
}

/** "Afsona #007" */
export const legendTag = (no: number) => `#${String(no).padStart(3, '0')}`;

/** how close a non-legend is to Level 100 (0..1) */
export const legendClose = (rating: number) => Math.max(0, Math.min(1, rating / LEGEND_RATING));

/** Days until Mutlaq at a steady net PO per day (for the planning note in the UI and the docs). */
export function daysToMax(netPerDay: number): number | null {
  return netPerDay > 0 ? Math.ceil(TOTAL_PO / netPerDay) : null;
}
