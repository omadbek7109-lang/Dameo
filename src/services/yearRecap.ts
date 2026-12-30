/**
 * "2026-yil yakuni": the player's own year in numbers (page #/yil) and the picture they put in their Telegram story.
 * Numbers: SQL function year_recap() (supabase/migrations/0095_year_recap.sql), only about the signed-in player.
 */
import { levelOf } from './levels.ts';
import { readJSON, writeJSON } from './localStore.ts';
import { SUPABASE_URL } from './config.ts';
import { db, storageUpload } from './supabase.ts';
import { botUsername, DAMEO_BOT, openTelegramUrl, tg } from './telegram.ts';

const TASHKENT = 5 * 3600_000;
/** it opens by itself from 31 December (owner: sent to the players that day) until 10 January, when winter ends */
export const YR_FROM = Date.UTC(2026, 11, 31) - TASHKENT;
export const YR_TILL = Date.UTC(2027, 0, 11) - TASHKENT;
export const recapSeason = (now = Date.now()) => now >= YR_FROM && now < YR_TILL;
/** the smallest year worth a page of numbers */
export const YR_MIN_GAMES = 3;

export type DayPart = 'morning' | 'day' | 'evening' | 'night';
export interface YearRecap {
  name: string;
  rating: number;
  legend: boolean;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  moves: number;
  minutes: number;
  days: number;
  opponents: number;
  part: DayPart | null;
  streak: number;
  peak: number;
  /** the most wins in one day */
  bestDay: number;
  /** different people beaten */
  beaten: number;
  /** first places in the daily rating and in the Event week */
  dayFirsts: number;
  weekFirsts: number;
  rival: { name: string; games: number; wins: number; losses: number } | null;
}

export async function loadRecap(): Promise<YearRecap> {
  const r = await db.rpc<any>('year_recap', {}, { timeoutMs: 15_000 });
  if (!r || typeof r.name !== 'string') throw new Error('no-data');
  const n = (v: unknown) => Number(v ?? 0) || 0;
  return {
    name: r.name, rating: n(r.rating), legend: r.legend === true, games: n(r.games), wins: n(r.wins), losses: n(r.losses), draws: n(r.draws),
    moves: n(r.moves), minutes: n(r.minutes), days: n(r.days), opponents: n(r.opponents), part: r.part ?? null, streak: n(r.streak), peak: n(r.peak),
    bestDay: n(r.best_day), beaten: n(r.beaten), dayFirsts: n(r.day_firsts), weekFirsts: n(r.week_firsts),
    rival: r.rival ? { name: String(r.rival.name), games: n(r.rival.games), wins: n(r.rival.wins), losses: n(r.rival.losses) } : null,
  };
}

/** the page opens by itself once on this phone */
const SEEN_KEY = 'dameo.yil.2026';
export const recapSeen = () => readJSON<boolean>(SEEN_KEY, false) === true;
export const markRecapSeen = (): void => {
  writeJSON(SEEN_KEY, true);
};
/** t.me/<bot>?startapp=yil */
export const startRecap = (param = tg?.initDataUnsafe?.start_param ?? '') => /^yil$/i.test(param);

/* ------------------------------------------------------------------ what the numbers say */
export const winPct = (r: Pick<YearRecap, 'games' | 'wins'>) => (r.games ? Math.round((r.wins / r.games) * 100) : 0);
export const peakLevel = (r: Pick<YearRecap, 'peak' | 'legend'>) => levelOf(r.peak, { legend: r.legend }).level;

export type RecapTitle = 'legend' | 'streak' | 'new' | 'master' | 'tireless' | 'night' | 'morning' | 'traveller' | 'calm' | 'iron';
/** One title for the year: the rarest thing that is true about the player goes first. Every title is a compliment. */
export function titleOf(r: YearRecap): RecapTitle {
  if (r.legend) return 'legend';
  if (r.streak >= 10) return 'streak';
  if (r.games < 10) return 'new';
  if (r.games >= 20 && winPct(r) >= 65) return 'master';
  if (r.games >= 300) return 'tireless';
  if (r.part === 'night') return 'night';
  if (r.part === 'morning') return 'morning';
  if (r.opponents >= 40) return 'traveller';
  return winPct(r) >= 50 ? 'calm' : 'iron';
}

