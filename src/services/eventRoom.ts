/**
 * DAMEO — online Event rooms (play a friend by room code).
 *
 * Uses only Realtime *broadcast* on the DAMEO server: two phones talk through a public channel named after the room
 * code; nothing is stored there (tickets are charged by the server, event_enter). Its own small socket, so a room never
 * disturbs the app's main live connection (services/supabase.ts).
 *
 * Handshake (host = white, guest = black):
 *   host  → 'host'  {mode, name, hid}          every 1.5 s while waiting
 *   guest → 'join'  {gid, name}                 every 1.5 s until started
 *   host  → 'start' {gid, seed, mode, hname, gname}   (a second guest gets 'full')
 * In the game: 'mv' {n, from, path} · 'pick' {qn, i} (i = -1: time ran out) · 'bomb' {target, hit} · 'ping' · 'bye' (I left)
 * · 'claim' (you were silent for 25 s, the game is mine) · 'chat' {uid, k, b, id, at} — chat only comes from the database
 */
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config.ts';
import { db, onMyTopic, type Subscription } from './supabase.ts';
import type { TicketMode } from './eventTickets.ts';

const RT_URL = SUPABASE_URL.replace(/^http/, 'ws').replace(/\/$/, '') + '/realtime/v1/websocket';
const RT_KEY = SUPABASE_ANON_KEY;

/** tests point this at a local relay: localStorage['dameo.rt.test'] = 'ws://localhost:4001/socket' */
function rtUrl(): string {
  try {
    const o = localStorage.getItem('dameo.rt.test');
    if (o) return `${o}?apikey=${encodeURIComponent(RT_KEY)}&vsn=1.0.0`;
  } catch {
    /* ignore */
  }
  return `${RT_URL}?apikey=${encodeURIComponent(RT_KEY)}&vsn=1.0.0`;
}

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
export function newRoomCode(): string {
  let s = '';
  for (let i = 0; i < 5; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
}
export const cleanCode = (s: string) =>
  s
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 5);
export const isRoomCode = (s: string) => s.length === 5 && [...s].every((c) => ALPHABET.includes(c));
export const newPlayerId = () => Math.random().toString(36).slice(2, 10);

export type RoomStatus = 'connecting' | 'open' | 'closed';
export interface RoomConn {
  send(event: string, payload?: Record<string, unknown>): void;
  on(cb: (event: string, payload: any) => void): () => void;
  onStatus(cb: (s: RoomStatus) => void): () => void;
  close(): void;
}
/** a room connection that knows when it last really heard from the server (tells "he is silent" from "I am offline") */
export interface GameRoom extends RoomConn {
  aliveAt(): number;
}

