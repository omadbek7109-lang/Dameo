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
 * In the game: 'mv' {n, from, path} · 'pick' {qn, i} (i = -1: time ran out) · 'bomb' {target, hit} · 'ping' · 'bye'
 */
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config.ts';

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

/** one WebSocket + one Phoenix channel per room; reconnects with backoff and re-joins */
export function openRoom(code: string): RoomConn {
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

/** what EventGame needs to play a remote opponent */
export interface OnlineCtx {
  room: RoomConn;
  me: 'w' | 'b';
  oppName: string;
  seed: number;
  code: string;
}
