/**
 * ❄️ Qishki yarmarka (Winter Fair) — a time-limited shop: boards and avatar frames that can be bought ONLY while the
 * fair is open (3 days). After it closes they are never sold again; whoever bought one keeps it forever.
 *
 * Everything is sold for Telegram Stars or DAMEO Coins; a stone set comes together with its board. Art: the owner's 7 boards and 8 frames
 * (public/boards/wf-*, public/pass/fr-wf-*).
 * The window and prices that count are on the server (0080_winter_fair.sql: fair_settings, fair_offers); this file is the app's copy.
 */
import type { ShopItem } from './shop.ts';

const H = 3600_000;
/** a Tashkent (UTC+5) date and hour */
const tashkent = (y: number, m: number, d: number, h = 0) => Date.UTC(y, m - 1, d, h) - 5 * H;

export const FAIR = {
  id: 'winter-fair-1',
  start: tashkent(2026, 12, 19, 22),
  end: tashkent(2026, 12, 23, 8), // 3 days. The server checks the same window (fair_settings, migration 0080)
};

/** Every item can be bought with Telegram Stars OR with DAMEO Coins (the owner's prices, 19 Dec 2026). */
const BOARD_PRICE = { stars: 20, coins: 6000 };
const FRAME_PRICE = { stars: 20, coins: 6000 };

export type FairKind = 'board' | 'frame' | 'piece';
export interface FairOffer {
  kind: FairKind;
  /** board: shop slug · frame: cosmetic id */
  id: string;
  name_uz: string;
  name_en: string;
  /** price in DAMEO Coins */
  price: number;
  /** price in Telegram Stars */
  stars: number;
  image: string;
  rarity: 'rare' | 'epic' | 'legendary' | 'mythic';
}

/** boards (the owner's artwork, cut by tools: frame + straightened 8×8 picture): [art, name uz, name en, rarity, light, dark, opening] */
const BOARDS: Array<[string, string, string, FairOffer['rarity'], string, string, [number, number, number, number]]> = [
  ["lion", "Muz Sher", "Ice Lion", "mythic", "#98c9f1", "#024284", [0.1536, 0.1585, 0.8477, 0.8604]],
  ["whale", "Muz ostidagi Kit", "Whale Under Ice", "mythic", "#76b6e3", "#02447c", [0.121, 0.1073, 0.8819, 0.8892]],
  ["aurora", "Shimoliy Toj", "Aurora Crown", "legendary", "#d1c7e5", "#280845", [0.1367, 0.1218, 0.865, 0.8607]],
  ["gold", "Oltin Qish", "Golden Winter", "legendary", "#e1bf9d", "#282324", [0.1462, 0.152, 0.851, 0.8661]],
  ["stars", "Yulduzli Tun", "Starry Night", "epic", "#96a5cc", "#0d1f56", [0.1218, 0.1069, 0.8805, 0.8715]],
  ["snow", "Qor Parchasi", "Snowflake", "epic", "#c0d8f4", "#03428f", [0.1326, 0.1194, 0.8673, 0.8653]],
  ["wood", "Qishki Kulba", "Winter Cabin", "rare", "#ab9780", "#381f17", [0.1439, 0.1411, 0.8574, 0.8366]],
];
/** frames: [cosmetic id, art, name uz, name en, rarity] (hole: pass/core FRAME_FIT / FRAME_MASK) */
const FRAMES: Array<[string, string, string, string, FairOffer['rarity']]> = [
  ["f-wf-lion", "pass/fr-wf-lion.webp", "Muz Sher", "Ice Lion", "mythic"],
  ["f-wf-phoenix", "pass/fr-wf-phoenix.webp", "Muz Feniks", "Ice Phoenix", "mythic"],
  ["f-wf-dragon", "pass/fr-wf-dragon.webp", "Muz Ajdar", "Frost Dragon", "legendary"],
  ["f-wf-royal", "pass/fr-wf-royal.webp", "Qirollik Qishi", "Royal Winter", "legendary"],
  ["f-wf-wolves", "pass/fr-wf-wolves.webp", "Oy Bo'rilari", "Moon Wolves", "legendary"],
  ["f-wf-butterfly", "pass/fr-wf-butterfly.webp", "Kristal Kapalaklar", "Crystal Butterflies", "epic"],
  ["f-wf-icecrown", "pass/fr-wf-icecrown.webp", "Muz Toj", "Ice Crown", "epic"],
  ["f-wf-santa", "pass/fr-wf-santa.webp", "Qorbobo Gulchambari", "Santa Wreath", "rare"],
];