export type StatKey = 'week' | 'day' | 'streak' | 'bestDay' | 'beaten' | 'level' | 'wins' | 'hours' | 'moves' | 'days';
const ICON: Record<StatKey | 'games', string> = {
  games: 'games', week: 'wins', day: 'pct', streak: 'streak', bestDay: 'days', beaten: 'opponents', level: 'peak', wins: 'pct', hours: 'hours', moves: 'moves', days: 'days',
};
/** the owner's drawings: night sky over a snowy board, and an emblem for each title */
export const YR_BG = 'yil/bg.webp';
export const YR_FRAME = 'yil/frame.webp';
export const iconOf = (k: StatKey | 'games') => `yil/i-${ICON[k]}.webp`;
export const emblemOf = (r: YearRecap) => `yil/${titleOf(r)}.webp`;
/** Three achievements for the card, the rarest first (owner: what the player has done, not percentages). Small ones give way to the next in line. */
export function achievementsOf(r: YearRecap, max = 3): Array<{ key: StatKey; value: number }> {
  const all: Array<{ key: StatKey; value: number; ok: boolean }> = [
    { key: 'week', value: r.weekFirsts, ok: r.weekFirsts > 0 },
    { key: 'day', value: r.dayFirsts, ok: r.dayFirsts > 0 },
    { key: 'streak', value: r.streak, ok: r.streak >= 3 },
    { key: 'bestDay', value: r.bestDay, ok: r.bestDay >= 3 },
    { key: 'beaten', value: r.beaten, ok: r.beaten >= 3 },
    { key: 'level', value: peakLevel(r), ok: peakLevel(r) >= 2 },
    { key: 'wins', value: r.wins, ok: r.wins >= 1 },
    { key: 'hours', value: Math.round(r.minutes / 60), ok: r.minutes >= 120 },
    { key: 'moves', value: r.moves, ok: true },
    { key: 'days', value: r.days, ok: true },
  ];
  return all.filter((s) => s.ok).slice(0, max).map(({ key, value }) => ({ key, value }));
}

/* ------------------------------------------------------------------ the story picture (1080 × 1920, drawn on the phone) */
export interface StoryText {
  head: string;
  games: string;
  title: string;
  stats: Array<{ key: StatKey; value: string; label: string }>;
  ask: string;
}
const W = 1080;
const H = 1920;
const SHOW = "'DAMEO Gloock', Georgia, serif"; // numbers and titles
const TEXT = "'DAMEO Text', Inter, sans-serif"; // everything else
const image = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => no(new Error(`image ${src}`));
    i.src = src;
  });

