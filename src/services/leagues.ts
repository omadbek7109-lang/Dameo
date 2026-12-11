/**
 * Leagues — a name and a shield colour for a rating band. Pure arithmetic on the rating the app already has, so it costs
 * the server nothing. Bands (beta, 11 Dec): Bronze <1500, Silver 1500, Gold 2200, Platinum 3200, Diamond 5000, Master 8000+.
 */
export type LeagueKey = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'master';

export interface League {
  key: LeagueKey;
  /** lowest rating of the band */
  min: number;
  /** lowest rating of the next band, null for the top one */
  next: number | null;
  /** shield colours: light, mid, dark */
  colors: [string, string, string];
}

const BANDS: Array<Omit<League, 'next'>> = [
  { key: 'bronze', min: 0, colors: ['#ffd2a6', '#d98a4e', '#7a3f16'] },
  { key: 'silver', min: 1500, colors: ['#ffffff', '#c3cedd', '#5b6b82'] },
  { key: 'gold', min: 2200, colors: ['#fff3b0', '#f2c24a', '#9a6408'] },
  { key: 'platinum', min: 3200, colors: ['#e6fffb', '#6ee7d8', '#0f766e'] },
  { key: 'diamond', min: 5000, colors: ['#e0f2ff', '#7cc4ff', '#1d4ed8'] },
  { key: 'master', min: 8000, colors: ['#ffe4f1', '#e879c6', '#7e1d6b'] },
];

export const LEAGUES: League[] = BANDS.map((b, i) => ({ ...b, next: BANDS[i + 1]?.min ?? null }));

export function leagueOf(rating: number): League {
  let out = LEAGUES[0];
  for (const l of LEAGUES) if (rating >= l.min) out = l;
  return out;
}

/** "Top N%" for a rank among `total` players (at least 1%). */
export function topPercent(rank: number | null | undefined, total: number | null | undefined): number | null {
  if (!rank || !total) return null;
  return Math.max(1, Math.ceil((rank / total) * 100));
}

/** Next league and how far it is: points left and 0..1 progress inside the current band (null at the top). */
export function leagueProgress(rating: number): { next: League; left: number; frac: number } | null {
  const cur = leagueOf(rating);
  if (cur.next == null) return null;
  const next = LEAGUES.find((l) => l.min === cur.next)!;
  const span = cur.next - cur.min;
  const lo = cur.key === 'bronze' ? 1200 : cur.min; // everyone starts at 1200
  const frac = Math.min(1, Math.max(0, (rating - lo) / (cur.next - lo || span)));
  return { next, left: Math.max(0, cur.next - rating), frac };
}