/** 3D stones sold for Telegram Stars (art: public/stones/eye-*, drawn in layers by components/EyeRig.tsx) */
const PIECES: Array<{ slug: string; name_uz: string; name_en: string; stars: number; coins: number; rarity: FairOffer['rarity']; image: string; style: unknown; board: string; desc_uz: string; desc_en: string }> = [
  {
    slug: 'wf-eye-stones',
    name_uz: "Ajdar ko'zi",
    name_en: 'Dragon Eye',
    stars: 50,
    coins: 13000,
    rarity: 'mythic',
    image: 'stones/wf-eye-card2.webp',
    style: {
      w: { c1: '#fff4e0', c2: '#e3c9a8', c3: '#b8741a', ring: '#c98a2b', tex: 'st-eye-w', mat: 'eyegold' },
      b: { c1: '#7d5aa0', c2: '#2a1b3a', c3: '#150c20', ring: '#4a2f66', tex: 'st-eye-b', mat: 'eyeviolet' },
    },
    board: 'wf-gold-board', // shown and tried on this board, and sold together with it
    desc_uz: "Tirik ko'zlar: yurilgan donaga qaraydi, navbatda qorachig'i kengayadi, urilganda yumiladi.",
    desc_en: 'Living eyes: they follow the moved stone, widen on their turn and close when captured.',
  },
  {
    slug: 'wf-deer-stones',
    name_uz: 'Qirol kiyiklar',
    name_en: 'Royal Deer',
    stars: 40,
    coins: 10000,
    rarity: 'legendary',
    image: 'stones/wf-deer-card.webp',
    style: {
      w: { c1: '#f6ecd8', c2: '#d9b36a', c3: '#8a5a14', ring: '#c98a2b', tex: 'st-deer-w', mat: 'deergold' },
      b: { c1: '#5a6a92', c2: '#222c48', c3: '#131a30', ring: '#7f9cff', tex: 'st-deer-b', mat: 'deerblue' },
    },
    board: 'wf-lion-board',
    desc_uz: "Boshini yurilgan tomonga buradi, iz qoldirib sakraydi, shoxi bilan uradi, damkada shoxlari yonadi.",
    desc_en: 'They turn to the move, leap leaving hoof prints, strike with their antlers; a king has burning antlers.',
  },
  {
    slug: 'wf-snow-stones',
    name_uz: 'Qorbolalar',
    name_en: 'Snowmen',
    stars: 40,
    coins: 10000,
    rarity: 'epic',
    image: 'stones/wf-snow-card2.webp',
    style: {
      w: { c1: '#ffffff', c2: '#e6dcc8', c3: '#b88a3a', ring: '#c98a2b', tex: 'st-snow-w', mat: 'snowgold' },
      b: { c1: '#3a62b8', c2: '#1a2340', c3: '#0b1024', ring: '#3f7bff', tex: 'st-snow-b', mat: 'snowblue' },
    },
    board: 'wf-wood-board',
    desc_uz: 'Boshini yurilgan tomonga buradi, yurganda sakraydi, urilganda erib ketadi, damkada shoh bo\'ladi.',
    desc_en: 'They turn their heads to the move, hop, melt when captured and become kings with a crown.',
  },
];
const boardStars = (slug: string) => (BOARDS.some((b) => `wf-${b[0]}-board` === slug) ? BOARD_PRICE.stars : undefined);
export const FAIR_PIECE_ITEMS: ShopItem[] = PIECES.map((p) => ({
  slug: p.slug,
  category_id: 'fair',
  collection: 'fair',
  slot: 'piece',
  name_uz: p.name_uz,
  name_en: p.name_en,
  desc_uz: p.desc_uz,
  desc_en: p.desc_en,
  rarity: p.rarity,
  image_url: p.image,
  style: p.style,
  price: p.coins,
  final_price: p.coins,
  discount_percent: 0,
  is_free: false,
  is_default: false,
  retired: false,
  premium_only: false,
  owned: false,
}) as unknown as ShopItem);
/** what a fair stone set or board costs in Stars (undefined = not a Stars item) */
export const fairStars = (slug: string) => PIECES.find((p) => p.slug === slug)?.stars ?? boardStars(slug);
/** the board that comes with a stone set */
export const fairTryBoard = (slug: string) => PIECES.find((p) => p.slug === slug)?.board ?? null;

