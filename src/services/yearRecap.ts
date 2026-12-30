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
  /** percent of the players who have fewer wins; null: no rated games yet */
  better: number | null;
  rival: { name: string; games: number; wins: number; losses: number } | null;
}

export async function loadRecap(): Promise<YearRecap> {
  const r = await db.rpc<any>('year_recap', {}, { timeoutMs: 15_000 });
  if (!r || typeof r.name !== 'string') throw new Error('no-data');
  const n = (v: unknown) => Number(v ?? 0) || 0;
  return {
    name: r.name, rating: n(r.rating), legend: r.legend === true, games: n(r.games), wins: n(r.wins), losses: n(r.losses), draws: n(r.draws),
    moves: n(r.moves), minutes: n(r.minutes), days: n(r.days), opponents: n(r.opponents), part: r.part ?? null, streak: n(r.streak), peak: n(r.peak),
    better: r.better == null ? null : n(r.better),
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

export type StatKey = 'pct' | 'streak' | 'peak' | 'wins' | 'hours' | 'opponents' | 'days' | 'moves';
/** Three numbers for the picture. People share what they are proud of, so weak ones give way to the next in line. */
export function storyStats(r: YearRecap): Array<{ key: StatKey; value: number }> {
  const all: Array<{ key: StatKey; value: number; ok: boolean }> = [
    { key: 'pct', value: winPct(r), ok: winPct(r) >= 50 && r.games >= 5 },
    { key: 'streak', value: r.streak, ok: r.streak >= 3 },
    { key: 'peak', value: r.peak, ok: r.peak > 1200 },
    { key: 'wins', value: r.wins, ok: r.wins >= 3 },
    { key: 'hours', value: Math.round(r.minutes / 60), ok: r.minutes >= 120 },
    { key: 'opponents', value: r.opponents, ok: r.opponents >= 3 },
    { key: 'moves', value: r.moves, ok: true },
    { key: 'days', value: r.days, ok: true },
  ];
  return all.filter((s) => s.ok).slice(0, 3).map(({ key, value }) => ({ key, value }));
}

/* ------------------------------------------------------------------ the story picture (1080 × 1920, drawn on the phone) */
export interface StoryText {
  head: string;
  games: string;
  title: string;
  stats: Array<{ value: string; label: string }>;
  better: string | null;
  ask: string;
}
const W = 1080;
const H = 1920;
const SERIF = "'DAMEO Serif', Georgia, serif";
const LORA = "'DAMEO Lora', Georgia, serif";
const image = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => no(new Error(`image ${src}`));
    i.src = src;
  });

