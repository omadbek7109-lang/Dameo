import { cached, invalidateCache } from './cache.ts';
import type { Player } from '../types/models.ts';
import { legendBoard, loadLegends } from './legends.ts';
import { appActive } from './telegram.ts';
import { backendConfigured } from './config.ts';
import { DEMO_PLAYERS, isOnline } from './demoData.ts';
import { db, subscribeBroadcast, subscribeChanges, subscribeLive, type ConnectionState } from './supabase.ts';

export type RankedPlayer = Player & { rank: number };
export type Scope = 'all' | 'friends' | 'top100';

export interface LeaderboardQuery {
  scope: Scope;
  search: string;
  page: number; // 0-based
  pageSize: number;
}
export interface LeaderboardPage {
  rows: RankedPlayer[];
  total: number;
  updatedAt: number;
  source: 'demo' | 'live';
  /** the current player's row, if present */
  me?: RankedPlayer;
}

interface DbRow {
  id: string;
  username: string;
  avatar: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  last_seen: string;
  country: string | null;
  last_delta: number | null;
  rank: number;
}

export const fromRow = (r: Omit<DbRow, 'rank'> & { rank?: number }): Player => ({
  id: r.id,
  username: r.username,
  avatar: r.avatar,
  rating: r.rating,
  wins: r.wins,
  losses: r.losses,
  draws: r.draws,
  lastSeen: new Date(r.last_seen).getTime(),
  country: r.country ?? undefined,
  lastDelta: r.last_delta ?? undefined,
});

export function rankAll(players: Player[]): RankedPlayer[] {
  return [...players]
    .sort((a, b) => b.rating - a.rating || b.wins - a.wins || a.username.localeCompare(b.username))
    .map((p, i) => ({ ...p, rank: i + 1 }));
}

export interface LeaderboardContext {
  me: Player | null;
  friendIds: string[];
}

export async function fetchLeaderboard(q: LeaderboardQuery, ctx: LeaderboardContext): Promise<LeaderboardPage> {
  if (!backendConfigured) {
    const pool = ctx.me ? [...DEMO_PLAYERS, ctx.me] : DEMO_PLAYERS;
    let ranked = rankAll(pool);
    const me = ctx.me ? ranked.find((p) => p.id === ctx.me!.id) : undefined;
    if (q.scope === 'top100') ranked = ranked.slice(0, 100);
    if (q.scope === 'friends') ranked = ranked.filter((p) => ctx.friendIds.includes(p.id) || p.id === ctx.me?.id);
    const s = q.search.trim().toLowerCase();
    if (s) ranked = ranked.filter((p) => p.username.toLowerCase().includes(s));
    const start = q.page * q.pageSize;
    return { rows: ranked.slice(start, start + q.pageSize), total: ranked.length, updatedAt: Date.now(), source: 'demo', me };
  }
  // the same page for 15 s (leaderboard_page is one of the heavier reads; a rating change invalidates it)
  const { rows, total } = await cached(`lb:${q.scope}:${q.search.trim()}:${q.page}:${q.pageSize}`, 15_000, () => (q.scope === 'top100' ? top100Rows(q) : liveRows(q)));
  let me: RankedPlayer | undefined;
  if (ctx.me) {
    const mine = await cached(`lb:me:${ctx.me.id}:${ctx.me.rating}`, 15_000, () => db.select<DbRow>('leaderboard', { filter: { id: `eq.${ctx.me!.id}` }, limit: 1 }));
    if (mine[0]) me = { ...fromRow(mine[0]), rank: mine[0].rank };
    if (q.scope === 'top100') {
      const tops = await top100Legends();
      const mineLegend = tops.find((p) => p.id === ctx.me!.id);
      if (mineLegend) me = mineLegend;
      else if (me && me.rank + tops.length <= 100) me = { ...me, rank: me.rank + tops.length };
    }
  }
  return { rows, total, updatedAt: Date.now(), source: 'live', me };
}

async function liveRows(q: LeaderboardQuery): Promise<{ rows: RankedPlayer[]; total: number }> {
  const res = await db.rpc<Array<DbRow & { total_count: number }>>('leaderboard_page', {
    p_scope: q.scope,
    p_search: q.search.trim(),
    p_limit: q.pageSize,
    p_offset: q.page * q.pageSize,
  });
  return { rows: res.map((r) => ({ ...fromRow(r), rank: r.rank })), total: res[0]?.total_count ?? 0 };
}

/**
 * Top 100 = the Afsonas first (#1 …), then the normal rating, its places moved down by the number of Afsonas.
 * The general list ("Umumiy") never shows Afsonas: the server's leaderboard leaves them out.
 * `normal(offset, limit)` reads the normal rating (already filtered by the search).
 */