/** the fair boards as shop items (sold only through the fair tab: category 'fair') */
export const FAIR_ITEMS: ShopItem[] = BOARDS.map(([art, uz, en, rarity, light, dark, fi]) => ({
  slug: `wf-${art}-board`,
  category_id: 'fair',
  collection: 'fair',
  slot: 'board',
  name_uz: uz,
  name_en: en,
  desc_uz: "❄️ Qishki yarmarka: faqat 3 kun sotiladi, keyin hech qachon qaytmaydi.",
  desc_en: '❄️ Winter Fair: on sale for 3 days only, never again after that.',
  rarity,
  image_url: `boards/wf-${art}.webp`,
  style: { light, dark, edge: dark, edge2: light, hl: '#ffcf6b', coord: '#e2ecff', lt: `wf-${art}-l`, dt: `wf-${art}-d`, gi: `wf-${art}-g`, fr: `wf-${art}-cut`, ba: `wf-${art}-base`, fi },
  price: BOARD_PRICE.coins,
  final_price: BOARD_PRICE.coins,
  discount_percent: 0,
  is_free: false,
  is_default: false,
  retired: false,
  premium_only: false,
  owned: false,
}) as ShopItem);

export const FAIR_OFFERS: FairOffer[] = [
  ...PIECES.map((p) => ({ kind: 'piece' as const, id: p.slug, name_uz: p.name_uz, name_en: p.name_en, price: p.coins, stars: p.stars, image: p.image, rarity: p.rarity })),
  ...FAIR_ITEMS.map((i) => ({ kind: 'board' as const, id: i.slug, name_uz: i.name_uz, name_en: i.name_en, price: i.final_price, stars: fairStars(i.slug) ?? 0, image: i.image_url ?? '', rarity: i.rarity as FairOffer['rarity'] })),
  ...FRAMES.map(([id, image, name_uz, name_en, rarity]) => ({ kind: 'frame' as const, id, name_uz, name_en, price: FRAME_PRICE.coins, stars: FRAME_PRICE.stars, image, rarity })),
];
/** frame ids that are sold in the fair (the beta no longer hands them to everyone) */
export const FAIR_FRAME_IDS = new Set(FRAMES.map((f) => f[0]));
export const fairOffer = (kind: FairKind, id: string) => FAIR_OFFERS.find((o) => o.kind === kind && o.id === id);

export type FairState = 'soon' | 'open' | 'closed';
export function fairState(now = Date.now()): FairState {
  return now < FAIR.start ? 'soon' : now < FAIR.end ? 'open' : 'closed';
}
export const fairOpen = (now = Date.now()) => fairState(now) === 'open';
/** the end the countdown shows */
export const fairEndsAt = (_now = Date.now()): number => FAIR.end;

/** "2 kun 13:04:09" */
export function countdown(ms: number, dayWord: string): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const p = (n: number) => String(n).padStart(2, '0');
  const hms = `${p(Math.floor((s % 86400) / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
  return d > 0 ? `${d} ${dayWord} ${hms}` : hms;
}
