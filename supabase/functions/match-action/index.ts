// Edge Function `match-action` (Deno). The ONLY way moves, resignations and results reach the database.
// - Replays the stored game with the same engine as the client and rejects illegal moves.
// - In games against the server bot it computes and stores the bot's reply (the client never plays the bot's moves).
// - Applies the rating (±5) exactly once via the service-role-only SQL function apply_match_result.
// - Player-vs-player games are timed: clock_take_turn (SQL, atomic) checks the 30 s move limit and the player's
//   clock before a move is stored, charges the mover and starts the opponent's clock. Out of time → refused + game lost.
// - Virtual opponents (matches.virtual_id): timed on both sides. After the player's move the server plans the bot's move
//   AND its thinking time (bot_pending / bot_due_at); action 'bot' commits it when due (SQL virtual_commit charges exactly
//   the planned time to the bot's clock). If the app is gone, the 15 s sweep commits it instead.
// - Practice bot (vs_bot without virtual_id): its reply is normally stored in the same request as the player's move. If that
//   request died in between (worker restarted, database hiccup), the game would wait for the bot forever — so a retried
//   move and action 'bot' both play the missing reply (botReplyNow; the (match_id, ply) key blocks doubles).
// - Slow internet: the app sends think_ms (how long the player really thought) and the expected ply. The clock is
//   charged up to the moment the request ARRIVED here (not after our own work), and up to 3 s of network delay per move
//   is given back (SQL clock_take_turn_lag). A retried request for a move that is already stored answers ok (idempotent).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { playMove, replay } from '../_shared/engine/index.ts';
import type { GameResult, GameState } from '../_shared/engine/index.ts';
import { chooseMove, noviceMove, type Difficulty } from '../_shared/bot/ai.ts';
import { planVirtualMove, type VirtualLevel, type VirtualStyle } from '../_shared/bot/virtual.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const BOT_TIME: Record<Difficulty, number> = { easy: 150, medium: 450, hard: 700 };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
  const arrivedAt = new Date().toISOString(); // the move reached the server now; our own work below is not the player's time

  const url = Deno.env.get('SUPABASE_URL')!;
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: userData, error: authErr } = await userClient.auth.getUser();
  if (authErr || !userData.user) return json({ ok: false, error: 'unauthorized' }, 401);
  const uid = userData.user.id;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'bad-json' }, 400);
  }
  const { action, match_id } = body ?? {};
  if (typeof match_id !== 'string' || !['move', 'resign', 'bot'].includes(action)) return json({ ok: false, error: 'bad-request' }, 400);

  const { data: match } = await admin.from('matches').select('*').eq('id', match_id).maybeSingle();
  if (!match) return json({ ok: false, error: 'not-found' }, 404);
  if (uid !== match.white_id && uid !== match.black_id) return json({ ok: false, error: 'forbidden' }, 403);
  if (match.status !== 'active') return json({ ok: false, error: 'not-active' }, 409);
  const myColor = uid === match.white_id ? 'w' : 'b';

  const finish = async (result: 'white' | 'black' | 'draw', reason: string, moveCount: number) => {
    const { data: upd } = await admin
      .from('matches')
      .update({ status: 'finished', result, result_reason: reason, move_count: moveCount, ended_at: new Date().toISOString() })
      .eq('id', match_id)
      .eq('status', 'active')
      .select('id');
    if (upd && upd.length > 0 && match.rated) await admin.rpc('apply_match_result', { p_match: match_id });
  };
  const finishIfOver = async (r: GameResult, plies: number) => {
    if (r.status === 'won') await finish(r.winner === 'w' ? 'white' : 'black', r.reason, plies);
    else if (r.status === 'draw') await finish('draw', r.reason, plies);
  };

  type Reply = { ply: number; from: number; path: number[] };
  // practice bot: choose and store its move for this position; two requests at once → the one already stored is returned
  const botReplyNow = async (st: GameState, ply: number): Promise<{ bot: Reply; state: GameState } | null> => {
    const level = match.bot_level as Difficulty;
    const m = chooseMove(st, level, { timeMs: BOT_TIME[level] ?? 400 });
    if (!m) return null;
    let mv = { from: m.from, path: m.path as number[] };
    for (let attempt = 0; attempt < 3; attempt++) {
      const { error } = await admin.from('match_moves').insert({ match_id, ply, from_sq: mv.from, path: mv.path });
      if (!error) break;
      const { data: row } = await admin.from('match_moves').select('from_sq, path').eq('match_id', match_id).eq('ply', ply).maybeSingle();
      if (row) {
        mv = { from: row.from_sq, path: row.path as number[] };
        break;
      }
      console.error('[match-action] bot move not stored', match_id, ply, attempt, error.message);
      if (attempt === 2) return null;
      await new Promise((res) => setTimeout(res, 150 * (attempt + 1)));
    }
    const applied = playMove(st, mv.from, mv.path);
    return applied.ok ? { bot: { ply, from: mv.from, path: mv.path }, state: applied.state } : null;
  };
  // practice bot: the stored game waits for the bot (or for its result) → finish what the broken request left undone
  const healBotGame = async (st: GameState, plies: number) => {
    const r = st.result.status === 'playing' && st.turn !== myColor ? await botReplyNow(st, plies) : null;
    const state = r?.state ?? st;
    const count = plies + (r ? 1 : 0);
    await admin.from('matches').update({ move_count: count }).eq('id', match_id).lt('move_count', count);
    await finishIfOver(state.result, count);
    return { bot: r?.bot ?? null, state };
  };

  // ---- practice bot: the app is still waiting for its reply → play it now
  if (action === 'bot' && match.vs_bot && !match.virtual_id) {
    const { data: rows, error } = await admin.from('match_moves').select('ply, from_sq, path').eq('match_id', match_id).order('ply', { ascending: true });
    if (error) return json({ ok: false, error: 'server' }, 500);
    const stored = (rows ?? []).map((r: any) => ({ from: r.from_sq, path: r.path as number[] }));
    const replayed = replay(stored);
    if (!replayed.ok) return json({ ok: false, error: 'corrupt-game' }, 500);
    if (replayed.state.result.status === 'playing' && replayed.state.turn === myColor) return json({ ok: false, error: 'conflict' }, 409); // it has already moved
    const h = await healBotGame(replayed.state, stored.length);
    if (h.state.result.status === 'playing' && !h.bot) return json({ ok: false, error: 'server' }, 500);
    return json({ ok: true, bot: h.bot, result: h.state.result });
  }

  // ---- virtual opponent: commit its planned move when it is due
  if (action === 'bot') {
    const pending = match.bot_pending as { ply: number; from: number; path: number[]; think: number } | null;
    if (!match.virtual_id || !pending) return json({ ok: false, error: 'conflict' }, 409);
    const due = Date.parse(match.bot_due_at ?? '');
    if (Number.isFinite(due) && Date.now() < due - 400) return json({ ok: false, error: 'too-early', due_at: match.bot_due_at }, 425);
    const { data: rows } = await admin.from('match_moves').select('ply, from_sq, path').eq('match_id', match_id).order('ply', { ascending: true });
    const stored = (rows ?? []).map((r: any) => ({ from: r.from_sq, path: r.path as number[] }));
    const replayed = replay(stored);
    if (!replayed.ok || replayed.state.turn !== 'b' || stored.length !== pending.ply) return json({ ok: false, error: 'conflict' }, 409);
    const applied = playMove(replayed.state, pending.from, pending.path);
    if (!applied.ok) return json({ ok: false, error: 'corrupt-plan' }, 500);
    const { data: vc, error: vcErr } = await admin.rpc('virtual_commit', { p_match: match_id, p_ply: pending.ply });
    if (vcErr || !vc) return json({ ok: false, error: 'server' }, 500);
    if (!vc.ok) return json({ ok: vc.error === 'timeout', error: vc.error, result: vc.error === 'timeout' ? { status: 'won', winner: 'w', reason: 'timeout' } : undefined }, vc.error === 'timeout' ? 200 : 409);
    await finishIfOver(applied.state.result, pending.ply + 1);
    return json({ ok: true, bot: { ply: pending.ply, from: pending.from, path: pending.path }, result: applied.state.result,
                  clock: { white_ms: vc.white_ms, black_ms: vc.black_ms, turn_started_at: vc.turn_started_at } });
  }

  if (action === 'resign') {
    const { count } = await admin.from('match_moves').select('*', { count: 'exact', head: true }).eq('match_id', match_id);
    await finish(myColor === 'w' ? 'black' : 'white', 'resign', count ?? 0);
    return json({ ok: true });
  }

  const from = Number(body.from);
  const path: number[] = Array.isArray(body.path) ? body.path.map(Number) : [];
  if (!Number.isInteger(from) || path.length === 0 || path.length > 32 || path.some((n) => !Number.isInteger(n) || n < 0 || n > 63)) {
    return json({ ok: false, error: 'bad-move' }, 400);
  }
  const { data: rows } = await admin.from('match_moves').select('ply, from_sq, path').eq('match_id', match_id).order('ply', { ascending: true });
  const stored = (rows ?? []).map((r: any) => ({ from: r.from_sq, path: r.path as number[] }));
  // a retry (slow internet: the first request got through but its answer was lost) → the same move is already stored
  const wantPly = Number.isInteger(body.ply) ? Number(body.ply) : null;
  if (wantPly !== null && wantPly >= 0 && wantPly < stored.length) {
    const s = stored[wantPly];
    const mine = (wantPly % 2 === 0 ? 'w' : 'b') === myColor;
    if (mine && s.from === from && s.path.join() === path.join()) {
      const next = stored[wantPly + 1];
      let botReply = match.vs_bot && !match.virtual_id && next ? { ply: wantPly + 1, from: next.from, path: next.path } : null;
      const again = replay(stored);
      let result = again.ok ? again.state.result : undefined;
      if (match.vs_bot && !match.virtual_id && !next && again.ok) {
        const h = await healBotGame(again.state, stored.length); // the first request died before the bot's reply
        botReply = h.bot;
        result = h.state.result;
      }
      return json({
        ok: true, duplicate: true, bot: botReply, pending: match.bot_due_at ? { due_at: match.bot_due_at } : null,
        result,
        clock: match.turn_started_at ? { white_ms: match.white_ms, black_ms: match.black_ms, turn_started_at: match.turn_started_at } : null,
      });
    }
    return json({ ok: false, error: 'conflict' }, 409);
  }
  const replayed = replay(stored);
  if (!replayed.ok) return json({ ok: false, error: 'corrupt-game' }, 500);
  if (replayed.state.turn !== myColor) return json({ ok: false, error: 'not-your-turn' }, 409);
  const out = playMove(replayed.state, from, path);
  if (!out.ok) return json({ ok: false, error: out.error ?? 'illegal' }, 422);

  let ply = stored.length;
  let clock: { white_ms?: number; black_ms?: number; turn_started_at?: string } | null = null;
  if (!match.vs_bot || match.virtual_id) {
    const think = Number(body.think_ms);
    const { data: ct, error: ctErr } = await admin.rpc('clock_take_turn_lag', {
      p_match: match_id, p_ply: ply, p_think_ms: Number.isFinite(think) && think >= 0 ? Math.min(Math.round(think), 3_600_000) : null, p_at: arrivedAt,
    });
    if (ctErr || !ct) return json({ ok: false, error: 'server' }, 500);
    if (!ct.ok) return json({ ok: false, error: ct.error ?? 'conflict' }, 409); // 'timeout' | 'conflict' | 'not-active'
    clock = ct;
  }
  const { error: insErr } = await admin.from('match_moves').insert({ match_id, ply, from_sq: from, path });
  if (insErr) {
    // PK (match_id, ply) blocks double submits; give the ply back if this request had claimed it on the clock
    if (clock) await admin.from('matches').update({ move_count: ply }).eq('id', match_id).eq('move_count', ply + 1).eq('status', 'active');
    return json({ ok: false, error: 'conflict' }, 409);
  }
  ply++;
  let state: GameState = out.state;
  let bot: { ply: number; from: number; path: number[] } | null = null;

  let pending: { due_at: string } | null = null;
  if (match.virtual_id && state.result.status === 'playing') {
    // plan the virtual opponent's move and its thinking time now; it is committed when due (action 'bot' / sweep)
    const [{ data: vp }, { data: human }] = await Promise.all([
      admin.from('virtual_players').select('level, style').eq('id', match.virtual_id).maybeSingle(),
      admin.from('profiles').select('rating').eq('id', match.white_id).maybeSingle(),
    ]);
    const plan = planVirtualMove({
      state, level: (vp?.level ?? 'normal') as VirtualLevel, style: (vp?.style ?? 'solid') as VirtualStyle,
      timeControl: match.time_control ?? 180, botMs: clock?.black_ms ?? match.black_ms ?? 180_000, humanRating: human?.rating ?? 1200,
    });
    // 0084: against a player under Level 6 the move comes from a human-like opponent of matching strength (matches.bot_skill)
    if (plan && match.bot_skill != null) plan.move = noviceMove(state, match.bot_skill) ?? plan.move;
    if (plan) {
      const start = clock?.turn_started_at ? Date.parse(clock.turn_started_at) : Date.now();
      const dueAt = new Date(start + plan.thinkMs).toISOString();
      const { data: upd } = await admin.from('matches')
        .update({ bot_pending: { ply, from: plan.move.from, path: plan.move.path, think: plan.thinkMs }, bot_due_at: dueAt })
        .eq('id', match_id).eq('status', 'active').eq('move_count', ply).select('id');
      if (upd && upd.length > 0) pending = { due_at: dueAt };
    }
  } else if (match.vs_bot && state.result.status === 'playing') {
    const r = await botReplyNow(state, ply);
    if (r) {
      bot = r.bot;
      ply++;
      state = r.state;
    }
  }
  // never move the counter backwards (the opponent may already have answered in a fast PvP game)
  await admin.from('matches').update({ move_count: ply }).eq('id', match_id).lt('move_count', ply);
  await finishIfOver(state.result, ply);
  return json({ ok: true, bot, pending, result: state.result, clock });
});