/** Telegram draws its own header over the top ~200 px of a story and the caption over the bottom ~230 px: nothing important goes there. */
export async function drawStory(r: YearRecap, x: StoryText, gamesText: string, shape: 'story' | 'chat' = 'story'): Promise<Blob> {
  const chat = shape === 'chat'; // 1080 × 1350 for a message to a friend: the same card, larger in the chat, without the line under it
  const fonts = Promise.all(["800 60px 'DAMEO Logo'", "400 60px 'DAMEO Gloock'", "600 60px 'DAMEO Text'", "800 60px 'DAMEO Text'"].map((f) => document.fonts?.load(f, 'DAMEO 2026'))).catch(() => undefined);
  const [bg, frame, emblem, ...icons] = await Promise.all([YR_BG, YR_FRAME, emblemOf(r), iconOf('games'), ...x.stats.map((s) => iconOf(s.key))].map(image));
  await Promise.race([fonts, new Promise((ok) => setTimeout(ok, 4000))]);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = chat ? 1350 : H;
  const c = cv.getContext('2d')!;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';

  // the board and its pieces stand 105 px lower than on the pages, so the line under the card does not cover them
  if (chat) {
    c.drawImage(bg, 0, 0, W, 1350, 0, 0, W, 1350);
    c.setTransform(0.875, 0, 0, 0.875, W * 0.0625, -90);
  } else {
    c.drawImage(bg, 0, 0, W, 700, 0, 0, W, 700);
    c.drawImage(bg, 0, 700, W, 360, 0, 700, W, 465);
    c.drawImage(bg, 0, 1060, W, H - 1165, 0, 1165, W, H - 1165);
  }
  const gold = (y: number, size: number) => {
    const g = c.createLinearGradient(0, y - size * 0.78, 0, y + size * 0.12);
    g.addColorStop(0, '#fff6dc');
    g.addColorStop(0.55, '#f3d28f');
    g.addColorStop(1, '#d9a350');
    return g;
  };
  /** one centred line that shrinks until it fits */
  const line = (s: string, cx: number, y: number, size: number, max: number, font: (px: number) => string, fill: string | 'gold') => {
    c.font = font(size);
    while (size > 24 && c.measureText(s).width > max) c.font = font((size -= 2));
    c.shadowColor = 'rgba(3,8,24,.85)';
    c.shadowBlur = 18;
    c.shadowOffsetY = 3;
    c.fillStyle = fill === 'gold' ? gold(y, size) : fill;
    c.fillText(s, cx, y);
    c.shadowColor = 'transparent';
    c.shadowBlur = c.shadowOffsetY = 0;
  };
  const show = (px: number) => `400 ${px}px ${SHOW}`;
  const text = (px: number) => `600 ${px}px ${TEXT}`;

  const box = (bx: number, by: number, bw: number, bh: number, rad: number) => {
    c.beginPath();
    (c as any).roundRect ? (c as any).roundRect(bx, by, bw, bh, rad) : c.rect(bx, by, bw, bh);
  };

  // the card: frosted dark glass inside the ice-and-gold frame (its inner edge is at x 149–929, y 290–1428)
  box(132, 268, 816, 1178, 74);
  const glass = c.createLinearGradient(0, 268, 0, 1446);
  glass.addColorStop(0, 'rgba(17,38,84,.93)');
  glass.addColorStop(0.45, 'rgba(8,22,58,.94)');
  glass.addColorStop(1, 'rgba(10,28,70,.95)');
  c.fillStyle = glass;
  c.fill();
  const glow = c.createRadialGradient(W / 2, 608, 40, W / 2, 608, 370);
  glow.addColorStop(0, 'rgba(255,170,70,.3)');
  glow.addColorStop(1, 'rgba(255,170,70,0)');
  c.fillStyle = glow;
  c.globalCompositeOperation = 'lighter';
  c.fillRect(150, 290, 780, 700);
  c.globalCompositeOperation = 'source-over';
  c.drawImage(frame, 60, 140, 960, 1470);

  (c as any).letterSpacing = '12px';
  line('DAMEO', W / 2 + 6, 366, 54, 600, (px) => `800 ${px}px 'DAMEO Logo', Georgia, serif`, '#f4f6ff');
  (c as any).letterSpacing = '0px';
  line(x.head, W / 2, 440, 62, 660, show, 'gold');
  c.drawImage(emblem, W / 2 - 170, 462, 340, 340);
  line(r.name, W / 2, 842, 40, 640, text, '#e6ecff');
  line(x.title, W / 2, 930, 88, 690, show, 'gold');

  // the number of games on a gold plate, then three rows
  const L = 186;
  const RW = W - L * 2;
  box(L, 970, RW, 118, 26);
  const plate = c.createLinearGradient(0, 970, 0, 1088);
  plate.addColorStop(0, '#f9e8bc');
  plate.addColorStop(0.5, '#e0ba70');
  plate.addColorStop(1, '#c5974a');
  c.fillStyle = plate;
  c.fill();
  c.drawImage(icons[0], L + 22, 979, 100, 100);
  /** the number and its word, one after the other, left-aligned; both shrink together when the row is full */
  const pair = (value: string, label: string, y: number, vs: number, ls: number, ink: string | null, face = show) => {
    const from = L + 146;
    const room = RW - 146 - 24;
    let k = 1;
    let vw = 0;
    for (; k > 0.5; k -= 0.03) {
      c.font = face(vs * k);
      vw = c.measureText(value).width;
      c.font = text(ls * k);
      if (vw + 16 + c.measureText(label).width <= room) break;
    }
    c.textAlign = 'left';
    c.font = face(vs * k);
    c.fillStyle = ink ?? gold(y, vs * k);
    c.fillText(value, from, y);
    c.font = text(ls * k);
    c.fillStyle = ink ?? '#e9eefc';
    c.fillText(label, from + vw + 16, y);
    c.textAlign = 'center';
  };
  pair(gamesText, x.games, 1062, 96, 44, '#2b1b05');
  x.stats.forEach((s, i) => {
    const y = 1102 + i * 88;
    box(L, y, RW, 78, 20);
    c.fillStyle = 'rgba(140,172,235,.15)';
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = 'rgba(190,212,255,.4)';
    c.stroke();
    c.drawImage(icons[i + 1], L + 37, y + 4, 70, 70);
    pair(s.value, s.label, y + 54, 43, 33, null, (px) => `800 ${px}px ${TEXT}`);
  });

  // the call to play hangs under the card
  if (!chat) {
    box(W / 2 - 330, 1622, 660, 92, 46);
    c.fillStyle = 'rgba(6,16,43,.88)';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = '#e9c074';
    c.stroke();
    line(x.ask, W / 2, 1682, 38, 590, text, 'gold');
  }

  // Telegram takes JPEG for stories; the storage folder takes files up to 500 KB
  for (const q of [0.9, 0.82, 0.72, 0.6]) {
    const b = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/jpeg', q));
    if (b && b.size < 490_000) return b;
  }
  throw new Error('encode');
}