/** one WebSocket + one Phoenix channel per room; reconnects with backoff and re-joins */
function openRealtimeRoom(code: string): RoomConn {
  const topic = `realtime:dameo-ev-${code}`;
  const listeners = new Set<(e: string, p: any) => void>();
  const statusL = new Set<(s: RoomStatus) => void>();
  let ws: WebSocket | null = null;
  let ref = 0;
  let joinRef: string | null = null;
  let joined = false;
  let closed = false;
  let attempt = 0;
  let hb: ReturnType<typeof setInterval> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const queue: string[] = [];
  const setStatus = (s: RoomStatus) => statusL.forEach((f) => f(s));

  const raw = (event: string, payload: unknown, jr?: string | null) => {
    const msg = JSON.stringify({ topic: event === 'heartbeat' ? 'phoenix' : topic, event, payload, ref: String(++ref), join_ref: jr ?? undefined });
    return msg;
  };

  const connect = () => {
    if (closed) return;
    setStatus('connecting');
    const sock = new WebSocket(rtUrl());
    ws = sock;
    sock.onopen = () => {
      joinRef = String(ref + 1);
      sock.send(raw('phx_join', { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, postgres_changes: [], private: false }, access_token: RT_KEY }));
      clearInterval(hb);
      hb = setInterval(() => sock.readyState === 1 && sock.send(raw('heartbeat', {})), 25_000);
    };
    sock.onmessage = (m) => {
      let msg: any;
      try {
        msg = JSON.parse(String(m.data));
      } catch {
        return;
      }
      if (msg.topic !== topic) return;
      if (msg.event === 'phx_reply' && msg.ref === joinRef) {
        if (msg.payload?.status === 'ok') {
          joined = true;
          attempt = 0;
          setStatus('open');
          while (queue.length && sock.readyState === 1) sock.send(queue.shift()!);
        } else setStatus('closed');
      } else if (msg.event === 'broadcast') {
        const ev = String(msg.payload?.event ?? '');
        const data = msg.payload?.payload ?? {};
        listeners.forEach((f) => {
          try {
            f(ev, data);
          } catch (e) {
            console.warn('[DAMEO room]', e);
          }
        });
      } else if (msg.event === 'phx_error' || msg.event === 'phx_close') {
        joined = false;
        setStatus('closed');
      }
    };
    const down = () => {
      if (ws !== sock) return;
      ws = null;
      joined = false;
      clearInterval(hb);
      if (closed) return;
      setStatus('closed');
      clearTimeout(retry);
      retry = setTimeout(connect, Math.min(8000, 500 * 2 ** attempt++));
    };
    sock.onclose = down;
    sock.onerror = () => sock.close();
  };
  connect();

  const onOnline = () => {
    if (!ws || ws.readyState > 1) {
      attempt = 0;
      clearTimeout(retry);
      connect();
    }
  };
  if (typeof window !== 'undefined') window.addEventListener('online', onOnline);

  return {
    send(event, payload = {}) {
      const msg = raw('broadcast', { type: 'broadcast', event, payload }, joinRef);
      if (ws?.readyState === 1 && joined) ws.send(msg);
      else if (queue.length < 50) queue.push(msg);
    },
    on(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    onStatus(cb) {
      statusL.add(cb);
      return () => statusL.delete(cb);
    },
    close() {
      closed = true;
      clearInterval(hb);
      clearTimeout(retry);
      if (typeof window !== 'undefined') window.removeEventListener('online', onOnline);
      try {
        if (ws?.readyState === 1) ws.send(raw('phx_leave', {}, joinRef));
        ws?.close();
      } catch {
        /* ignore */
      }
      ws = null;
    },
  };
}

/**
 * The room connection the pages use: Realtime broadcast (fast) AND a copy through the database (0073: works even when
 * the live connection is down). Every message carries an id, so whichever copy arrives second is dropped.
 * The repeating hello messages go to the database at most every 3 s.
 */