/** Telegram draws its own header over the top ~200 px of a story and the caption over the bottom ~230 px: nothing important goes there. */
export async function drawStory(r: Pick<YearRecap, 'name'>, x: StoryText, gamesText: string): Promise<Blob> {
  const fonts = Promise.all(["800 60px 'DAMEO Logo'", "700 60px 'DAMEO Serif'", "italic 700 60px 'DAMEO Lora'", "600 60px 'DAMEO Lora'"].map((f) => document.fonts?.load(f, 'DAMEO 2026'))).catch(() => undefined);
  const [bg, wreath] = await Promise.all([image('winter/bg-plain.webp'), image('winter/wreath.webp')]);
  await Promise.race([fonts, new Promise((ok) => setTimeout(ok, 4000))]);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d')!;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';

  c.drawImage(bg, 0, 0, W, H);
  // a calm dark middle, so every word reads on any screen
  const veil = c.createLinearGradient(0, 0, 0, H);
  veil.addColorStop(0, 'rgba(6,12,34,.28)');
  veil.addColorStop(0.2, 'rgba(6,12,34,.5)');
  veil.addColorStop(0.8, 'rgba(6,12,34,.42)');
  veil.addColorStop(1, 'rgba(6,12,34,0)');
  c.fillStyle = veil;
  c.fillRect(0, 0, W, H);
  // still snow: the same places on every picture
  for (let i = 0; i < 70; i++) {
    c.globalAlpha = 0.25 + ((i * 7) % 10) / 18;
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc((i * 397) % W, (i * 613) % H, 1.5 + (i % 4), 0, 7);
    c.fill();
  }
  c.globalAlpha = 1;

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
  const serif = (px: number) => `700 ${px}px ${SERIF}`;
  const lora = (px: number) => `600 ${px}px ${LORA}`;
  const italic = (px: number) => `italic 700 ${px}px ${LORA}`;

  (c as any).letterSpacing = '14px';
  line('DAMEO', W / 2 + 7, 296, 62, 600, (px) => `800 ${px}px 'DAMEO Logo', Georgia, serif`, '#f4f6ff');
  (c as any).letterSpacing = '0px';
  line(x.head, W / 2, 396, 80, 940, italic, 'gold');

  const glow = c.createRadialGradient(W / 2, 742, 40, W / 2, 742, 400);
  glow.addColorStop(0, 'rgba(255,196,92,.34)');
  glow.addColorStop(1, 'rgba(255,196,92,0)');
  c.fillStyle = glow;
  c.fillRect(0, 330, W, 830);
  c.drawImage(wreath, W / 2 - 300, 436, 600, 606);
  line(gamesText, W / 2, 800, 190, 350, serif, 'gold');
  line(x.games, W / 2, 866, 46, 330, lora, '#f1efe9');

  line(r.name, W / 2, 1112, 46, 860, lora, '#dfe6fb');
  line(x.title, W / 2, 1212, 104, 960, italic, 'gold');

  const px = 70;
  const pw = W - px * 2;
  const top = 1268;
  const ph = 198;
  c.beginPath();
  (c as any).roundRect ? (c as any).roundRect(px, top, pw, ph, 40) : c.rect(px, top, pw, ph);
  c.fillStyle = 'rgba(9,18,48,.74)';
  c.fill();
  c.lineWidth = 2.5;
  c.strokeStyle = 'rgba(233,192,116,.75)';
  c.stroke();
  const cell = pw / x.stats.length;
  x.stats.forEach((s, i) => {
    const cx = px + cell * (i + 0.5);
    line(s.value, cx, top + 104, 78, cell - 40, serif, 'gold');
    line(s.label, cx, top + 158, 35, cell - 32, lora, '#e3e8f8');
    if (i) {
      c.fillStyle = 'rgba(233,192,116,.35)';
      c.fillRect(px + cell * i - 1, top + 40, 2, ph - 80);
    }
  });
  if (x.better) line(x.better, W / 2, 1532, 42, 940, lora, '#f1efe9');

  const by = x.better ? 1572 : 1522;
  const bw = 760;
  c.beginPath();
  (c as any).roundRect ? (c as any).roundRect((W - bw) / 2, by, bw, 104, 52) : c.rect((W - bw) / 2, by, bw, 104);
  const btn = c.createLinearGradient(0, by, 0, by + 104);
  btn.addColorStop(0, '#f7e4b4');
  btn.addColorStop(0.5, '#dcb569');
  btn.addColorStop(1, '#c5974a');
  c.fillStyle = btn;
  c.fill();
  c.font = lora(46);
  c.fillStyle = '#2b1b05';
  c.fillText(x.ask, W / 2, by + 68);

  // Telegram takes JPEG for stories; the storage folder takes files up to 500 KB
  for (const q of [0.9, 0.82, 0.72, 0.6]) {
    const b = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/jpeg', q));
    if (b && b.size < 490_000) return b;
  }
  throw new Error('encode');
}

/* ------------------------------------------------------------------ sending it out */
/** Into the player's own public folder (the same one as profile photos, its rules let nobody write to another's). */
export async function uploadStory(userId: string, blob: Blob): Promise<string> {
  const path = `${userId}/yil-2026.jpg`;
  await storageUpload('avatars', path, blob);
  return `${SUPABASE_URL}/storage/v1/object/public/avatars/${path}?v=${Date.now()}`;
}
const atLeast = (v: string) => !!tg && tg.isVersionAtLeast?.(v) !== false;
/** Stories can be posted only from the phone apps */
export const canStory = () => !!(tg as any)?.shareToStory && atLeast('7.8') && /android|ios/.test(tg!.platform);
export const canDownload = () => !!(tg as any)?.downloadFile && atLeast('8.0');

/** Telegram's own story editor opens with the picture; the player posts it (or not) there. */
export function openStory(url: string, text: string, link: string, linkName: string): void {
  const premium = (tg?.initDataUnsafe?.user as any)?.is_premium === true; // only Premium stories can carry a link
  (tg as any).shareToStory(url, { text: text.slice(0, 200), ...(premium ? { widget_link: { url: link, name: linkName.slice(0, 48) } } : {}) });
}
export const downloadStory = (url: string) => (tg as any).downloadFile({ url: `${url}&download=dameo-2026.jpg`, file_name: 'dameo-2026.jpg' });
export const recapLink = () => `https://t.me/${botUsername() || DAMEO_BOT}`;
export function shareRecap(link: string, text: string): void {
  const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(`\n${text}`)}`;
  if (!openTelegramUrl(url)) window.open(url, '_blank', 'noopener,noreferrer');
}