export async function mergeTop100(
  q: Pick<LeaderboardQuery, 'search' | 'page' | 'pageSize'>,
  tops: RankedPlayer[],
  normal: (offset: number, limit: number) => Promise<{ rows: RankedPlayer[]; total: number }>,
): Promise<{ rows: RankedPlayer[]; total: number }> {
  const s = q.search.trim().toLowerCase();
  const head = tops.filter((p) => p.rank <= 100 && (!s || p.username.toLowerCase().includes(s)));
  const start = q.page * q.pageSize;
  const end = Math.min(start + q.pageSize, 100);
  const first = head.slice(start, end);
  const limit = Math.max(0, end - start - first.length);
  const rest = await normal(Math.max(0, start - head.length), Math.max(1, limit)); // at least 1 row: it carries the total
  const rows = rest.rows.slice(0, limit).map((p) => ({ ...p, rank: p.rank + tops.length }));
  return { rows: [...first, ...rows.filter((p) => p.rank <= 100)], total: Math.min(100, head.length + rest.total) };
}

/** the Afsonas as rating rows (wins / losses / last seen come from their profiles) */
function top100Legends(): Promise<RankedPlayer[]> {
  return cached('lb:legends', 60_000, async () => {
    await loadLegends();
    const list = legendBoard();
    if (!list.length) return [];
    const rows = await db.select<DbRow>('profiles', { filter: { id: `in.(${list.map((e) => e.player.id).join(',')})` } });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return list.map((e, i) => {
      const r = byId.get(e.player.id);
      return { ...(r ? fromRow(r) : e.player), lastDelta: undefined, rank: i + 1 }; // their rating is locked: no +/- shown
    });
  });
}

const top100Rows = async (q: LeaderboardQuery) =>
  mergeTop100(q, await top100Legends(), async (offset, limit) => {
    const res = await db.rpc<Array<DbRow & { total_count: number }>>('leaderboard_page', { p_scope: 'top100', p_search: q.search.trim(), p_limit: limit, p_offset: offset });
    return { rows: res.map((r) => ({ ...fromRow(r), rank: r.rank })), total: res[0]?.total_count ?? 0 };
  });

/** Subscribe to rating changes; callback is debounced. Returns an unsubscribe function. */
export function subscribeLeaderboard(onUpdate0: () => void, onStatus?: (s: ConnectionState) => void, relevant?: (r: { id: string; rating: number }) => boolean): () => void {
  const onUpdate = () => {
    invalidateCache('lb:');
    onUpdate0();
  };
  if (!backendConfigured) return () => {};
  let t: any;
  let last = 0;
  // every player's presence heartbeat updates their profile row once a minute: refetch only when a
  // rating (or name/avatar) actually changed, and not more often than every 5 s
  const seen = new Map<string, string>();
  const soon = () => {
    clearTimeout(t);
    t = setTimeout(() => {
      last = Date.now();
      onUpdate();
    }, Math.max(400, 5000 - (Date.now() - last)));
  };
  const status = (s: ConnectionState) => {
    onStatus?.(s);
    if (s === 'open') onUpdate(); // catch up after a reconnect
  };
  const sub = subscribeLive({
    changes: () =>
      subscribeChanges(
        'public:leaderboard',
        [{ table: 'profiles', event: 'UPDATE' }],
        (e) => {
          const r = e.record as { id: string; rating: number; wins?: number; losses?: number; draws?: number; username?: string; avatar?: string };
          const sig = `${r.rating}|${r.wins}|${r.losses}|${r.draws}|${r.username}|${r.avatar}`;
          const prev = seen.get(r.id);
          seen.set(r.id, sig);
          if (prev === sig) return;
          if (prev === undefined && relevant && !relevant(r)) return;
          soon();
        },
        status,
      ),
    // Broadcast: the server announces only real rating/name/avatar changes (never the presence heartbeat)
    broadcast: () => subscribeBroadcast('lb', (ev) => ev === 'lb' && soon(), status),
  });
  return () => {
    clearTimeout(t);
    sub.close();
  };
}

export async function onlineCount(): Promise<number> {
  if (!backendConfigured) return DEMO_PLAYERS.filter((p) => isOnline(p)).length;
  const since = new Date(Date.now() - 2 * 60_000).toISOString();
  const { total } = await db.selectWithCount('profiles', { select: 'id', filter: { last_seen: `gte.${since}` }, limit: 1 });
  return total;
}

export async function recentlyActive(limit = 6): Promise<Player[]> {
  if (!backendConfigured) return [...DEMO_PLAYERS].sort((a, b) => b.lastSeen - a.lastSeen).slice(0, limit);
  const rows = await db.select<DbRow>('profiles', { order: 'last_seen.desc', limit });
  return rows.map(fromRow);
}

/** Heartbeat for online presence: updates only the caller's own last_seen via RPC. */
export function startPresence(): () => void {
  if (!backendConfigured) return () => {};
  const beat = () => {
    if (appActive() && navigator.onLine) db.rpc('touch_presence').catch(() => {});
  };
  beat();
  const id = setInterval(beat, 90_000); // online window is 2 min
  document.addEventListener('visibilitychange', beat);
  window.addEventListener('online', beat);
  return () => {
    clearInterval(id);
    document.removeEventListener('visibilitychange', beat);
    window.removeEventListener('online', beat);
  };
}