export function openRoom(code: string): GameRoom {
  const rt = openRealtimeRoom(code);
  const me = Math.random().toString(36).slice(2, 10);
  const seen = new Set<string>();
  const listeners = new Set<(e: string, p: any) => void>();
  const statusL = new Set<(s: RoomStatus) => void>();
  let rtOpen = false;
  let dbOpen = false;
  let closed = false;
  let after = 0;
  let alive = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const lastHello: Record<string, number> = {};
  const status = () => statusL.forEach((f) => f(rtOpen || dbOpen ? 'open' : 'connecting'));
  const deliver = (ev: string, p: any) => {
    const id = p && typeof p._i === 'string' ? p._i : null;
    if (id) {
      if (seen.has(id)) return;
      seen.add(id);
      if (seen.size > 2000) seen.clear();
    }
    listeners.forEach((f) => {
      try {
        f(ev, p ?? {});
      } catch (e) {
        console.warn('[DAMEO room]', e);
      }
    });
  };
  const offRt = rt.on((ev, p) => {
    alive = Date.now();
    if (ev !== 'chat') deliver(ev, p); // chat only through the server (0079): it checks bans, mutes and limits
  });
  const offRtS = rt.onStatus((st) => {
    rtOpen = st === 'open';
    status();
  });
  const poll = async () => {
    if (closed) return;
    try {
      const rows = await db.rpc<Array<{ id: number; sender: string; kind: string; payload: any }>>('event_room_relay_poll', { p_code: code, p_after: after });
      alive = Date.now();
      if (!dbOpen) {
        dbOpen = true;
        status();
      }
      for (const r of rows ?? []) {
        after = Math.max(after, r.id);
        if (r.sender !== me) deliver(r.kind, r.kind === 'chat' ? { ...r.payload, id: r.id } : r.payload);
      }
    } catch {
      if (dbOpen) {
        dbOpen = false;
        status();
      }
    }
    if (!closed) timer = setTimeout(poll, document.visibilityState === 'visible' ? 900 : 2500);
  };
  void poll();
  return {
    send(event, payload = {}) {
      const p = { ...payload, _i: `${me}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}` };
      rt.send(event, p);
      if (event === 'host' || event === 'join' || event === 'ping' || event === 'sk') {
        const now = Date.now();
        if (now - (lastHello[event] ?? 0) < 3000) return;
        lastHello[event] = now;
      }
      void db.rpc('event_room_relay_send', { p_code: code, p_sender: me, p_kind: event, p_payload: p }).catch(() => undefined);
    },
    on(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    onStatus(cb) {
      statusL.add(cb);
      return () => statusL.delete(cb);
    },
    aliveAt: () => alive,
    close() {
      closed = true;
      clearTimeout(timer);
      offRt();
      offRtS();
      rt.close();
    },
  };
}

/** what EventGame needs to play a remote opponent */
/** write to the opponent (migration 0079); the message comes back to both players with the room's messages */
export const roomChatSend = (code: string, kind: 'text' | 'emoji', body: string) => db.rpc('event_room_chat', { p_code: code, p_kind: kind, p_body: body });

export interface OnlineCtx {
  room: GameRoom;
  me: 'w' | 'b';
  oppName: string;
  /** his profile (an app opened before the update does not send it) */
  oppId?: string;
  seed: number;
  code: string;
  /** trivia question set both phones have: 1 = the first 30, 2 = all (an app opened before the update only knows 1) */
  qset: number;
  /** wheel: own moves between two spins, chosen by the host */
  every?: number;
}

/* ---------------------------------------------------------------- the room on the server (migration 0070) */

export const ROOM_MS = 3 * 60_000;
export type RoomErr = 'not_found' | 'own' | 'closed' | 'busy' | 'no_tickets' | 'restricted' | 'mode' | 'too_many' | 'failed';
type R<T> = ({ ok: true } & T) | { ok: false; error: RoomErr; mode?: TicketMode; need?: number };

const call = async <T>(fn: string, args: Record<string, unknown>): Promise<R<T>> => {
  try {
    return await db.rpc<R<T>>(fn, args);
  } catch {
    return { ok: false, error: 'failed' };
  }
};

/** a new room: the server picks the code; it stays open 3 minutes */
export const createServerRoom = (mode: TicketMode) => call<{ code: string; mode: TicketMode; expires_at: number }>('event_room_create', { p_mode: mode });
export const roomInfo = (code: string) =>
  call<{ code: string; mode: TicketMode; live: boolean; status: string; mine: boolean; host_name: string; expires_at: number; cost: number }>('event_room_info', { p_code: code });
/** ask to play in a room; the host is asked wherever he is (or the bot writes to him if he is away) */
export async function requestJoin(code: string) {
  const r = await call<{ code: string; mode: TicketMode; host_name: string; expires_at: number; notify: boolean }>('event_room_join', { p_code: code });
  if (r.ok && r.notify) void db.invokeFunction('payments', { action: 'room_notify', code }).catch(() => undefined);
  return r;
}
export const answerJoin = (code: string, accept: boolean) => call<{ mode: TicketMode }>('event_room_answer', { p_code: code, p_accept: accept });
export const roomStarted = (code: string) => db.rpc('event_room_started', { p_code: code }).catch(() => undefined);
export const cancelServerRoom = (code: string) => db.rpc('event_room_cancel', { p_code: code }).catch(() => undefined);

export interface RoomEvent {
  kind: 'request' | 'accepted' | 'rejected';
  code: string;
  mode: TicketMode;
  name?: string;
  avatar?: string;
  rating?: number;
}
/** room news on my private topic: someone wants to play (host), the host said yes / no (guest) */
export function onRoomEvents(cb: (e: RoomEvent) => void, opts: { pollRequests?: boolean } = {}): () => void {
  let sub: Subscription | null = null;
  let closed = false;
  // without Realtime: ask the server every few seconds whether anyone entered my code (0073)
  const told = new Set<string>();
  const pollId = opts.pollRequests
    ? window.setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        db.rpc<RoomEvent[]>('event_room_pending').then(
          (list) =>
            (list ?? []).forEach((e) => {
              const key = `${e.code}:${e.name}`;
              if (told.has(key)) return;
              told.add(key);
              cb(e);
            }),
          () => undefined,
        );
      }, 4000)
    : 0;
  void onMyTopic((ev, p) => {
    if (ev === 'evroom' && p?.code && p?.kind) cb(p as RoomEvent);
  }).then((s) => {
    if (closed) s.close();
    else sub = s;
  });
  return () => {
    closed = true;
    if (pollId) window.clearInterval(pollId);
    sub?.close();
  };
}