/* ------------------------------------------------------------------ sending it out */
const base64 = (b: Blob) =>
  new Promise<string>((ok, no) => {
    const f = new FileReader();
    f.onload = () => ok(String(f.result).split(',')[1] ?? '');
    f.onerror = () => no(new Error('read'));
    f.readAsDataURL(b);
  });
/**
 * The picture goes to the server function, which keeps it in the player's own public folder and answers with its address
 * (the server's storage refuses pictures sent to it straight from phones). `kind: 'chat'` also prepares the message with the
 * picture and two buttons for WebApp.shareMessage.
 */
async function sendPicture(kind: 'story' | 'chat', blob: Blob, r: YearRecap, lang: string): Promise<{ url: string; id: string | null }> {
  const image = await base64(blob);
  const a = await db.invokeFunction<{ ok?: boolean; url?: string; id?: string | null; error?: string }>('newyear-notify', { action: 'year', kind, image, title: titleOf(r), lang }, { timeoutMs: 40_000 });
  if (!a?.url) throw new Error(a?.error ?? 'no-url');
  return { url: a.url, id: a.id ?? null };
}
export async function uploadStory(userId: string, blob: Blob, r: YearRecap, lang: string): Promise<string> {
  try {
    return (await sendPicture('story', blob, r, lang)).url;
  } catch (e) {
    // the old way: straight into the storage
    const path = `${userId}/yil-2026.jpg`;
    await storageUpload('avatars', path, blob).catch(() => {
      throw e;
    });
    return `${SUPABASE_URL}/storage/v1/object/public/avatars/${path}?v=${Date.now()}`;
  }
}
/** "Saqlash": the bot sends the picture to the player's own chat with it. false: the player did not let the bot write. */
export async function saveToChat(blob: Blob, r: YearRecap, lang: string): Promise<boolean> {
  const image = await base64(blob);
  const send = () => db.invokeFunction<{ ok?: boolean; error?: string }>('newyear-notify', { action: 'year', kind: 'save', image, title: titleOf(r), lang }, { timeoutMs: 40_000 });
  let a = await send();
  if (a?.error === 'closed') {
    // came by a direct link and never pressed Start (or stopped the bot): Telegram's own question, once
    const allowed = await new Promise<boolean>((ok) => {
      try {
        (tg as any).requestWriteAccess((yes: boolean) => ok(yes === true));
      } catch {
        ok(false);
      }
    });
    if (!allowed) return false;
    a = await send();
    if (a?.error === 'closed') return false;
  }
  if (!a?.ok) throw new Error(a?.error ?? 'no-answer');
  return true;
}
/** The message for a friend; null: this Telegram or the server cannot, so the plain text goes */
export async function prepareCard(blob: Blob, r: YearRecap, lang: string): Promise<string | null> {
  return (await sendPicture('chat', blob, r, lang)).id;
}
const atLeast = (v: string) => !!tg && tg.isVersionAtLeast?.(v) !== false;
/** Stories can be posted only from the phone apps */
export const canStory = () => !!(tg as any)?.shareToStory && atLeast('7.8') && /android|ios/.test(tg!.platform);

/** Telegram's own story editor opens with the picture; the player posts it (or not) there. No link button on the picture: it covered the card (owner). */
export function openStory(url: string, text: string): void {
  (tg as any).shareToStory(url, { text: text.slice(0, 200) });
}
export const recapLink = () => `https://t.me/${botUsername() || DAMEO_BOT}`;
export function shareRecap(link: string, text: string): void {
  const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(`\n${text}`)}`;
  if (!openTelegramUrl(url)) window.open(url, '_blank', 'noopener,noreferrer');
}
